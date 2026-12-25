const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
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
} = require('../../server/utils/spreadsheet');

describe('server/utils/spreadsheet.js', () => {
  it('normalizeHeader menormalkan BOM, tanda baca, underscore, dan spasi', () => {
    assert.strictEqual(normalizeHeader('\uFEFFTempat, Tanggal Lahir'), 'tempat tanggal lahir');
    assert.strictEqual(normalizeHeader('jenis_kelamin (L/P)'), 'jenis kelamin l p');
  });

  it('cellToString mengonversi Date, richText, formula result, dan null dengan aman', () => {
    assert.strictEqual(cellToString(null), '');
    assert.strictEqual(cellToString(new Date('2025-05-10T00:00:00Z')), '2025-05-10');
    assert.strictEqual(cellToString({ richText: [{ text: 'Ahmad ' }, { text: 'Fauzi' }] }), 'Ahmad Fauzi');
    assert.strictEqual(cellToString({ formula: 'A1', result: 42 }), '42');
    assert.strictEqual(cellToString({ text: 'Link', hyperlink: 'https://example.com' }), 'Link');
  });

  it('detectCsvDelimiter & parseCsvText mendukung koma, titik koma, kutipan, dan newline dalam kutip', () => {
    assert.strictEqual(detectCsvDelimiter('Nama,Alamat,Kelompok'), ',');
    assert.strictEqual(detectCsvDelimiter('Nama;Alamat;Kelompok'), ';');

    const csv = '\uFEFFNama;TTL;Dapuan\r\n"Budi, S.Pd";"Mojokerto, 1 Jan 1990";"Ketua"\r\nAni;"Surabaya";Anggota';
    const rows = parseCsvText(csv);
    assert.strictEqual(rows.length, 3);
    assert.deepStrictEqual(rows[0], ['Nama', 'TTL', 'Dapuan']);
    assert.deepStrictEqual(rows[1], ['Budi, S.Pd', 'Mojokerto, 1 Jan 1990', 'Ketua']);
    assert.deepStrictEqual(rows[2], ['Ani', 'Surabaya', 'Anggota']);
  });

  it('toCsvBuffer & parseSpreadsheetBuffer melakukan round-trip CSV dengan BOM UTF-8', async () => {
    const buf = toCsvBuffer(['Nama', 'Catatan'], [['Ahmad', 'Baris, "satu"']]);
    const parsed = await parseSpreadsheetBuffer(buf, 'test.csv');
    assert.deepStrictEqual(parsed.headers, ['nama', 'catatan']);
    assert.strictEqual(parsed.rows.length, 1);
    assert.strictEqual(parsed.rows[0].rowNumber, 2);
    assert.deepStrictEqual(parsed.rows[0].data, { nama: 'Ahmad', catatan: 'Baris, "satu"' });
  });

  it('buildXlsxBuffer & parseSpreadsheetBuffer melakukan round-trip file Excel (.xlsx)', async () => {
    const buf = await buildXlsxBuffer([
      {
        name: 'Sheet1',
        columns: [
          { header: 'Nama', key: 'nama', width: 20 },
          { header: 'Daerah', key: 'daerah', width: 20 },
        ],
        rows: [
          { nama: 'Ahmad', daerah: 'Bangsal Timur' },
          { nama: 'Siti', daerah: 'Mojosari' },
        ],
      },
    ]);

    const parsed = await parseSpreadsheetBuffer(buf, 'data.xlsx');
    assert.deepStrictEqual(parsed.headers, ['nama', 'daerah']);
    assert.strictEqual(parsed.rows.length, 2);
    assert.strictEqual(parsed.rows[0].rowNumber, 2);
    assert.deepStrictEqual(parsed.rows[0].data, { nama: 'Ahmad', daerah: 'Bangsal Timur' });
    assert.deepStrictEqual(parsed.rows[1].data, { nama: 'Siti', daerah: 'Mojosari' });
  });

  it('parseMultiSheetXlsxBuffer membaca seluruh sheet dalam workbook dan menolak buffer non-xlsx', async () => {
    const buf = await buildXlsxBuffer([
      {
        name: 'Daerah',
        columns: [{ header: 'Nama Daerah', key: 'nama', width: 20 }],
        rows: [{ nama: 'Bangsal Timur' }],
      },
      {
        name: 'Dapuan',
        columns: [{ header: 'Nama Dapuan', key: 'nama', width: 20 }],
        rows: [{ nama: 'Ketua' }],
      },
    ]);

    const sheets = await parseMultiSheetXlsxBuffer(buf);
    assert.strictEqual(sheets.daerah.rows.length, 1);
    assert.strictEqual(sheets.dapuan.rows[0].data['nama dapuan'], 'Ketua');

    await assert.rejects(
      async () => parseMultiSheetXlsxBuffer(Buffer.from('plain,csv')),
      /Excel \(\.xlsx\)/
    );
  });

  it('parseGoogleSheetUrl memvalidasi dan mengonversi link Google Spreadsheet ke URL export xlsx', () => {
    const url = parseGoogleSheetUrl(
      'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjK_123/edit?gid=456#gid=456'
    );
    assert.strictEqual(
      url,
      'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjK_123/export?format=xlsx&gid=456'
    );

    assert.throws(() => parseGoogleSheetUrl('http://docs.google.com/spreadsheets/d/123'), /https/);
    assert.throws(() => parseGoogleSheetUrl('https://evil.example.com/spreadsheets/d/123'), /docs\.google\.com/);
    assert.throws(() => parseGoogleSheetUrl('https://docs.google.com/document/d/123'), /tidak dikenali/);
  });

  it('fetchGoogleSheetBuffer mengunduh buffer valid dan menolak sheet privat (HTML)', async () => {
    const xlsxBuf = await buildXlsxBuffer([
      {
        name: 'Jamaah',
        columns: [{ header: 'Nama', key: 'nama', width: 20 }],
        rows: [{ nama: 'Test' }],
      },
    ]);

    const okBuf = await fetchGoogleSheetBuffer(
      'https://docs.google.com/spreadsheets/d/abc123/edit',
      async () => ({
        ok: true,
        headers: { get: () => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
        arrayBuffer: async () => xlsxBuf,
      })
    );
    assert.ok(Buffer.isBuffer(okBuf));

    await assert.rejects(
      async () =>
        fetchGoogleSheetBuffer('https://docs.google.com/spreadsheets/d/abc123/edit', async () => ({
          ok: true,
          headers: { get: () => 'text/html' },
          arrayBuffer: async () => Buffer.from('<html>Login</html>'),
        })),
      /privat/i
    );
  });
});
