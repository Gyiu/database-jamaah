const express = require('express');
const {
  optionalFileUpload,
  extractSpreadsheetFromRequest,
  sendSpreadsheetResponse,
  pickField,
  parseBooleanInput,
  ensureDesa,
} = require('../utils/importExportHelpers');

function createKelompokRouter(db) {
  const router = express.Router();

  async function listKelompok({ idDesa = null, idDaerah = null } = {}) {
    const conditions = [];
    const params = [];

    if (idDesa && Number.isInteger(idDesa)) {
      conditions.push('k.id_desa = ?');
      params.push(idDesa);
    }
    if (idDaerah && Number.isInteger(idDaerah)) {
      conditions.push('ds.id_daerah = ?');
      params.push(idDaerah);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const rows = await db.query(
      `SELECT k.id_kelompok, k.nama, k.id_desa,
              ds.nama AS nama_desa, ds.id_daerah,
              dr.nama AS nama_daerah,
              COUNT(j.id_jamaah) AS jumlah_jamaah
       FROM kelompok k
       INNER JOIN desa ds ON ds.id_desa = k.id_desa
       INNER JOIN daerah dr ON dr.id_daerah = ds.id_daerah
       LEFT JOIN jamaah j ON j.id_kelompok = k.id_kelompok
       ${where}
       GROUP BY k.id_kelompok, k.nama, k.id_desa, ds.nama, ds.id_daerah, dr.nama
       ORDER BY dr.nama ASC, ds.nama ASC, k.nama ASC`,
      params
    );

    return rows.map((r) => ({
      id_kelompok: Number(r.id_kelompok),
      nama: r.nama,
      id_desa: Number(r.id_desa),
      nama_desa: r.nama_desa,
      id_daerah: Number(r.id_daerah),
      nama_daerah: r.nama_daerah,
      jumlah_jamaah: Number(r.jumlah_jamaah),
    }));
  }

  router.get('/export', async (req, res, next) => {
    try {
      const idDesa = req.query.id_desa ? Number(req.query.id_desa) : null;
      const idDaerah = req.query.id_daerah ? Number(req.query.id_daerah) : null;
      const rows = await listKelompok({ idDesa, idDaerah });
      await sendSpreadsheetResponse(res, {
        format: req.query.format,
        filenameBase: 'master-kelompok',
        sheets: [
          {
            name: 'Master Kelompok',
            columns: [
              { header: 'ID Kelompok', key: 'id_kelompok', width: 14 },
              { header: 'Nama Kelompok', key: 'nama', width: 28 },
              { header: 'Desa', key: 'nama_desa', width: 24 },
              { header: 'Daerah', key: 'nama_daerah', width: 24 },
              { header: 'Jumlah Jamaah', key: 'jumlah_jamaah', width: 16 },
            ],
            rows,
          },
        ],
        csvHeaders: ['ID Kelompok', 'Nama Kelompok', 'Desa', 'Daerah', 'Jumlah Jamaah'],
        csvRows: rows.map((r) => [
          r.id_kelompok,
          r.nama,
          r.nama_desa,
          r.nama_daerah,
          r.jumlah_jamaah,
        ]),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/template', async (req, res, next) => {
    try {
      const sample = [
        { nama: 'Kelompok Barat', nama_desa: 'Bangsal', nama_daerah: 'Bangsal Timur' },
        { nama: 'Kelompok Timur', nama_desa: 'Bangsal', nama_daerah: 'Bangsal Timur' },
      ];
      await sendSpreadsheetResponse(res, {
        format: req.query.format,
        filenameBase: 'template-master-kelompok',
        sheets: [
          {
            name: 'Master Kelompok',
            columns: [
              { header: 'Nama Kelompok', key: 'nama', width: 28 },
              { header: 'Desa', key: 'nama_desa', width: 24 },
              { header: 'Daerah', key: 'nama_daerah', width: 24 },
            ],
            rows: sample,
          },
        ],
        csvHeaders: ['Nama Kelompok', 'Desa', 'Daerah'],
        csvRows: sample.map((r) => [r.nama, r.nama_desa, r.nama_daerah]),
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
        const createdMaster = { daerah: 0, desa: 0 };

        for (const entry of parsed.rows) {
          const rowLabel = `Baris ${entry.rowNumber}`;
          const nama = pickField(entry.data, ['nama kelompok', 'kelompok', 'nama']);
          const namaDesa = pickField(entry.data, ['desa', 'nama desa']);
          const namaDaerah = pickField(entry.data, ['daerah', 'nama daerah']);
          if (!nama) {
            throw Object.assign(new Error(`${rowLabel}: Nama Kelompok wajib diisi.`), {
              statusCode: 400,
            });
          }

          let idDesa;
          try {
            idDesa = await ensureDesa(tx, namaDesa, namaDaerah, autoCreate, createdMaster, rowLabel);
          } catch (err) {
            throw Object.assign(err, { statusCode: 400 });
          }

          const existing = await tx.get(
            'SELECT id_kelompok FROM kelompok WHERE id_desa = ? AND LOWER(TRIM(nama)) = LOWER(TRIM(?))',
            [idDesa, nama]
          );
          if (existing) {
            skipped += 1;
          } else {
            await tx.execute('INSERT INTO kelompok (nama, id_desa) VALUES (?, ?)', [nama, idDesa]);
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
      const idDesa = req.query.id_desa ? Number(req.query.id_desa) : null;
      const idDaerah = req.query.id_daerah ? Number(req.query.id_daerah) : null;
      res.json(await listKelompok({ idDesa, idDaerah }));
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const nama = typeof req.body?.nama === 'string' ? req.body.nama.trim() : '';
      const id_desa = Number(req.body?.id_desa);

      if (!nama) {
        return res.status(400).json({ error: 'Nama kelompok wajib diisi.' });
      }
      if (!Number.isInteger(id_desa) || id_desa <= 0) {
        return res.status(400).json({ error: 'Desa wajib dipilih.' });
      }

      const desa = await db.get(
        `SELECT ds.id_desa, ds.nama AS nama_desa, ds.id_daerah, dr.nama AS nama_daerah
         FROM desa ds
         INNER JOIN daerah dr ON dr.id_daerah = ds.id_daerah
         WHERE ds.id_desa = ?`,
        [id_desa]
      );
      if (!desa) {
        return res.status(400).json({ error: 'Desa yang dipilih tidak ditemukan.' });
      }

      const duplicate = await db.get(
        'SELECT id_kelompok FROM kelompok WHERE id_desa = ? AND LOWER(TRIM(nama)) = LOWER(TRIM(?))',
        [id_desa, nama]
      );
      if (duplicate) {
        return res.status(409).json({
          error: `Nama kelompok "${nama}" sudah digunakan di desa "${desa.nama_desa}".`,
        });
      }

      const result = await db.execute('INSERT INTO kelompok (nama, id_desa) VALUES (?, ?)', [
        nama,
        id_desa,
      ]);

      res.status(201).json({
        id_kelompok: result.insertId,
        nama,
        id_desa,
        nama_desa: desa.nama_desa,
        id_daerah: Number(desa.id_daerah),
        nama_daerah: desa.nama_daerah,
        jumlah_jamaah: 0,
      });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const nama = typeof req.body?.nama === 'string' ? req.body.nama.trim() : '';
      const id_desa = Number(req.body?.id_desa);

      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'ID kelompok tidak valid.' });
      }
      if (!nama) {
        return res.status(400).json({ error: 'Nama kelompok wajib diisi.' });
      }
      if (!Number.isInteger(id_desa) || id_desa <= 0) {
        return res.status(400).json({ error: 'Desa wajib dipilih.' });
      }

      const current = await db.get('SELECT id_kelompok FROM kelompok WHERE id_kelompok = ?', [id]);
      if (!current) {
        return res.status(404).json({ error: 'Kelompok tidak ditemukan.' });
      }

      const desa = await db.get(
        `SELECT ds.id_desa, ds.nama AS nama_desa, ds.id_daerah, dr.nama AS nama_daerah
         FROM desa ds
         INNER JOIN daerah dr ON dr.id_daerah = ds.id_daerah
         WHERE ds.id_desa = ?`,
        [id_desa]
      );
      if (!desa) {
        return res.status(400).json({ error: 'Desa yang dipilih tidak ditemukan.' });
      }

      const duplicate = await db.get(
        'SELECT id_kelompok FROM kelompok WHERE id_desa = ? AND LOWER(TRIM(nama)) = LOWER(TRIM(?)) AND id_kelompok != ?',
        [id_desa, nama, id]
      );
      if (duplicate) {
        return res.status(409).json({
          error: `Nama kelompok "${nama}" sudah digunakan di desa "${desa.nama_desa}".`,
        });
      }

      await db.execute('UPDATE kelompok SET nama = ?, id_desa = ? WHERE id_kelompok = ?', [
        nama,
        id_desa,
        id,
      ]);

      const countRow = await db.get('SELECT COUNT(*) AS total FROM jamaah WHERE id_kelompok = ?', [
        id,
      ]);

      res.json({
        id_kelompok: id,
        nama,
        id_desa,
        nama_desa: desa.nama_desa,
        id_daerah: Number(desa.id_daerah),
        nama_daerah: desa.nama_daerah,
        jumlah_jamaah: Number(countRow.total),
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'ID kelompok tidak valid.' });
      }

      const current = await db.get('SELECT id_kelompok, nama FROM kelompok WHERE id_kelompok = ?', [
        id,
      ]);
      if (!current) {
        return res.status(404).json({ error: 'Kelompok tidak ditemukan.' });
      }

      const used = await db.get('SELECT COUNT(*) AS total FROM jamaah WHERE id_kelompok = ?', [id]);
      if (Number(used.total) > 0) {
        return res.status(409).json({
          error: `Kelompok "${current.nama}" tidak boleh dihapus karena masih digunakan oleh ${used.total} jamaah.`,
        });
      }

      await db.execute('DELETE FROM kelompok WHERE id_kelompok = ?', [id]);
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = createKelompokRouter;
