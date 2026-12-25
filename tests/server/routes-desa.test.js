const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { createTempSqliteDb, mountRouter } = require('./helpers');
const createDesaRouter = require('../../server/routes/desa');

describe('server/routes/desa.js', () => {
  let ctx;
  let srv;
  let idDaerah1;
  let idDaerah2;

  beforeEach(async () => {
    ctx = await createTempSqliteDb();
    idDaerah1 = (await ctx.db.execute('INSERT INTO daerah (nama) VALUES (?)', ['Daerah 1'])).insertId;
    idDaerah2 = (await ctx.db.execute('INSERT INTO daerah (nama) VALUES (?)', ['Daerah 2'])).insertId;
    srv = await mountRouter(createDesaRouter(ctx.db));
  });

  afterEach(async () => {
    await srv.close();
    await ctx.cleanup();
  });

  it('POST / memvalidasi input, menolak duplikat dalam 1 daerah, tetapi mengizinkan nama sama di daerah berbeda', async () => {
    const noNama = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: '', id_daerah: idDaerah1 }),
    });
    assert.strictEqual(noNama.status, 400);

    const badDaerah = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: 'Desa A', id_daerah: 9999 }),
    });
    assert.strictEqual(badDaerah.status, 400);

    const ds1 = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: 'Desa Kembar', id_daerah: idDaerah1 }),
    });
    assert.strictEqual(ds1.status, 201);

    const dupSame = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: 'desa kembar', id_daerah: idDaerah1 }),
    });
    assert.strictEqual(dupSame.status, 409);

    const diffDaerah = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: 'Desa Kembar', id_daerah: idDaerah2 }),
    });
    assert.strictEqual(diffDaerah.status, 201);
  });

  it('GET / mendukung filter ?id_daerah= dan menampilkan jumlah_kelompok', async () => {
    const ds1 = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: 'Desa Satu', id_daerah: idDaerah1 }),
    });
    await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: 'Desa Dua', id_daerah: idDaerah2 }),
    });
    await ctx.db.execute('INSERT INTO kelompok (nama, id_desa) VALUES (?, ?)', [
      'K1',
      ds1.data.id_desa,
    ]);

    const all = await srv.request('/');
    assert.strictEqual(all.data.length, 2);

    const filtered = await srv.request(`/?id_daerah=${idDaerah1}`);
    assert.strictEqual(filtered.data.length, 1);
    assert.strictEqual(filtered.data[0].jumlah_kelompok, 1);
  });

  it('PUT /:id mendukung ganti nama dan ganti daerah serta mengecek duplikat di daerah tujuan', async () => {
    const ds1 = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: 'Desa X', id_daerah: idDaerah1 }),
    });
    await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: 'Desa Y', id_daerah: idDaerah2 }),
    });

    // Pindah ke daerah2 dengan nama 'Desa Y' yang sudah ada di daerah2 -> 409
    const dupMove = await srv.request(`/${ds1.data.id_desa}`, {
      method: 'PUT',
      body: JSON.stringify({ nama: 'Desa Y', id_daerah: idDaerah2 }),
    });
    assert.strictEqual(dupMove.status, 409);

    // Pindah ke daerah2 dengan nama baru -> 200
    const moved = await srv.request(`/${ds1.data.id_desa}`, {
      method: 'PUT',
      body: JSON.stringify({ nama: 'Desa Baru', id_daerah: idDaerah2 }),
    });
    assert.strictEqual(moved.status, 200);
    assert.strictEqual(moved.data.id_daerah, idDaerah2);
    assert.strictEqual(moved.data.nama_daerah, 'Daerah 2');
  });

  it('DELETE /:id menolak hapus jika masih dipakai kelompok (409) dan berhasil jika tidak dipakai', async () => {
    const ds1 = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: 'Desa Hapus', id_daerah: idDaerah1 }),
    });
    const kl = await ctx.db.execute('INSERT INTO kelompok (nama, id_desa) VALUES (?, ?)', [
      'Kelompok A',
      ds1.data.id_desa,
    ]);

    const blocked = await srv.request(`/${ds1.data.id_desa}`, { method: 'DELETE' });
    assert.strictEqual(blocked.status, 409);

    await ctx.db.execute('DELETE FROM kelompok WHERE id_kelompok = ?', [kl.insertId]);
    const ok = await srv.request(`/${ds1.data.id_desa}`, { method: 'DELETE' });
    assert.strictEqual(ok.status, 200);
  });

  it('GET /export, GET /template, dan POST /import mendukung autoCreateMaster', async () => {
    const { toCsvBuffer } = require('../../server/utils/spreadsheet');

    const tpl = await srv.requestBuffer('/template?format=xlsx');
    assert.strictEqual(tpl.status, 200);

    const csvBuf = toCsvBuffer(
      ['Nama Desa', 'Daerah'],
      [
        ['Desa Impor 1', 'Daerah 1'],
        ['Desa Impor 2', 'Daerah Otomatis'],
      ]
    );
    const impFail = await srv.uploadFile('/import', csvBuf, 'desa.csv', {
      autoCreateMaster: 'false',
    });
    assert.strictEqual(impFail.status, 400);

    const impOk = await srv.uploadFile('/import', csvBuf, 'desa.csv', {
      autoCreateMaster: 'true',
    });
    assert.strictEqual(impOk.status, 200);
    assert.strictEqual(impOk.data.imported, 2);
    assert.strictEqual(impOk.data.createdMaster.daerah, 1);

    const expCsv = await srv.requestBuffer('/export?format=csv');
    assert.strictEqual(expCsv.status, 200);
    assert.ok(expCsv.buffer.toString('utf8').includes('Desa Impor 2'));
  });
});
