const express = require('express');
const {
  buildXlsxBuffer,
  parseMultiSheetXlsxBuffer,
  fetchGoogleSheetBuffer,
} = require('../utils/spreadsheet');
const {
  optionalFileUpload,
  pickField,
  ensureDaerah,
  ensureDesa,
  ensureKelompok,
  ensureDapuan,
} = require('../utils/importExportHelpers');
const {
  validateFamilyConsistency,
  normalizeGenderInput,
  normalizeMaritalInput,
  parseIsKrtCell,
} = require('./jamaah');
const { generateUniqueJamaahId } = require('../utils/jamaahId');

async function resolveImportedJamaahId(tx, oldId, item, usedIds) {
  if (oldId && /^\d{16}$/.test(oldId) && !usedIds.has(oldId)) {
    const exists = await tx.get('SELECT id_jamaah FROM jamaah WHERE id_jamaah = ?', [oldId]);
    if (!exists) {
      usedIds.add(oldId);
      return oldId;
    }
  }
  return generateUniqueJamaahId(tx, item, { usedSet: usedIds });
}

function pickSheet(sheets, aliases) {
  for (const name of aliases) {
    if (sheets[name]) return sheets[name];
  }
  return null;
}

function createBackupRouter(db) {
  const router = express.Router();

  router.get('/export-all', async (_req, res, next) => {
    try {
      const [daerahRows, desaRows, kelompokRows, dapuanRows, jamaahRows] = await Promise.all([
        db.query('SELECT id_daerah, nama FROM daerah ORDER BY nama ASC'),
        db.query(
          `SELECT ds.id_desa, ds.nama, dr.nama AS nama_daerah
           FROM desa ds
           INNER JOIN daerah dr ON dr.id_daerah = ds.id_daerah
           ORDER BY dr.nama ASC, ds.nama ASC`
        ),
        db.query(
          `SELECT k.id_kelompok, k.nama, ds.nama AS nama_desa, dr.nama AS nama_daerah
           FROM kelompok k
           INNER JOIN desa ds ON ds.id_desa = k.id_desa
           INNER JOIN daerah dr ON dr.id_daerah = ds.id_daerah
           ORDER BY dr.nama ASC, ds.nama ASC, k.nama ASC`
        ),
        db.query('SELECT id_dapuan, nama FROM dapuan ORDER BY nama ASC'),
        db.query(
          `SELECT j.id_jamaah, j.nama, j.tempat_tanggal_lahir, j.jenis_kelamin, j.status_menikah,
                  COALESCE(dp.nama, j.dapuan, '') AS dapuan,
                  dr.nama AS nama_daerah, ds.nama AS nama_desa, k.nama AS nama_kelompok,
                  j.is_kepala_rumah_tangga, j.id_kepala_rumah_tangga,
                  krt.nama AS nama_kepala_rumah_tangga, j.status_keluarga
           FROM jamaah j
           INNER JOIN kelompok k ON k.id_kelompok = j.id_kelompok
           INNER JOIN desa ds ON ds.id_desa = k.id_desa
           INNER JOIN daerah dr ON dr.id_daerah = ds.id_daerah
           LEFT JOIN dapuan dp ON dp.id_dapuan = j.id_dapuan
           LEFT JOIN jamaah krt ON krt.id_jamaah = j.id_kepala_rumah_tangga
           ORDER BY COALESCE(j.id_kepala_rumah_tangga, j.id_jamaah) DESC, j.is_kepala_rumah_tangga DESC, j.id_jamaah ASC`
        ),
      ]);

      const buf = await buildXlsxBuffer([
        {
          name: 'Daerah',
          columns: [
            { header: 'ID Daerah', key: 'id_daerah', width: 14 },
            { header: 'Nama Daerah', key: 'nama', width: 32 },
          ],
          rows: daerahRows.map((r) => ({
            id_daerah: Number(r.id_daerah),
            nama: r.nama,
          })),
        },
        {
          name: 'Desa',
          columns: [
            { header: 'ID Desa', key: 'id_desa', width: 12 },
            { header: 'Nama Desa', key: 'nama', width: 28 },
            { header: 'Daerah', key: 'nama_daerah', width: 28 },
          ],
          rows: desaRows.map((r) => ({
            id_desa: Number(r.id_desa),
            nama: r.nama,
            nama_daerah: r.nama_daerah,
          })),
        },
        {
          name: 'Kelompok',
          columns: [
            { header: 'ID Kelompok', key: 'id_kelompok', width: 14 },
            { header: 'Nama Kelompok', key: 'nama', width: 28 },
            { header: 'Desa', key: 'nama_desa', width: 24 },
            { header: 'Daerah', key: 'nama_daerah', width: 24 },
          ],
          rows: kelompokRows.map((r) => ({
            id_kelompok: Number(r.id_kelompok),
            nama: r.nama,
            nama_desa: r.nama_desa,
            nama_daerah: r.nama_daerah,
          })),
        },
        {
          name: 'Dapuan',
          columns: [
            { header: 'ID Dapuan', key: 'id_dapuan', width: 14 },
            { header: 'Nama Dapuan', key: 'nama', width: 28 },
          ],
          rows: dapuanRows.map((r) => ({
            id_dapuan: Number(r.id_dapuan),
            nama: r.nama,
          })),
        },
        {
          name: 'Jamaah',
          columns: [
            { header: 'ID Jamaah', key: 'id_jamaah', width: 20 },
            { header: 'Nama', key: 'nama', width: 26 },
            { header: 'Tempat, Tanggal Lahir', key: 'tempat_tanggal_lahir', width: 26 },
            { header: 'Jenis Kelamin', key: 'jenis_kelamin', width: 15 },
            { header: 'Status Menikah', key: 'status_menikah', width: 16 },
            { header: 'Dapuan', key: 'dapuan', width: 18 },
            { header: 'Daerah', key: 'nama_daerah', width: 20 },
            { header: 'Desa', key: 'nama_desa', width: 20 },
            { header: 'Kelompok', key: 'nama_kelompok', width: 22 },
            { header: 'Kepala Rumah Tangga', key: 'kepala_rumah_tangga', width: 22 },
            { header: 'ID Kepala Rumah Tangga', key: 'id_kepala_rumah_tangga', width: 24 },
            { header: 'Nama Kepala Rumah Tangga', key: 'nama_kepala_rumah_tangga', width: 26 },
            { header: 'Status Keluarga', key: 'status_keluarga', width: 18 },
          ],
          rows: jamaahRows.map((r) => ({
            id_jamaah: String(r.id_jamaah),
            nama: r.nama,
            tempat_tanggal_lahir: r.tempat_tanggal_lahir || '',
            jenis_kelamin: r.jenis_kelamin,
            status_menikah: r.status_menikah || 'Belum',
            dapuan: r.dapuan || '',
            nama_daerah: r.nama_daerah,
            nama_desa: r.nama_desa,
            nama_kelompok: r.nama_kelompok,
            kepala_rumah_tangga: Number(r.is_kepala_rumah_tangga) ? 'Ya' : 'Tidak',
            id_kepala_rumah_tangga:
              r.id_kepala_rumah_tangga !== null &&
              r.id_kepala_rumah_tangga !== undefined &&
              String(r.id_kepala_rumah_tangga).trim() !== ''
                ? String(r.id_kepala_rumah_tangga)
                : '',
            nama_kepala_rumah_tangga: r.nama_kepala_rumah_tangga || '',
            status_keluarga: r.status_keluarga || '',
          })),
        },
      ]);

      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="database-bangsal-timur-all.xlsx"'
      );
      return res.send(buf);
    } catch (err) {
      next(err);
    }
  });

  router.get('/template-all', async (_req, res, next) => {
    try {
      const buf = await buildXlsxBuffer([
        {
          name: 'Daerah',
          columns: [{ header: 'Nama Daerah', key: 'nama', width: 32 }],
          rows: [{ nama: 'Bangsal Timur' }],
        },
        {
          name: 'Desa',
          columns: [
            { header: 'Nama Desa', key: 'nama', width: 28 },
            { header: 'Daerah', key: 'nama_daerah', width: 28 },
          ],
          rows: [{ nama: 'Bangsal', nama_daerah: 'Bangsal Timur' }],
        },
        {
          name: 'Kelompok',
          columns: [
            { header: 'Nama Kelompok', key: 'nama', width: 28 },
            { header: 'Desa', key: 'nama_desa', width: 24 },
            { header: 'Daerah', key: 'nama_daerah', width: 24 },
          ],
          rows: [{ nama: 'Kelompok Barat', nama_desa: 'Bangsal', nama_daerah: 'Bangsal Timur' }],
        },
        {
          name: 'Dapuan',
          columns: [{ header: 'Nama Dapuan', key: 'nama', width: 28 }],
          rows: [{ nama: 'Ketua' }, { nama: 'Anggota' }],
        },
        {
          name: 'Jamaah',
          columns: [
            { header: 'ID Jamaah', key: 'id_jamaah', width: 20 },
            { header: 'Nama', key: 'nama', width: 26 },
            { header: 'Tempat, Tanggal Lahir', key: 'tempat_tanggal_lahir', width: 26 },
            { header: 'Jenis Kelamin', key: 'jenis_kelamin', width: 15 },
            { header: 'Status Menikah', key: 'status_menikah', width: 16 },
            { header: 'Dapuan', key: 'dapuan', width: 18 },
            { header: 'Daerah', key: 'nama_daerah', width: 20 },
            { header: 'Desa', key: 'nama_desa', width: 20 },
            { header: 'Kelompok', key: 'nama_kelompok', width: 22 },
            { header: 'Kepala Rumah Tangga', key: 'kepala_rumah_tangga', width: 22 },
            { header: 'ID Kepala Rumah Tangga', key: 'id_kepala_rumah_tangga', width: 24 },
            { header: 'Nama Kepala Rumah Tangga', key: 'nama_kepala_rumah_tangga', width: 26 },
            { header: 'Status Keluarga', key: 'status_keluarga', width: 18 },
          ],
          rows: [
            {
              id_jamaah: '0101012612140001',
              nama: 'Ahmad Fauzi',
              tempat_tanggal_lahir: 'Mojokerto, 10 Mei 1990',
              jenis_kelamin: 'Laki-laki',
              status_menikah: 'Menikah',
              dapuan: 'Ketua',
              nama_daerah: 'Bangsal Timur',
              nama_desa: 'Bangsal',
              nama_kelompok: 'Kelompok Barat',
              kepala_rumah_tangga: 'Ya',
              id_kepala_rumah_tangga: '',
              nama_kepala_rumah_tangga: '',
              status_keluarga: '',
            },
            {
              id_jamaah: '0101012612140002',
              nama: 'Siti Aminah',
              tempat_tanggal_lahir: 'Mojokerto, 15 Agustus 1993',
              jenis_kelamin: 'Perempuan',
              status_menikah: 'Menikah',
              dapuan: 'Anggota',
              nama_daerah: 'Bangsal Timur',
              nama_desa: 'Bangsal',
              nama_kelompok: 'Kelompok Barat',
              kepala_rumah_tangga: 'Tidak',
              id_kepala_rumah_tangga: '0101012612140001',
              nama_kepala_rumah_tangga: 'Ahmad Fauzi',
              status_keluarga: 'Istri',
            },
          ],
        },
        {
          name: 'Panduan',
          columns: [
            { header: 'Sheet', key: 'sheet', width: 20 },
            { header: 'Keterangan', key: 'ket', width: 70 },
          ],
          rows: [
            {
              sheet: 'Daerah, Desa, Kelompok, Dapuan',
              ket: 'Data master yang akan dibuat/digunakan ulang secara berurutan saat Import All.',
            },
            {
              sheet: 'Jamaah',
              ket: 'Data jamaah beserta relasi Kepala Rumah Tangga & Anggota Keluarga.',
            },
            {
              sheet: 'Google Spreadsheet',
              ket: 'File ini dapat diupload ke Google Sheets, diedit, lalu diunduh sebagai .xlsx atau diimport via link Google Sheets.',
            },
          ],
        },
      ]);

      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="template-database-bangsal-timur-all.xlsx"'
      );
      return res.send(buf);
    } catch (err) {
      next(err);
    }
  });

  router.post('/import-all', optionalFileUpload, async (req, res, next) => {
    try {
      let buffer;
      if (req.file && req.file.buffer) {
        buffer = req.file.buffer;
      } else {
        const googleSheetUrl =
          typeof req.body?.googleSheetUrl === 'string' ? req.body.googleSheetUrl.trim() : '';
        if (!googleSheetUrl) {
          return res.status(400).json({
            error: 'Silakan upload file Excel (.xlsx) hasil Export All atau masukkan link Google Spreadsheet.',
          });
        }
        try {
          buffer = await fetchGoogleSheetBuffer(googleSheetUrl);
        } catch (err) {
          return res.status(400).json({ error: err.message });
        }
      }

      let sheets;
      try {
        sheets = await parseMultiSheetXlsxBuffer(buffer);
      } catch (err) {
        return res.status(400).json({ error: err.message });
      }

      const daerahSheet = pickSheet(sheets, ['daerah', 'master daerah']);
      const desaSheet = pickSheet(sheets, ['desa', 'master desa']);
      const kelompokSheet = pickSheet(sheets, ['kelompok', 'master kelompok']);
      const dapuanSheet = pickSheet(sheets, ['dapuan', 'master dapuan']);
      const jamaahSheet = pickSheet(sheets, ['jamaah', 'data jamaah', 'master jamaah']);

      if (!daerahSheet && !desaSheet && !kelompokSheet && !dapuanSheet && !jamaahSheet) {
        return res.status(400).json({
          error:
            'File Excel tidak memiliki sheet yang dikenali (Daerah, Desa, Kelompok, Dapuan, Jamaah).',
        });
      }

      const mode = req.body?.mode === 'replace' ? 'replace' : 'merge';

      // Pre-validate Jamaah rows before opening transaction edits
      const preparedJamaah = [];
      if (jamaahSheet) {
        for (const entry of jamaahSheet.rows) {
          const rowLabel = `Sheet Jamaah Baris ${entry.rowNumber}`;
          const d = entry.data;
          const oldIdRaw = pickField(d, ['id jamaah', 'id']);
          const nama = pickField(d, ['nama', 'nama lengkap', 'nama jamaah']);
          if (!nama) {
            return res.status(400).json({ error: `${rowLabel}: Nama jamaah wajib diisi.` });
          }

          const tempat_tanggal_lahir = pickField(d, [
            'tempat tanggal lahir',
            'ttl',
            'tempat tgl lahir',
          ]);
          const rawGender = pickField(d, ['jenis kelamin', 'gender', 'jk', 'kelamin']);
          const jenis_kelamin = normalizeGenderInput(rawGender);
          if (!jenis_kelamin) {
            return res.status(400).json({
              error: `${rowLabel}: Jenis kelamin "${rawGender}" tidak valid.`,
            });
          }

          const rawMarital = pickField(d, ['status menikah', 'menikah', 'status perkawinan']);
          const status_menikah = normalizeMaritalInput(rawMarital);
          if (!status_menikah) {
            return res.status(400).json({
              error: `${rowLabel}: Status menikah "${rawMarital}" tidak valid.`,
            });
          }

          const dapuan = pickField(d, ['dapuan', 'jabatan']);
          const namaDaerah = pickField(d, ['daerah', 'nama daerah']);
          const namaDesa = pickField(d, ['desa', 'nama desa']);
          const namaKelompok = pickField(d, ['kelompok', 'nama kelompok']);
          if (!namaKelompok) {
            return res.status(400).json({ error: `${rowLabel}: Kolom Kelompok wajib diisi.` });
          }

          const krtRefName = pickField(d, [
            'nama kepala rumah tangga',
            'kepala keluarga',
            'nama krt',
            'krt induk',
          ]);
          const krtRefIdRaw = pickField(d, ['id kepala rumah tangga', 'id krt']);
          const rawIsKrt = pickField(d, [
            'kepala rumah tangga',
            'is kepala rumah tangga',
            'status rt',
            'krt',
          ]);
          const is_kepala_rumah_tangga = parseIsKrtCell(
            rawIsKrt,
            Boolean(krtRefName || krtRefIdRaw)
          );
          if (is_kepala_rumah_tangga === null) {
            return res.status(400).json({
              error: `${rowLabel}: Kolom Kepala Rumah Tangga "${rawIsKrt}" tidak valid.`,
            });
          }

          let status_keluarga = null;
          if (!is_kepala_rumah_tangga) {
            if (!krtRefName && !krtRefIdRaw) {
              return res.status(400).json({
                error: `${rowLabel}: Nama/ID Kepala Rumah Tangga wajib diisi karena bukan KRT.`,
              });
            }
            status_keluarga = pickField(d, ['status keluarga', 'hubungan keluarga', 'status']);
            if (!status_keluarga) {
              return res.status(400).json({ error: `${rowLabel}: Status Keluarga wajib diisi.` });
            }
            const consistencyErr = validateFamilyConsistency(
              status_keluarga,
              jenis_kelamin,
              status_menikah
            );
            if (consistencyErr) {
              return res.status(400).json({ error: `${rowLabel}: ${consistencyErr}` });
            }
          }

          preparedJamaah.push({
            rowLabel,
            oldId: oldIdRaw && /^\d{1,16}$/.test(oldIdRaw.trim()) ? oldIdRaw.trim() : null,
            nama,
            tempat_tanggal_lahir,
            jenis_kelamin,
            status_menikah,
            dapuan,
            namaDaerah,
            namaDesa,
            namaKelompok,
            is_kepala_rumah_tangga,
            krtRefName,
            krtRefIdRaw,
            status_keluarga,
          });
        }
      }

      const summary = await db.transaction(async (tx) => {
        const imported = { daerah: 0, desa: 0, kelompok: 0, dapuan: 0, jamaah: 0 };
        const skipped = { daerah: 0, desa: 0, kelompok: 0, dapuan: 0 };

        if (mode === 'replace') {
          await tx.execute('UPDATE jamaah SET id_kepala_rumah_tangga = NULL');
          await tx.execute('DELETE FROM jamaah');
          await tx.execute('DELETE FROM kelompok');
          await tx.execute('DELETE FROM desa');
          await tx.execute('DELETE FROM daerah');
          await tx.execute('DELETE FROM dapuan');
        }

        // 1. Daerah
        if (daerahSheet) {
          for (const entry of daerahSheet.rows) {
            const nama = pickField(entry.data, ['nama daerah', 'nama', 'daerah']);
            if (!nama) {
              throw Object.assign(
                new Error(`Sheet Daerah Baris ${entry.rowNumber}: Nama Daerah wajib diisi.`),
                { statusCode: 400 }
              );
            }
            const existing = await tx.get(
              'SELECT id_daerah FROM daerah WHERE LOWER(TRIM(nama)) = LOWER(TRIM(?))',
              [nama]
            );
            if (existing) {
              skipped.daerah += 1;
            } else {
              await tx.execute('INSERT INTO daerah (nama) VALUES (?)', [nama]);
              imported.daerah += 1;
            }
          }
        }

        // 2. Desa
        if (desaSheet) {
          for (const entry of desaSheet.rows) {
            const rowLabel = `Sheet Desa Baris ${entry.rowNumber}`;
            const nama = pickField(entry.data, ['nama desa', 'desa', 'nama']);
            const namaDaerah = pickField(entry.data, ['daerah', 'nama daerah']);
            if (!nama) {
              throw Object.assign(new Error(`${rowLabel}: Nama Desa wajib diisi.`), {
                statusCode: 400,
              });
            }
            let idDaerah;
            try {
              idDaerah = await ensureDaerah(tx, namaDaerah, true, imported, rowLabel);
            } catch (err) {
              throw Object.assign(err, { statusCode: 400 });
            }
            const existing = await tx.get(
              'SELECT id_desa FROM desa WHERE id_daerah = ? AND LOWER(TRIM(nama)) = LOWER(TRIM(?))',
              [idDaerah, nama]
            );
            if (existing) {
              skipped.desa += 1;
            } else {
              await tx.execute('INSERT INTO desa (nama, id_daerah) VALUES (?, ?)', [
                nama,
                idDaerah,
              ]);
              imported.desa += 1;
            }
          }
        }

        // 3. Kelompok
        if (kelompokSheet) {
          for (const entry of kelompokSheet.rows) {
            const rowLabel = `Sheet Kelompok Baris ${entry.rowNumber}`;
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
              idDesa = await ensureDesa(tx, namaDesa, namaDaerah, true, imported, rowLabel);
            } catch (err) {
              throw Object.assign(err, { statusCode: 400 });
            }
            const existing = await tx.get(
              'SELECT id_kelompok FROM kelompok WHERE id_desa = ? AND LOWER(TRIM(nama)) = LOWER(TRIM(?))',
              [idDesa, nama]
            );
            if (existing) {
              skipped.kelompok += 1;
            } else {
              await tx.execute('INSERT INTO kelompok (nama, id_desa) VALUES (?, ?)', [
                nama,
                idDesa,
              ]);
              imported.kelompok += 1;
            }
          }
        }

        // 4. Dapuan
        if (dapuanSheet) {
          for (const entry of dapuanSheet.rows) {
            const nama = pickField(entry.data, ['nama dapuan', 'dapuan', 'nama']);
            if (!nama) {
              throw Object.assign(
                new Error(`Sheet Dapuan Baris ${entry.rowNumber}: Nama Dapuan wajib diisi.`),
                { statusCode: 400 }
              );
            }
            const existing = await tx.get(
              'SELECT id_dapuan FROM dapuan WHERE LOWER(TRIM(nama)) = LOWER(TRIM(?))',
              [nama]
            );
            if (existing) {
              skipped.dapuan += 1;
            } else {
              await tx.execute('INSERT INTO dapuan (nama) VALUES (?)', [nama]);
              imported.dapuan += 1;
            }
          }
        }

        // 5. Jamaah (2-pass KRT -> Anggota)
        if (preparedJamaah.length > 0) {
          const kelompokMetaCache = new Map();

          for (const item of preparedJamaah) {
            try {
              item.id_kelompok = await ensureKelompok(tx, {
                namaKelompok: item.namaKelompok,
                namaDesa: item.namaDesa,
                namaDaerah: item.namaDaerah,
                autoCreate: true,
                stats: imported,
                rowLabel: item.rowLabel,
              });
              if (!kelompokMetaCache.has(item.id_kelompok)) {
                const detail = await tx.get(
                  `SELECT k.id_kelompok, k.id_desa, ds.id_daerah
                   FROM kelompok k
                   INNER JOIN desa ds ON ds.id_desa = k.id_desa
                   WHERE k.id_kelompok = ?`,
                  [item.id_kelompok]
                );
                kelompokMetaCache.set(item.id_kelompok, {
                  id_daerah: Number(detail.id_daerah),
                  id_desa: Number(detail.id_desa),
                });
              }
              const meta = kelompokMetaCache.get(item.id_kelompok);
              item.id_daerah = meta.id_daerah;
              item.id_desa = meta.id_desa;

              const dp = await ensureDapuan(tx, item.dapuan, true, imported, item.rowLabel);
              item.id_dapuan = dp.id_dapuan;
              item.dapuan = dp.dapuan;
            } catch (err) {
              throw Object.assign(err, { statusCode: 400 });
            }
          }

          const krtRows = preparedJamaah.filter((p) => p.is_kepala_rumah_tangga);
          const anggotaRows = preparedJamaah.filter((p) => !p.is_kepala_rumah_tangga);

          const usedIds = new Set();
          const oldIdToNewId = new Map();
          const createdKrtList = [];

          for (const krt of krtRows) {
            const newId = await resolveImportedJamaahId(tx, krt.oldId, krt, usedIds);
            await tx.execute(
              `INSERT INTO jamaah
                (id_jamaah, nama, tempat_tanggal_lahir, jenis_kelamin, id_dapuan, dapuan, id_kelompok, status_menikah, is_kepala_rumah_tangga, id_kepala_rumah_tangga, status_keluarga)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, NULL, NULL)`,
              [
                newId,
                krt.nama,
                krt.tempat_tanggal_lahir,
                krt.jenis_kelamin,
                krt.id_dapuan,
                krt.dapuan,
                krt.id_kelompok,
                krt.status_menikah,
              ]
            );
            if (krt.oldId) {
              oldIdToNewId.set(krt.oldId, newId);
            }
            createdKrtList.push({
              id_jamaah: newId,
              namaLower: krt.nama.trim().toLowerCase(),
              id_kelompok: krt.id_kelompok,
            });
            imported.jamaah += 1;
          }

          for (const ag of anggotaRows) {
            let krtId = null;

            const oldRef = ag.krtRefIdRaw ? String(ag.krtRefIdRaw).trim() : '';
            if (oldRef && /^\d{1,16}$/.test(oldRef)) {
              if (oldIdToNewId.has(oldRef)) {
                krtId = oldIdToNewId.get(oldRef);
              } else {
                const foundById = await tx.get(
                  'SELECT id_jamaah, is_kepala_rumah_tangga FROM jamaah WHERE id_jamaah = ?',
                  [oldRef]
                );
                if (foundById && Number(foundById.is_kepala_rumah_tangga)) {
                  krtId = String(foundById.id_jamaah);
                }
              }
            }

            if (!krtId && ag.krtRefName) {
              const targetLower = ag.krtRefName.trim().toLowerCase();
              const fromBatchSameKelompok = createdKrtList.filter(
                (c) => c.namaLower === targetLower && c.id_kelompok === ag.id_kelompok
              );
              const fromBatchAny = createdKrtList.filter((c) => c.namaLower === targetLower);

              if (fromBatchSameKelompok.length === 1) {
                krtId = fromBatchSameKelompok[0].id_jamaah;
              } else if (fromBatchAny.length === 1) {
                krtId = fromBatchAny[0].id_jamaah;
              } else {
                const dbSameKelompok = await tx.query(
                  `SELECT id_jamaah FROM jamaah
                   WHERE is_kepala_rumah_tangga = 1 AND LOWER(TRIM(nama)) = LOWER(TRIM(?)) AND id_kelompok = ?`,
                  [ag.krtRefName, ag.id_kelompok]
                );
                if (dbSameKelompok.length === 1) {
                  krtId = String(dbSameKelompok[0].id_jamaah);
                } else {
                  const dbAny = await tx.query(
                    `SELECT id_jamaah FROM jamaah
                     WHERE is_kepala_rumah_tangga = 1 AND LOWER(TRIM(nama)) = LOWER(TRIM(?))`,
                    [ag.krtRefName]
                  );
                  if (dbAny.length === 1) {
                    krtId = String(dbAny[0].id_jamaah);
                  }
                }
              }
            }

            if (!krtId) {
              throw Object.assign(
                new Error(
                  `${ag.rowLabel}: Kepala rumah tangga "${ag.krtRefName || ag.krtRefIdRaw}" tidak ditemukan.`
                ),
                { statusCode: 400 }
              );
            }

            const newAgId = await resolveImportedJamaahId(tx, ag.oldId, ag, usedIds);
            await tx.execute(
              `INSERT INTO jamaah
                (id_jamaah, nama, tempat_tanggal_lahir, jenis_kelamin, id_dapuan, dapuan, id_kelompok, status_menikah, is_kepala_rumah_tangga, id_kepala_rumah_tangga, status_keluarga)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
              [
                newAgId,
                ag.nama,
                ag.tempat_tanggal_lahir,
                ag.jenis_kelamin,
                ag.id_dapuan,
                ag.dapuan,
                ag.id_kelompok,
                ag.status_menikah,
                krtId,
                ag.status_keluarga,
              ]
            );
            imported.jamaah += 1;
          }
        }

        return { mode, imported, skipped };
      });

      res.json(summary);
    } catch (err) {
      if (err.statusCode === 400) {
        return res.status(400).json({ error: err.message });
      }
      next(err);
    }
  });

  return router;
}

module.exports = createBackupRouter;
