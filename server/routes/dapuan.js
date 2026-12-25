const express = require('express');
const {
  optionalFileUpload,
  extractSpreadsheetFromRequest,
  sendSpreadsheetResponse,
  pickField,
} = require('../utils/importExportHelpers');

function createDapuanRouter(db) {
  const router = express.Router();

  async function listDapuan() {
    const rows = await db.query(
      `SELECT dp.id_dapuan, dp.nama, COUNT(j.id_jamaah) AS jumlah_jamaah
       FROM dapuan dp
       LEFT JOIN jamaah j ON j.id_dapuan = dp.id_dapuan
       GROUP BY dp.id_dapuan, dp.nama
       ORDER BY dp.nama ASC`
    );
    return rows.map((r) => ({
      id_dapuan: Number(r.id_dapuan),
      nama: r.nama,
      jumlah_jamaah: Number(r.jumlah_jamaah),
    }));
  }

  router.get('/export', async (req, res, next) => {
    try {
      const rows = await listDapuan();
      await sendSpreadsheetResponse(res, {
        format: req.query.format,
        filenameBase: 'master-dapuan',
        sheets: [
          {
            name: 'Master Dapuan',
            columns: [
              { header: 'ID Dapuan', key: 'id_dapuan', width: 14 },
              { header: 'Nama Dapuan', key: 'nama', width: 32 },
              { header: 'Jumlah Jamaah', key: 'jumlah_jamaah', width: 16 },
            ],
            rows,
          },
        ],
        csvHeaders: ['ID Dapuan', 'Nama Dapuan', 'Jumlah Jamaah'],
        csvRows: rows.map((r) => [r.id_dapuan, r.nama, r.jumlah_jamaah]),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/template', async (req, res, next) => {
    try {
      const sample = [{ nama: 'Ketua' }, { nama: 'Pengurus' }, { nama: 'Anggota' }];
      await sendSpreadsheetResponse(res, {
        format: req.query.format,
        filenameBase: 'template-master-dapuan',
        sheets: [
          {
            name: 'Master Dapuan',
            columns: [{ header: 'Nama Dapuan', key: 'nama', width: 32 }],
            rows: sample,
          },
        ],
        csvHeaders: ['Nama Dapuan'],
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
          const nama = pickField(entry.data, ['nama dapuan', 'dapuan', 'nama']);
          if (!nama) {
            throw Object.assign(new Error(`Baris ${entry.rowNumber}: Nama Dapuan wajib diisi.`), {
              statusCode: 400,
            });
          }
          const existing = await tx.get(
            'SELECT id_dapuan FROM dapuan WHERE LOWER(TRIM(nama)) = LOWER(TRIM(?))',
            [nama]
          );
          if (existing) {
            skipped += 1;
          } else {
            await tx.execute('INSERT INTO dapuan (nama) VALUES (?)', [nama]);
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
      res.json(await listDapuan());
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const nama = typeof req.body?.nama === 'string' ? req.body.nama.trim() : '';
      if (!nama) {
        return res.status(400).json({ error: 'Nama dapuan wajib diisi.' });
      }

      const existing = await db.get(
        'SELECT id_dapuan FROM dapuan WHERE LOWER(TRIM(nama)) = LOWER(TRIM(?))',
        [nama]
      );
      if (existing) {
        return res.status(409).json({ error: 'Nama dapuan sudah ada dan tidak boleh sama.' });
      }

      const result = await db.execute('INSERT INTO dapuan (nama) VALUES (?)', [nama]);
      res.status(201).json({
        id_dapuan: result.insertId,
        nama,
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
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'ID dapuan tidak valid.' });
      }
      if (!nama) {
        return res.status(400).json({ error: 'Nama dapuan wajib diisi.' });
      }

      const current = await db.get('SELECT id_dapuan FROM dapuan WHERE id_dapuan = ?', [id]);
      if (!current) {
        return res.status(404).json({ error: 'Dapuan tidak ditemukan.' });
      }

      const duplicate = await db.get(
        'SELECT id_dapuan FROM dapuan WHERE LOWER(TRIM(nama)) = LOWER(TRIM(?)) AND id_dapuan != ?',
        [nama, id]
      );
      if (duplicate) {
        return res.status(409).json({ error: 'Nama dapuan sudah ada dan tidak boleh sama.' });
      }

      await db.transaction(async (tx) => {
        await tx.execute('UPDATE dapuan SET nama = ? WHERE id_dapuan = ?', [nama, id]);
        await tx.execute('UPDATE jamaah SET dapuan = ? WHERE id_dapuan = ?', [nama, id]);
      });

      const countRow = await db.get(
        'SELECT COUNT(*) AS total FROM jamaah WHERE id_dapuan = ?',
        [id]
      );
      res.json({
        id_dapuan: id,
        nama,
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
        return res.status(400).json({ error: 'ID dapuan tidak valid.' });
      }

      const current = await db.get('SELECT id_dapuan, nama FROM dapuan WHERE id_dapuan = ?', [id]);
      if (!current) {
        return res.status(404).json({ error: 'Dapuan tidak ditemukan.' });
      }

      const used = await db.get('SELECT COUNT(*) AS total FROM jamaah WHERE id_dapuan = ?', [id]);
      if (Number(used.total) > 0) {
        return res.status(409).json({
          error: `Dapuan "${current.nama}" tidak boleh dihapus karena masih digunakan oleh ${used.total} jamaah.`,
        });
      }

      await db.execute('DELETE FROM dapuan WHERE id_dapuan = ?', [id]);
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = createDapuanRouter;
