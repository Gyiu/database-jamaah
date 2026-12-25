const multer = require('multer');
const {
  buildXlsxBuffer,
  toCsvBuffer,
  parseSpreadsheetBuffer,
  fetchGoogleSheetBuffer,
} = require('./spreadsheet');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

function optionalFileUpload(req, res, next) {
  const contentType = req.headers['content-type'] || '';
  if (contentType.includes('multipart/form-data')) {
    return upload.single('file')(req, res, (err) => {
      if (err) {
        return res.status(400).json({ error: `Gagal mengunggah file: ${err.message}` });
      }
      return next();
    });
  }
  return next();
}

async function extractSpreadsheetFromRequest(req) {
  if (req.file && req.file.buffer) {
    return parseSpreadsheetBuffer(req.file.buffer, req.file.originalname);
  }
  const googleSheetUrl =
    typeof req.body?.googleSheetUrl === 'string' ? req.body.googleSheetUrl.trim() : '';
  if (googleSheetUrl) {
    const buffer = await fetchGoogleSheetBuffer(googleSheetUrl);
    return parseSpreadsheetBuffer(buffer, 'google-sheet.xlsx');
  }
  throw new Error('Silakan upload file Excel (.xlsx/.csv) atau masukkan link Google Spreadsheet.');
}

async function sendSpreadsheetResponse(
  res,
  { format, filenameBase, sheets, csvHeaders, csvRows }
) {
  const fmt = String(format || 'xlsx').toLowerCase() === 'csv' ? 'csv' : 'xlsx';
  if (fmt === 'csv') {
    const buf = toCsvBuffer(csvHeaders, csvRows);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.csv"`);
    return res.send(buf);
  }

  const buf = await buildXlsxBuffer(sheets);
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.xlsx"`);
  return res.send(buf);
}

function pickField(record, aliases) {
  for (const key of aliases) {
    if (record[key] !== undefined && record[key] !== '') {
      return String(record[key]).trim();
    }
  }
  return '';
}

function parseBooleanInput(raw, defaultValue = true) {
  if (raw === undefined || raw === null || raw === '') return defaultValue;
  if (typeof raw === 'boolean') return raw;
  const s = String(raw).trim().toLowerCase();
  return s === '1' || s === 'true' || s === 'ya' || s === 'yes';
}

async function ensureDaerah(tx, namaDaerah, autoCreate, stats, rowLabel) {
  const clean = String(namaDaerah || '').trim();
  if (!clean) {
    throw new Error(`${rowLabel}: Nama Daerah wajib diisi.`);
  }
  let row = await tx.get(
    'SELECT id_daerah, nama FROM daerah WHERE LOWER(TRIM(nama)) = LOWER(TRIM(?))',
    [clean]
  );
  if (!row) {
    if (!autoCreate) {
      throw new Error(`${rowLabel}: Daerah "${clean}" tidak ditemukan di Master Daerah.`);
    }
    const ins = await tx.execute('INSERT INTO daerah (nama) VALUES (?)', [clean]);
    row = { id_daerah: ins.insertId, nama: clean };
    if (stats) stats.daerah += 1;
  }
  return Number(row.id_daerah);
}

async function ensureDesa(tx, namaDesa, namaDaerah, autoCreate, stats, rowLabel) {
  const cleanDesa = String(namaDesa || '').trim();
  if (!cleanDesa) {
    throw new Error(`${rowLabel}: Nama Desa wajib diisi.`);
  }

  let row;
  if (String(namaDaerah || '').trim()) {
    const idDaerah = await ensureDaerah(tx, namaDaerah, autoCreate, stats, rowLabel);
    row = await tx.get(
      'SELECT id_desa FROM desa WHERE id_daerah = ? AND LOWER(TRIM(nama)) = LOWER(TRIM(?))',
      [idDaerah, cleanDesa]
    );
    if (!row) {
      if (!autoCreate) {
        throw new Error(
          `${rowLabel}: Desa "${cleanDesa}" di daerah "${namaDaerah}" tidak ditemukan.`
        );
      }
      const ins = await tx.execute('INSERT INTO desa (nama, id_daerah) VALUES (?, ?)', [
        cleanDesa,
        idDaerah,
      ]);
      row = { id_desa: ins.insertId };
      if (stats) stats.desa += 1;
    }
    return Number(row.id_desa);
  }

  const matches = await tx.query(
    'SELECT id_desa FROM desa WHERE LOWER(TRIM(nama)) = LOWER(TRIM(?))',
    [cleanDesa]
  );
  if (matches.length === 1) {
    return Number(matches[0].id_desa);
  }
  if (matches.length > 1) {
    throw new Error(
      `${rowLabel}: Desa "${cleanDesa}" ditemukan di lebih dari 1 daerah. Harap isi kolom Daerah.`
    );
  }
  throw new Error(`${rowLabel}: Kolom Daerah wajib diisi untuk membuat/menemukan Desa "${cleanDesa}".`);
}

async function ensureKelompok(tx, { namaKelompok, namaDesa, namaDaerah, autoCreate, stats, rowLabel }) {
  const cleanKelompok = String(namaKelompok || '').trim();
  if (!cleanKelompok) {
    throw new Error(`${rowLabel}: Nama Kelompok wajib diisi.`);
  }

  if (String(namaDesa || '').trim()) {
    const idDesa = await ensureDesa(tx, namaDesa, namaDaerah, autoCreate, stats, rowLabel);
    let row = await tx.get(
      'SELECT id_kelompok FROM kelompok WHERE id_desa = ? AND LOWER(TRIM(nama)) = LOWER(TRIM(?))',
      [idDesa, cleanKelompok]
    );
    if (!row) {
      if (!autoCreate) {
        throw new Error(
          `${rowLabel}: Kelompok "${cleanKelompok}" di desa "${namaDesa}" tidak ditemukan.`
        );
      }
      const ins = await tx.execute('INSERT INTO kelompok (nama, id_desa) VALUES (?, ?)', [
        cleanKelompok,
        idDesa,
      ]);
      row = { id_kelompok: ins.insertId };
      if (stats) stats.kelompok += 1;
    }
    return Number(row.id_kelompok);
  }

  const matches = await tx.query(
    'SELECT id_kelompok FROM kelompok WHERE LOWER(TRIM(nama)) = LOWER(TRIM(?))',
    [cleanKelompok]
  );
  if (matches.length === 1) {
    return Number(matches[0].id_kelompok);
  }
  if (matches.length > 1) {
    throw new Error(
      `${rowLabel}: Kelompok "${cleanKelompok}" ditemukan di lebih dari 1 desa. Harap isi kolom Desa dan Daerah.`
    );
  }
  throw new Error(
    `${rowLabel}: Kelompok "${cleanKelompok}" tidak ditemukan. Isi kolom Desa & Daerah agar dapat dibuat otomatis.`
  );
}

async function ensureDapuan(tx, namaDapuan, autoCreate, stats, rowLabel) {
  const clean = String(namaDapuan || '').trim();
  if (!clean) {
    return { id_dapuan: null, dapuan: '' };
  }
  let row = await tx.get(
    'SELECT id_dapuan, nama FROM dapuan WHERE LOWER(TRIM(nama)) = LOWER(TRIM(?))',
    [clean]
  );
  if (!row) {
    if (!autoCreate) {
      throw new Error(`${rowLabel}: Dapuan "${clean}" tidak ditemukan di Master Dapuan.`);
    }
    const ins = await tx.execute('INSERT INTO dapuan (nama) VALUES (?)', [clean]);
    row = { id_dapuan: ins.insertId, nama: clean };
    if (stats) stats.dapuan = (stats.dapuan || 0) + 1;
  }
  return { id_dapuan: Number(row.id_dapuan), dapuan: row.nama };
}

module.exports = {
  optionalFileUpload,
  extractSpreadsheetFromRequest,
  sendSpreadsheetResponse,
  pickField,
  parseBooleanInput,
  ensureDaerah,
  ensureDesa,
  ensureKelompok,
  ensureDapuan,
};
