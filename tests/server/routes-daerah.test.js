const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { createTempSqliteDb, mountRouter } = require('./helpers');
const createDaerahRouter = require('../../server/routes/daerah');

describe('server/routes/daerah.js', () => {
  let ctx;
  let srv;

  beforeEach(async () => {
    ctx = await createTempSqliteDb();
    srv = await mountRouter(createDaerahRouter(ctx.db));
  });

  afterEach(async () => {
    await srv.close();
    await ctx.cleanup();
  });

  it('POST / validasi nama wajib diisi (400) dan menolak duplikat (409)', async () => {
    const empty = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: '   ' }),
    });
    assert.strictEqual(empty.status, 400);

    const created = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: 'Bangsal Timur' }),
    });
    assert.strictEqual(created.status, 201);
    assert.strictEqual(created.data.nama, 'Bangsal Timur');
    assert.strictEqual(created.data.jumlah_desa, 0);

    const dup = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: 'bangsal timur' }),
    });
    assert.strictEqual(dup.status, 409);
  });

  it('GET / mengembalikan daftar terurut beserta jumlah_desa', async () => {
    const d1 = await srv.request('/', { method: 'POST', body: JSON.stringify({ nama: 'Zeta' }) });
    const d2 = await srv.request('/', { method: 'POST', body: JSON.stringify({ nama: 'Alpha' }) });
    await ctx.db.execute('INSERT INTO desa (nama, id_daerah) VALUES (?, ?)', [
      'Desa 1',
      d2.data.id_daerah,
    ]);

    const list = await srv.request('/');
    assert.strictEqual(list.status, 200);
    assert.strictEqual(list.data.length, 2);
    assert.strictEqual(list.data[0].nama, 'Alpha');
    assert.strictEqual(list.data[0].jumlah_desa, 1);
    assert.strictEqual(list.data[1].id_daerah, d1.data.id_daerah);
    assert.strictEqual(list.data[1].jumlah_desa, 0);
  });

  it('PUT /:id validasi ID, 404, duplikat, dan update nama berhasil', async () => {
    const badId = await srv.request('/abc', {
      method: 'PUT',
      body: JSON.stringify({ nama: 'X' }),
    });
    assert.strictEqual(badId.status, 400);

    const notFound = await srv.request('/999', {
      method: 'PUT',
      body: JSON.stringify({ nama: 'X' }),
    });
    assert.strictEqual(notFound.status, 404);

    const d1 = await srv.request('/', { method: 'POST', body: JSON.stringify({ nama: 'Daerah 1' }) });
    const d2 = await srv.request('/', { method: 'POST', body: JSON.stringify({ nama: 'Daerah 2' }) });

    const blank = await srv.request(`/${d1.data.id_daerah}`, {
      method: 'PUT',
      body: JSON.stringify({ nama: '' }),
    });
    assert.strictEqual(blank.status, 400);

    const dup = await srv.request(`/${d2.data.id_daerah}`, {
      method: 'PUT',
      body: JSON.stringify({ nama: 'daerah 1' }),
    });
    assert.strictEqual(dup.status, 409);

    const updated = await srv.request(`/${d2.data.id_daerah}`, {
      method: 'PUT',
      body: JSON.stringify({ nama: 'Daerah Baru' }),
    });
    assert.strictEqual(updated.status, 200);
    assert.strictEqual(updated.data.nama, 'Daerah Baru');
  });

  it('DELETE /:id menolak hapus jika dipakai desa (409) dan mengizinkan jika kosong (200)', async () => {
    const badId = await srv.request('/0', { method: 'DELETE' });
    assert.strictEqual(badId.status, 400);

    const notFound = await srv.request('/999', { method: 'DELETE' });
    assert.strictEqual(notFound.status, 404);

    const d1 = await srv.request('/', { method: 'POST', body: JSON.stringify({ nama: 'Daerah X' }) });
    const ds = await ctx.db.execute('INSERT INTO desa (nama, id_daerah) VALUES (?, ?)', [
      'Desa X',
      d1.data.id_daerah,
    ]);

    const blocked = await srv.request(`/${d1.data.id_daerah}`, { method: 'DELETE' });
    assert.strictEqual(blocked.status, 409);

    await ctx.db.execute('DELETE FROM desa WHERE id_desa = ?', [ds.insertId]);
    const ok = await srv.request(`/${d1.data.id_daerah}`, { method: 'DELETE' });
    assert.strictEqual(ok.status, 200);
    assert.deepStrictEqual(ok.data, { success: true });
  });

  it('GET /export, GET /template, dan POST /import mendukung Excel & CSV', async () => {
    const { buildXlsxBuffer, parseSpreadsheetBuffer } = require('../../server/utils/spreadsheet');

    await srv.request('/', { method: 'POST', body: JSON.stringify({ nama: 'Daerah Lama' }) });

    const expXlsx = await srv.requestBuffer('/export?format=xlsx');
    assert.strictEqual(expXlsx.status, 200);
    assert.ok(expXlsx.disposition.includes('master-daerah.xlsx'));
    const parsedExp = await parseSpreadsheetBuffer(expXlsx.buffer, 'master-daerah.xlsx');
    assert.strictEqual(parsedExp.rows.length, 1);
    assert.strictEqual(parsedExp.rows[0].data['nama daerah'], 'Daerah Lama');

    const tplCsv = await srv.requestBuffer('/template?format=csv');
    assert.strictEqual(tplCsv.status, 200);
    assert.ok(tplCsv.disposition.includes('template-master-daerah.csv'));

    const importBuf = await buildXlsxBuffer([
      {
        name: 'Daerah',
        columns: [{ header: 'Nama Daerah', key: 'nama', width: 25 }],
        rows: [{ nama: 'Daerah Lama' }, { nama: 'Daerah Baru' }],
      },
    ]);
    const imp = await srv.uploadFile('/import', importBuf, 'daerah.xlsx');
    assert.strictEqual(imp.status, 200);
    assert.strictEqual(imp.data.imported, 1);
    assert.strictEqual(imp.data.skipped, 1);
  });
});
