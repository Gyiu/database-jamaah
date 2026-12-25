const express = require('express');
const {
  optionalFileUpload,
  extractSpreadsheetFromRequest,
  sendSpreadsheetResponse,
  pickField,
  parseBooleanInput,
  ensureDaerah,
} = require('../utils/importExportHelpers');

function createDesaRouter(db) {
  const router = express.Router();

  async function listDesa(idDaerah = null) {
    const params = [];
    let where = '';
    if (idDaerah && Number.isInteger(idDaerah)) {
      where = 'WHERE ds.id_daerah = ?';
      params.push(idDaerah);
    }

    const rows = await db.query(
      `SELECT ds.id_desa, ds.nama, ds.id_daerah, dr.nama AS nama_daerah,
              COUNT(k.id_kelompok) AS jumlah_kelompok
       FROM desa ds
       INNER JOIN daerah dr ON dr.id_daerah = ds.id_daerah
       LEFT JOIN kelompok k ON k.id_desa = ds.id_desa
       ${where}
       GROUP BY ds.id_desa, ds.nama, ds.id_daerah, dr.nama
       ORDER BY dr.nama ASC, ds.nama ASC`,
      params
    );

    return rows.map((r) => ({
      id_desa: Number(r.id_desa),
      nama: r.nama,
      id_daerah: Number(r.id_daerah),
      nama_daerah: r.nama_daerah,
      jumlah_kelompok: Number(r.jumlah_kelompok),
    }));
  }

  router.get('/export', async (req, res, next) => {
    try {
      const idDaerah = req.query.id_daerah ? Number(req.query.id_daerah) : null;
      const rows = await listDesa(idDaerah);
      await sendSpreadsheetResponse(res, {
        format: req.query.format,
        filenameBase: 'master-desa',
        sheets: [
          {
            name: 'Master Desa',
            columns: [
              { header: 'ID Desa', key: 'id_desa', width: 12 },
              { header: 'Nama Desa', key: 'nama', width: 28 },
              { header: 'Daerah', key: 'nama_daerah', width: 28 },
              { header: 'Jumlah Kelompok', key: 'jumlah_kelompok', width: 18 },
            ],
            rows,
          },
        ],
        csvHeaders: ['ID Desa', 'Nama Desa', 'Daerah', 'Jumlah Kelompok'],
        csvRows: rows.map((r) => [r.id_desa, r.nama, r.nama_daerah, r.jumlah_kelompok]),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/template', async (req, res, next) => {
    try {
      const sample = [
        { nama: 'Bangsal', nama_daerah: 'Bangsal Timur' },
        { nama: 'Seduri', nama_daerah: 'Mojosari' },
      ];
      await sendSpreadsheetResponse(res, {
        format: req.query.format,
        filenameBase: 'template-master-desa',
        sheets: [
          {
            name: 'Master Desa',
            columns: [
              { header: 'Nama Desa', key: 'nama', width: 28 },
              { header: 'Daerah', key: 'nama_daerah', width: 28 },
            ],
            rows: sample,
          },
        ],
        csvHeaders: ['Nama Desa', 'Daerah'],
        csvRows: sample.map((r) => [r.nama, r.nama_daerah]),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/import', optionalFileUpload, async (req, res, next) => {
    try {
      let parsed;
      try {
        parsed = await extractSpreadsheetFromRequest(req);
      } catch (err) {
        return res.status(400).json({ error: err.message });
      }

      if (parsed.rows.length === 0) {
        return res.status(400).json({ error: 'Spreadsheet tidak memiliki baris data untuk diimport.' });
      }

      const autoCreate = parseBooleanInput(req.body?.autoCreateMaster, true);

      const summary = await db.transaction(async (tx) => {
        let imported = 0;
        let skipped = 0;
        const createdMaster = { daerah: 0 };

        for (const entry of parsed.rows) {
          const rowLabel = `Baris ${entry.rowNumber}`;
          const nama = pickField(entry.data, ['nama desa', 'desa', 'nama']);
          const namaDaerah = pickField(entry.data, ['daerah', 'nama daerah']);
          if (!nama) {
            throw Object.assign(new Error(`${rowLabel}: Nama Desa wajib diisi.`), { statusCode: 400 });
          }

          let idDaerah;
          try {
            idDaerah = await ensureDaerah(tx, namaDaerah, autoCreate, createdMaster, rowLabel);
          } catch (err) {
            throw Object.assign(err, { statusCode: 400 });
          }

          const existing = await tx.get(
            'SELECT id_desa FROM desa WHERE id_daerah = ? AND LOWER(TRIM(nama)) = LOWER(TRIM(?))',
            [idDaerah, nama]
          );
          if (existing) {
            skipped += 1;
          } else {
            await tx.execute('INSERT INTO desa (nama, id_daerah) VALUES (?, ?)', [nama, idDaerah]);
            imported += 1;
          }
        }
        return { imported, skipped, total: parsed.rows.length, createdMaster };
      });

      res.json(summary);
    } catch (err) {
      if (err.statusCode === 400) {
        return res.status(400).json({ error: err.message });
      }
      next(err);
    }
  });

  router.get('/', async (req, res, next) => {
    try {
      const idDaerah = req.query.id_daerah ? Number(req.query.id_daerah) : null;
      res.json(await listDesa(idDaerah));
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const nama = typeof req.body?.nama === 'string' ? req.body.nama.trim() : '';
      const id_daerah = Number(req.body?.id_daerah);

      if (!nama) {
        return res.status(400).json({ error: 'Nama desa wajib diisi.' });
      }
      if (!Number.isInteger(id_daerah) || id_daerah <= 0) {
        return res.status(400).json({ error: 'Daerah wajib dipilih.' });
      }

      const daerah = await db.get('SELECT id_daerah, nama FROM daerah WHERE id_daerah = ?', [id_daerah]);
      if (!daerah) {
        return res.status(400).json({ error: 'Daerah yang dipilih tidak ditemukan.' });
      }

      const duplicate = await db.get(
        'SELECT id_desa FROM desa WHERE id_daerah = ? AND LOWER(TRIM(nama)) = LOWER(TRIM(?))',
        [id_daerah, nama]
      );
      if (duplicate) {
        return res.status(409).json({
          error: `Nama desa "${nama}" sudah digunakan di daerah "${daerah.nama}".`,
        });
      }

      const result = await db.execute('INSERT INTO desa (nama, id_daerah) VALUES (?, ?)', [
        nama,
        id_daerah,
      ]);
      res.status(201).json({
        id_desa: result.insertId,
        nama,
        id_daerah,
        nama_daerah: daerah.nama,
        jumlah_kelompok: 0,
      });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const nama = typeof req.body?.nama === 'string' ? req.body.nama.trim() : '';
      const id_daerah = Number(req.body?.id_daerah);

      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'ID desa tidak valid.' });
      }
      if (!nama) {
        return res.status(400).json({ error: 'Nama desa wajib diisi.' });
      }
      if (!Number.isInteger(id_daerah) || id_daerah <= 0) {
        return res.status(400).json({ error: 'Daerah wajib dipilih.' });
      }

      const current = await db.get('SELECT id_desa FROM desa WHERE id_desa = ?', [id]);
      if (!current) {
        return res.status(404).json({ error: 'Desa tidak ditemukan.' });
      }

      const daerah = await db.get('SELECT id_daerah, nama FROM daerah WHERE id_daerah = ?', [id_daerah]);
      if (!daerah) {
        return res.status(400).json({ error: 'Daerah yang dipilih tidak ditemukan.' });
      }

      const duplicate = await db.get(
        'SELECT id_desa FROM desa WHERE id_daerah = ? AND LOWER(TRIM(nama)) = LOWER(TRIM(?)) AND id_desa != ?',
        [id_daerah, nama, id]
      );
      if (duplicate) {
        return res.status(409).json({
          error: `Nama desa "${nama}" sudah digunakan di daerah "${daerah.nama}".`,
        });
      }

      await db.execute('UPDATE desa SET nama = ?, id_daerah = ? WHERE id_desa = ?', [
        nama,
        id_daerah,
        id,
      ]);

      const countRow = await db.get('SELECT COUNT(*) AS total FROM kelompok WHERE id_desa = ?', [id]);
      res.json({
        id_desa: id,
        nama,
        id_daerah,
        nama_daerah: daerah.nama,
        jumlah_kelompok: Number(countRow.total),
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'ID desa tidak valid.' });
      }

      const current = await db.get('SELECT id_desa, nama FROM desa WHERE id_desa = ?', [id]);
      if (!current) {
        return res.status(404).json({ error: 'Desa tidak ditemukan.' });
      }

      const used = await db.get('SELECT COUNT(*) AS total FROM kelompok WHERE id_desa = ?', [id]);
      if (Number(used.total) > 0) {
        return res.status(409).json({
          error: `Desa "${current.nama}" tidak boleh dihapus karena masih digunakan oleh ${used.total} kelompok.`,
        });
      }

      await db.execute('DELETE FROM desa WHERE id_desa = ?', [id]);
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = createDesaRouter;
