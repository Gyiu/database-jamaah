const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { createTempSqliteDb, mountRouter } = require('./helpers');
const createBackupRouter = require('../../server/routes/backup');
const { parseMultiSheetXlsxBuffer } = require('../../server/utils/spreadsheet');

describe('server/routes/backup.js', () => {
  let ctxA;
  let ctxB;
  let srvA;
  let srvB;

  beforeEach(async () => {
    ctxA = await createTempSqliteDb();
    ctxB = await createTempSqliteDb();
    srvA = await mountRouter(createBackupRouter(ctxA.db));
    srvB = await mountRouter(createBackupRouter(ctxB.db));
  });

  afterEach(async () => {
    await srvA.close();
    await srvB.close();
    await ctxA.cleanup();
    await ctxB.cleanup();
  });

  it('GET /template-all menghasilkan workbook 5 sheet + Panduan', async () => {
    const tpl = await srvA.requestBuffer('/template-all');
    assert.strictEqual(tpl.status, 200);
    assert.ok(tpl.disposition.includes('template-database-bangsal-timur-all.xlsx'));

    const sheets = await parseMultiSheetXlsxBuffer(tpl.buffer);
    assert.ok(sheets.daerah);
    assert.ok(sheets.desa);
    assert.ok(sheets.kelompok);
    assert.ok(sheets.dapuan);
    assert.ok(sheets.jamaah);
    assert.ok(sheets.panduan);
  });

  it('GET /export-all dan POST /import-all (merge & replace) memindahkan seluruh data dan relasi keluarga', async () => {
    // Seed data lengkap di DB A
    const drId = (await ctxA.db.execute('INSERT INTO daerah (nama) VALUES (?)', ['Bangsal Timur']))
      .insertId;
    const dsId = (
      await ctxA.db.execute('INSERT INTO desa (nama, id_daerah) VALUES (?, ?)', ['Bangsal', drId])
    ).insertId;
    const klId = (
      await ctxA.db.execute('INSERT INTO kelompok (nama, id_desa) VALUES (?, ?)', ['Barat', dsId])
    ).insertId;
    const dpKetua = (await ctxA.db.execute('INSERT INTO dapuan (nama) VALUES (?)', ['Ketua']))
      .insertId;
    const dpAnggota = (await ctxA.db.execute('INSERT INTO dapuan (nama) VALUES (?)', ['Anggota']))
      .insertId;

    const krtId = '0101012612140001';
    await ctxA.db.execute(
      `INSERT INTO jamaah (id_jamaah, nama, tempat_tanggal_lahir, jenis_kelamin, id_dapuan, dapuan, id_kelompok, status_menikah, is_kepala_rumah_tangga)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [krtId, 'Bapak Ahmad', 'Mojokerto, 10 Mei 1985', 'Laki-laki', dpKetua, 'Ketua', klId, 'Menikah']
    );

    await ctxA.db.execute(
      `INSERT INTO jamaah (id_jamaah, nama, tempat_tanggal_lahir, jenis_kelamin, id_dapuan, dapuan, id_kelompok, status_menikah, is_kepala_rumah_tangga, id_kepala_rumah_tangga, status_keluarga)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [
        '0101012612140002',
        'Ibu Siti',
        'Mojokerto, 12 Juni 1989',
        'Perempuan',
        dpAnggota,
        'Anggota',
        klId,
        'Menikah',
        krtId,
        'Istri',
      ]
    );

    // Export All dari DB A
    const exp = await srvA.requestBuffer('/export-all');
    assert.strictEqual(exp.status, 200);
    assert.ok(exp.disposition.includes('database-bangsal-timur-all.xlsx'));

    // Import All (merge) ke DB B yang masih kosong
    const impMerge = await srvB.uploadFile('/import-all', exp.buffer, 'all.xlsx', { mode: 'merge' });
    assert.strictEqual(impMerge.status, 200);
    assert.strictEqual(impMerge.data.imported.daerah, 1);
    assert.strictEqual(impMerge.data.imported.desa, 1);
    assert.strictEqual(impMerge.data.imported.kelompok, 1);
    assert.strictEqual(impMerge.data.imported.dapuan, 2);
    assert.strictEqual(impMerge.data.imported.jamaah, 2);

    const jamaahB = await ctxB.db.query('SELECT * FROM jamaah ORDER BY id_jamaah ASC');
    assert.strictEqual(jamaahB.length, 2);
    assert.match(String(jamaahB[0].id_jamaah), /^\d{16}$/);
    assert.match(String(jamaahB[1].id_jamaah), /^\d{16}$/);
    assert.strictEqual(jamaahB[0].nama, 'Bapak Ahmad');
    assert.strictEqual(Number(jamaahB[0].is_kepala_rumah_tangga), 1);
    assert.strictEqual(jamaahB[1].nama, 'Ibu Siti');
    assert.strictEqual(String(jamaahB[1].id_kepala_rumah_tangga), String(jamaahB[0].id_jamaah));
    assert.strictEqual(jamaahB[1].status_keluarga, 'Istri');

    // Tambahkan data dummy di DB B lalu lakukan Import All dengan mode replace -> data lama terganti, users tetap aman
    await ctxB.db.execute('INSERT INTO daerah (nama) VALUES (?)', ['Daerah Dummy']);
    const impReplace = await srvB.uploadFile('/import-all', exp.buffer, 'all.xlsx', {
      mode: 'replace',
    });
    assert.strictEqual(impReplace.status, 200);
    assert.strictEqual(impReplace.data.mode, 'replace');

    const daerahAfterReplace = await ctxB.db.query('SELECT * FROM daerah');
    assert.strictEqual(daerahAfterReplace.length, 1);
    assert.strictEqual(daerahAfterReplace[0].nama, 'Bangsal Timur');

    const usersAfterReplace = await ctxB.db.query('SELECT * FROM users');
    assert.strictEqual(usersAfterReplace.length, 1);
    assert.strictEqual(usersAfterReplace[0].username, 'admin');
  });
});
