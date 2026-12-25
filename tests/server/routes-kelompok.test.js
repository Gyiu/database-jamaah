const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { createTempSqliteDb, mountRouter } = require('./helpers');
const createKelompokRouter = require('../../server/routes/kelompok');

describe('server/routes/kelompok.js', () => {
  let ctx;
  let srv;
  let idDaerah1;
  let idDesa1;
  let idDesa2;

  beforeEach(async () => {
    ctx = await createTempSqliteDb();
    idDaerah1 = (await ctx.db.execute('INSERT INTO daerah (nama) VALUES (?)', ['Daerah 1'])).insertId;
    idDesa1 = (
      await ctx.db.execute('INSERT INTO desa (nama, id_daerah) VALUES (?, ?)', ['Desa 1', idDaerah1])
    ).insertId;
    idDesa2 = (
      await ctx.db.execute('INSERT INTO desa (nama, id_daerah) VALUES (?, ?)', ['Desa 2', idDaerah1])
    ).insertId;
    srv = await mountRouter(createKelompokRouter(ctx.db));
  });

  afterEach(async () => {
    await srv.close();
    await ctx.cleanup();
  });

  it('POST / memvalidasi nama & desa, menolak duplikat dalam 1 desa, mengizinkan nama sama di desa lain', async () => {
    const noNama = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: '', id_desa: idDesa1 }),
    });
    assert.strictEqual(noNama.status, 400);

    const badDesa = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: 'K1', id_desa: 9999 }),
    });
    assert.strictEqual(badDesa.status, 400);

    const k1 = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: 'Kelompok Utara', id_desa: idDesa1 }),
    });
    assert.strictEqual(k1.status, 201);

    const dup = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: 'kelompok utara', id_desa: idDesa1 }),
    });
    assert.strictEqual(dup.status, 409);

    const diffDesa = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: 'Kelompok Utara', id_desa: idDesa2 }),
    });
    assert.strictEqual(diffDesa.status, 201);
  });

  it('GET / mendukung filter ?id_desa= dan ?id_daerah=', async () => {
    await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: 'K1', id_desa: idDesa1 }),
    });
    await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: 'K2', id_desa: idDesa2 }),
    });

    const byDesa = await srv.request(`/?id_desa=${idDesa1}`);
    assert.strictEqual(byDesa.data.length, 1);
    assert.strictEqual(byDesa.data[0].nama, 'K1');

    const byDaerah = await srv.request(`/?id_daerah=${idDaerah1}`);
    assert.strictEqual(byDaerah.data.length, 2);
  });

  it('PUT /:id mendukung ganti nama dan ganti desa dengan validasi duplikat', async () => {
    const k1 = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: 'K1', id_desa: idDesa1 }),
    });
    await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: 'K2', id_desa: idDesa2 }),
    });

    const dupMove = await srv.request(`/${k1.data.id_kelompok}`, {
      method: 'PUT',
      body: JSON.stringify({ nama: 'K2', id_desa: idDesa2 }),
    });
    assert.strictEqual(dupMove.status, 409);

    const moved = await srv.request(`/${k1.data.id_kelompok}`, {
      method: 'PUT',
      body: JSON.stringify({ nama: 'K1 Pindah', id_desa: idDesa2 }),
    });
    assert.strictEqual(moved.status, 200);
    assert.strictEqual(moved.data.id_desa, idDesa2);
    assert.strictEqual(moved.data.nama_desa, 'Desa 2');
  });

  it('DELETE /:id menolak hapus jika digunakan jamaah (409) dan berhasil jika tidak digunakan', async () => {
    const k1 = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: 'K Hapus', id_desa: idDesa1 }),
    });
    const jmId = '0101012612140001';
    await ctx.db.execute(
      `INSERT INTO jamaah (id_jamaah, nama, tempat_tanggal_lahir, jenis_kelamin, dapuan, id_kelompok)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [jmId, 'Budi', 'Surabaya, 1 Jan 2000', 'Laki-laki', 'Anggota', k1.data.id_kelompok]
    );

    const blocked = await srv.request(`/${k1.data.id_kelompok}`, { method: 'DELETE' });
    assert.strictEqual(blocked.status, 409);

    await ctx.db.execute('DELETE FROM jamaah WHERE id_jamaah = ?', [jmId]);
    const ok = await srv.request(`/${k1.data.id_kelompok}`, { method: 'DELETE' });
    assert.strictEqual(ok.status, 200);
  });

  it('GET /export, GET /template, dan POST /import mendukung Excel & autoCreateMaster', async () => {
    const { buildXlsxBuffer } = require('../../server/utils/spreadsheet');

    const tpl = await srv.requestBuffer('/template?format=csv');
    assert.strictEqual(tpl.status, 200);

    const xlsxBuf = await buildXlsxBuffer([
      {
        name: 'Kelompok',
        columns: [
          { header: 'Nama Kelompok', key: 'nama', width: 25 },
          { header: 'Desa', key: 'desa', width: 20 },
          { header: 'Daerah', key: 'daerah', width: 20 },
        ],
        rows: [{ nama: 'Kelompok Baru', desa: 'Desa Otomatis', daerah: 'Daerah Otomatis' }],
      },
    ]);

    const imp = await srv.uploadFile('/import', xlsxBuf, 'kelompok.xlsx', {
      autoCreateMaster: 'true',
    });
    assert.strictEqual(imp.status, 200);
    assert.strictEqual(imp.data.imported, 1);
    assert.strictEqual(imp.data.createdMaster.daerah, 1);
    assert.strictEqual(imp.data.createdMaster.desa, 1);

    const exp = await srv.requestBuffer('/export?format=xlsx');
    assert.strictEqual(exp.status, 200);
    assert.ok(exp.disposition.includes('master-kelompok.xlsx'));
  });
});
