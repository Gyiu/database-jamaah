const ExcelJS = require('exceljs');

function normalizeHeader(value) {
  return String(value || '')
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[.,/()-]+/g, ' ')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cellToString(val) {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return '';
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === 'object') {
    if (Array.isArray(val.richText)) {
      return val.richText.map((part) => part.text || '').join('').trim();
    }
    if (val.text !== undefined) {
      return String(val.text).trim();
    }
    if (val.result !== undefined) {
      return cellToString(val.result);
    }
    if (val.hyperlink !== undefined) {
      return String(val.text || val.hyperlink).trim();
    }
  }
  return String(val).trim();
}

function detectCsvDelimiter(firstLine) {
  let inQuotes = false;
  let commas = 0;
  let semicolons = 0;
  for (let i = 0; i < firstLine.length; i += 1) {
    const ch = firstLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ',') commas += 1;
      else if (ch === ';') semicolons += 1;
    }
  }
  return semicolons > commas ? ';' : ',';
}

function parseCsvText(rawText) {
  const text = String(rawText || '').replace(/^\uFEFF/, '');
  if (!text.trim()) return [];

  const firstNewline = text.search(/\r?\n/);
  const firstLine = firstNewline === -1 ? text : text.slice(0, firstNewline);
  const delimiter = detectCsvDelimiter(firstLine);

  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }

  return rows;
}

function escapeCsvCell(value) {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsvBuffer(headers, rows) {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return Buffer.from(`\uFEFF${lines.join('\r\n')}`, 'utf8');
}

async function buildXlsxBuffer(sheets) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Database Bangsal Timur';
  workbook.created = new Date();

  for (const sheetDef of sheets) {
    const ws = workbook.addWorksheet(sheetDef.name, {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    ws.columns = sheetDef.columns.map((col) => ({
      header: col.header,
      key: col.key,
      width: col.width || 20,
    }));

    const headerRow = ws.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF059669' },
    };
    headerRow.alignment = { vertical: 'middle', horizontal: 'left' };
    headerRow.height = 24;

    for (const rowData of sheetDef.rows) {
      ws.addRow(rowData);
    }
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

function isZipBuffer(buffer) {
  return (
    Buffer.isBuffer(buffer) &&
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  );
}

function extractWorksheetRows(worksheet) {
  const rawRows = [];
  worksheet.eachRow({ includeEmpty: false }, (row) => {
    const vals = [];
    const colCount = row.cellCount;
    for (let c = 1; c <= colCount; c += 1) {
      vals.push(cellToString(row.getCell(c).value));
    }
    rawRows.push({ rowNumber: row.number, values: vals });
  });

  if (rawRows.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = rawRows[0].values.map(normalizeHeader);
  const dataRows = [];
  for (let i = 1; i < rawRows.length; i += 1) {
    const { rowNumber, values } = rawRows[i];
    if (values.every((v) => !v)) continue;
    const record = {};
    headers.forEach((h, idx) => {
      if (h) record[h] = values[idx] ?? '';
    });
    dataRows.push({ rowNumber, data: record });
  }
  return { headers, rows: dataRows };
}

async function parseMultiSheetXlsxBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || !isZipBuffer(buffer)) {
    throw new Error('Import All memerlukan file Excel (.xlsx) multi-sheet atau link Google Spreadsheet.');
  }
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  if (workbook.worksheets.length === 0) {
    throw new Error('File Excel tidak memiliki sheet.');
  }

  const sheets = {};
  for (const ws of workbook.worksheets) {
    const key = normalizeHeader(ws.name);
    sheets[key] = extractWorksheetRows(ws);
  }
  return sheets;
}

async function parseSpreadsheetBuffer(buffer, filename = '') {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('File kosong atau tidak dapat dibaca.');
  }

  const lowerName = String(filename || '').toLowerCase();
  const isCsv = lowerName.endsWith('.csv') || !isZipBuffer(buffer);

  if (!isCsv) {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const worksheet = workbook.worksheets[0];
    if (!worksheet) {
      throw new Error('File Excel tidak memiliki sheet.');
    }
    return extractWorksheetRows(worksheet);
  }

  const rawRows = parseCsvText(buffer.toString('utf8'));
  if (rawRows.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = rawRows[0].map(normalizeHeader);
  const dataRows = [];
  for (let i = 1; i < rawRows.length; i += 1) {
    const values = rawRows[i];
    if (values.every((v) => !v)) continue;
    const record = {};
    headers.forEach((h, idx) => {
      if (h) record[h] = values[idx] ?? '';
    });
    dataRows.push({ rowNumber: i + 1, data: record });
  }
  return { headers, rows: dataRows };
}

function parseGoogleSheetUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw new Error('Link Google Spreadsheet tidak valid.');
  }

  if (parsed.protocol !== 'https:' || parsed.hostname !== 'docs.google.com') {
    throw new Error('URL harus berasal dari https://docs.google.com/spreadsheets/...');
  }

  const match = parsed.pathname.match(/^\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (!match) {
    throw new Error('Format link Google Spreadsheet tidak dikenali.');
  }

  const sheetId = match[1];
  const gid = parsed.searchParams.get('gid');
  const exportUrl = new URL(`https://docs.google.com/spreadsheets/d/${sheetId}/export`);
  exportUrl.searchParams.set('format', 'xlsx');
  if (gid && /^\d+$/.test(gid)) {
    exportUrl.searchParams.set('gid', gid);
  }
  return exportUrl.toString();
}

async function fetchGoogleSheetBuffer(rawUrl, fetchImpl = fetch) {
  const exportUrl = parseGoogleSheetUrl(rawUrl);
  const res = await fetchImpl(exportUrl, { redirect: 'follow' });
  if (!res.ok) {
    throw new Error(
      'Gagal mengunduh Google Spreadsheet. Pastikan akses berbagi diset ke "Siapa saja yang memiliki link dapat melihat", atau unduh sebagai .xlsx/.csv lalu upload.'
    );
  }
  const contentType = res.headers?.get('content-type') || '';
  const arrayBuf = await res.arrayBuffer();
  const buffer = Buffer.from(arrayBuf);

  if (contentType.includes('text/html') && !isZipBuffer(buffer)) {
    throw new Error(
      'Google Spreadsheet bersifat privat atau memerlukan login. Ubah akses ke "Siapa saja yang memiliki link dapat melihat", atau unduh sebagai .xlsx / .csv lalu upload.'
    );
  }

  return buffer;
}

module.exports = {
  normalizeHeader,
  cellToString,
  detectCsvDelimiter,
  parseCsvText,
  toCsvBuffer,
  buildXlsxBuffer,
  parseSpreadsheetBuffer,
  parseMultiSheetXlsxBuffer,
  parseGoogleSheetUrl,
  fetchGoogleSheetBuffer,
};
