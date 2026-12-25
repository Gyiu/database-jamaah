const express = require('express');
const {
  optionalFileUpload,
  extractSpreadsheetFromRequest,
  sendSpreadsheetResponse,
  pickField,
} = require('../utils/importExportHelpers');

function createDaerahRouter(db) {
  const router = express.Router();

  async function listDaerah() {
    const rows = await db.query(
      `SELECT d.id_daerah, d.nama, COUNT(ds.id_desa) AS jumlah_desa
       FROM daerah d
       LEFT JOIN desa ds ON ds.id_daerah = d.id_daerah
       GROUP BY d.id_daerah, d.nama
       ORDER BY d.nama ASC`
    );
    return rows.map((r) => ({
      id_daerah: Number(r.id_daerah),
      nama: r.nama,
      jumlah_desa: Number(r.jumlah_desa),
    }));
  }

  router.get('/export', async (req, res, next) => {
    try {
      const rows = await listDaerah();
      await sendSpreadsheetResponse(res, {
        format: req.query.format,
        filenameBase: 'master-daerah',
        sheets: [
          {
            name: 'Master Daerah',
            columns: [
              { header: 'ID Daerah', key: 'id_daerah', width: 14 },
              { header: 'Nama Daerah', key: 'nama', width: 32 },
              { header: 'Jumlah Desa', key: 'jumlah_desa', width: 16 },
            ],
            rows,
          },
        ],
        csvHeaders: ['ID Daerah', 'Nama Daerah', 'Jumlah Desa'],
        csvRows: rows.map((r) => [r.id_daerah, r.nama, r.jumlah_desa]),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/template', async (req, res, next) => {
    try {
      const sample = [{ nama: 'Bangsal Timur' }, { nama: 'Mojosari' }];
      await sendSpreadsheetResponse(res, {
        format: req.query.format,
        filenameBase: 'template-master-daerah',
        sheets: [
          {
            name: 'Master Daerah',
            columns: [{ header: 'Nama Daerah', key: 'nama', width: 32 }],
            rows: sample,
          },
        ],
        csvHeaders: ['Nama Daerah'],
        csvRows: sample.map((r) => [r.nama]),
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

      const summary = await db.transaction(async (tx) => {
        let imported = 0;
        let skipped = 0;
        for (const entry of parsed.rows) {
          const nama = pickField(entry.data, ['nama daerah', 'nama', 'daerah']);
          if (!nama) {
            throw Object.assign(new Error(`Baris ${entry.rowNumber}: Nama Daerah wajib diisi.`), {
              statusCode: 400,
            });
          }
          const existing = await tx.get(
            'SELECT id_daerah FROM daerah WHERE LOWER(TRIM(nama)) = LOWER(TRIM(?))',
            [nama]
          );
          if (existing) {
            skipped += 1;
          } else {
            await tx.execute('INSERT INTO daerah (nama) VALUES (?)', [nama]);
            imported += 1;
          }
        }
        return { imported, skipped, total: parsed.rows.length };
      });

      res.json(summary);
    } catch (err) {
      if (err.statusCode === 400) {
        return res.status(400).json({ error: err.message });
      }
      next(err);
    }
  });

  router.get('/', async (_req, res, next) => {
    try {
      res.json(await listDaerah());
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const nama = typeof req.body?.nama === 'string' ? req.body.nama.trim() : '';
      if (!nama) {
        return res.status(400).json({ error: 'Nama daerah wajib diisi.' });
      }

      const existing = await db.get(
        'SELECT id_daerah FROM daerah WHERE LOWER(TRIM(nama)) = LOWER(TRIM(?))',
        [nama]
      );
      if (existing) {
        return res.status(409).json({ error: 'Nama daerah sudah ada dan tidak boleh sama.' });
      }

      const result = await db.execute('INSERT INTO daerah (nama) VALUES (?)', [nama]);
      res.status(201).json({
        id_daerah: result.insertId,
        nama,
        jumlah_desa: 0,
      });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const nama = typeof req.body?.nama === 'string' ? req.body.nama.trim() : '';
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'ID daerah tidak valid.' });
      }
      if (!nama) {
        return res.status(400).json({ error: 'Nama daerah wajib diisi.' });
      }

      const current = await db.get('SELECT id_daerah FROM daerah WHERE id_daerah = ?', [id]);
      if (!current) {
        return res.status(404).json({ error: 'Daerah tidak ditemukan.' });
      }

      const duplicate = await db.get(
        'SELECT id_daerah FROM daerah WHERE LOWER(TRIM(nama)) = LOWER(TRIM(?)) AND id_daerah != ?',
        [nama, id]
      );
      if (duplicate) {
        return res.status(409).json({ error: 'Nama daerah sudah ada dan tidak boleh sama.' });
      }

      await db.execute('UPDATE daerah SET nama = ? WHERE id_daerah = ?', [nama, id]);
      const countRow = await db.get('SELECT COUNT(*) AS total FROM desa WHERE id_daerah = ?', [id]);
      res.json({
        id_daerah: id,
        nama,
        jumlah_desa: Number(countRow.total),
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'ID daerah tidak valid.' });
      }

      const current = await db.get('SELECT id_daerah, nama FROM daerah WHERE id_daerah = ?', [id]);
      if (!current) {
        return res.status(404).json({ error: 'Daerah tidak ditemukan.' });
      }

      const used = await db.get('SELECT COUNT(*) AS total FROM desa WHERE id_daerah = ?', [id]);
      if (Number(used.total) > 0) {
        return res.status(409).json({
          error: `Daerah "${current.nama}" tidak boleh dihapus karena masih digunakan oleh ${used.total} desa.`,
        });
      }

      await db.execute('DELETE FROM daerah WHERE id_daerah = ?', [id]);
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = createDaerahRouter;
