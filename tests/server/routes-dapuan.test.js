const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { createTempSqliteDb, mountRouter } = require('./helpers');
const createDapuanRouter = require('../../server/routes/dapuan');
const { buildXlsxBuffer, parseSpreadsheetBuffer } = require('../../server/utils/spreadsheet');

describe('server/routes/dapuan.js', () => {
  let ctx;
  let srv;

  beforeEach(async () => {
    ctx = await createTempSqliteDb();
    srv = await mountRouter(createDapuanRouter(ctx.db));
  });

  afterEach(async () => {
    await srv.close();
    await ctx.cleanup();
  });

  it('POST / validasi nama wajib diisi (400) dan menolak duplikat case-insensitive (409)', async () => {
    const empty = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: '  ' }),
    });
    assert.strictEqual(empty.status, 400);

    const created = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: 'Ketua' }),
    });
    assert.strictEqual(created.status, 201);
    assert.strictEqual(created.data.nama, 'Ketua');
    assert.strictEqual(created.data.jumlah_jamaah, 0);

    const dup = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: 'ketua' }),
    });
    assert.strictEqual(dup.status, 409);
  });

  it('GET / dan PUT /:id memperbarui nama dapuan dan menolak hapus jika masih digunakan jamaah', async () => {
    const dr = await ctx.db.execute('INSERT INTO daerah (nama) VALUES (?)', ['Bangsal Timur']);
    const ds = await ctx.db.execute('INSERT INTO desa (nama, id_daerah) VALUES (?, ?)', [
      'Bangsal',
      dr.insertId,
    ]);
    const kl = await ctx.db.execute('INSERT INTO kelompok (nama, id_desa) VALUES (?, ?)', [
      'Barat',
      ds.insertId,
    ]);

    const dp = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: 'Mubaligh' }),
    });

    const jmId = '0101012612140001';
    await ctx.db.execute(
      `INSERT INTO jamaah (id_jamaah, nama, jenis_kelamin, id_dapuan, dapuan, id_kelompok)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [jmId, 'Ustadz Ali', 'Laki-laki', dp.data.id_dapuan, 'Mubaligh', kl.insertId]
    );

    const list = await srv.request('/');
    assert.strictEqual(list.data.length, 1);
    assert.strictEqual(list.data[0].jumlah_jamaah, 1);

    const updated = await srv.request(`/${dp.data.id_dapuan}`, {
      method: 'PUT',
      body: JSON.stringify({ nama: 'Mubaligh Daerah' }),
    });
    assert.strictEqual(updated.status, 200);
    assert.strictEqual(updated.data.nama, 'Mubaligh Daerah');

    const jmRow = await ctx.db.get('SELECT dapuan FROM jamaah WHERE id_jamaah = ?', [jmId]);
    assert.strictEqual(jmRow.dapuan, 'Mubaligh Daerah');

    const blocked = await srv.request(`/${dp.data.id_dapuan}`, { method: 'DELETE' });
    assert.strictEqual(blocked.status, 409);

    await ctx.db.execute('DELETE FROM jamaah WHERE id_jamaah = ?', [jmId]);
    const ok = await srv.request(`/${dp.data.id_dapuan}`, { method: 'DELETE' });
    assert.strictEqual(ok.status, 200);
  });

  it('GET /export, GET /template, dan POST /import mendukung Excel & CSV', async () => {
    await srv.request('/', { method: 'POST', body: JSON.stringify({ nama: 'Anggota' }) });

    const exp = await srv.requestBuffer('/export?format=xlsx');
    assert.strictEqual(exp.status, 200);
    const parsed = await parseSpreadsheetBuffer(exp.buffer, 'master-dapuan.xlsx');
    assert.strictEqual(parsed.rows.length, 1);
    assert.strictEqual(parsed.rows[0].data['nama dapuan'], 'Anggota');

    const tpl = await srv.requestBuffer('/template?format=csv');
    assert.strictEqual(tpl.status, 200);

    const impBuf = await buildXlsxBuffer([
      {
        name: 'Dapuan',
        columns: [{ header: 'Nama Dapuan', key: 'nama', width: 20 }],
        rows: [{ nama: 'Anggota' }, { nama: 'Sekretaris' }],
      },
    ]);
    const imp = await srv.uploadFile('/import', impBuf, 'dapuan.xlsx');
    assert.strictEqual(imp.status, 200);
    assert.strictEqual(imp.data.imported, 1);
    assert.strictEqual(imp.data.skipped, 1);
  });
});
