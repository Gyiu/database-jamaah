const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { createTempSqliteDb, mountRouter } = require('./helpers');
const createDashboardRouter = require('../../server/routes/dashboard');
const { summarizeJamaahRows } = createDashboardRouter;

describe('server/routes/dashboard.js', () => {
  let ctx;
  let srv;
  let idBangsalTimur;
  let idMojosari;
  let idDesaBT;
  let idKelompokBT;
  let idKelompokMojosari;

  beforeEach(async () => {
    ctx = await createTempSqliteDb();
    idBangsalTimur = (
      await ctx.db.execute('INSERT INTO daerah (nama) VALUES (?)', ['Bangsal Timur'])
    ).insertId;
    idMojosari = (await ctx.db.execute('INSERT INTO daerah (nama) VALUES (?)', ['Mojosari']))
      .insertId;

    idDesaBT = (
      await ctx.db.execute('INSERT INTO desa (nama, id_daerah) VALUES (?, ?)', [
        'Bangsal',
        idBangsalTimur,
      ])
    ).insertId;
    const idDesaMj = (
      await ctx.db.execute('INSERT INTO desa (nama, id_daerah) VALUES (?, ?)', [
        'Seduri',
        idMojosari,
      ])
    ).insertId;

    idKelompokBT = (
      await ctx.db.execute('INSERT INTO kelompok (nama, id_desa) VALUES (?, ?)', [
        'Barat',
        idDesaBT,
      ])
    ).insertId;
    idKelompokMojosari = (
      await ctx.db.execute('INSERT INTO kelompok (nama, id_desa) VALUES (?, ?)', [
        'Timur',
        idDesaMj,
      ])
    ).insertId;

    // Seed jamaah di Bangsal Timur:
    // 1. KRT Laki-laki, Menikah, >=18 (1985)
    // 2. Anggota Perempuan, Menikah, >=18 (1988)
    // 3. Anggota Laki-laki, Belum, Remaja 14 th (2012)
    // 4. Anggota Perempuan, Belum, Caberawit 6 th (2020)
    // 5. KRT Perempuan, Janda, >=18 (1975)
    // 6. Anggota Laki-laki, Belum, >=18 (2006)
    const krt1 = '0101012612140001';
    await ctx.db.execute(
      `INSERT INTO jamaah (id_jamaah, nama, tempat_tanggal_lahir, jenis_kelamin, status_menikah, is_kepala_rumah_tangga, id_kelompok)
       VALUES (?, ?, ?, ?, ?, 1, ?)`,
      [krt1, 'Pak Ahmad', 'Mojokerto, 10 Mei 1985', 'Laki-laki', 'Menikah', idKelompokBT]
    );

    await ctx.db.execute(
      `INSERT INTO jamaah (id_jamaah, nama, tempat_tanggal_lahir, jenis_kelamin, status_menikah, is_kepala_rumah_tangga, id_kepala_rumah_tangga, status_keluarga, id_kelompok)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)`,
      ['0101012612140002', 'Bu Siti', 'Mojokerto, 12 Juni 1988', 'Perempuan', 'Menikah', krt1, 'Istri', idKelompokBT]
    );
    await ctx.db.execute(
      `INSERT INTO jamaah (id_jamaah, nama, tempat_tanggal_lahir, jenis_kelamin, status_menikah, is_kepala_rumah_tangga, id_kepala_rumah_tangga, status_keluarga, id_kelompok)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)`,
      ['0101012612140003', 'Rizki', 'Mojokerto, 01 Januari 2012', 'Laki-laki', 'Belum', krt1, 'Anak', idKelompokBT]
    );
    await ctx.db.execute(
      `INSERT INTO jamaah (id_jamaah, nama, tempat_tanggal_lahir, jenis_kelamin, status_menikah, is_kepala_rumah_tangga, id_kepala_rumah_tangga, status_keluarga, id_kelompok)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)`,
      ['0101012612140004', 'Nadia', 'Mojokerto, 01 Januari 2020', 'Perempuan', 'Belum', krt1, 'Anak', idKelompokBT]
    );
    await ctx.db.execute(
      `INSERT INTO jamaah (id_jamaah, nama, tempat_tanggal_lahir, jenis_kelamin, status_menikah, is_kepala_rumah_tangga, id_kelompok)
       VALUES (?, ?, ?, ?, ?, 1, ?)`,
      ['0101012612140005', 'Bu Halimah', 'Mojokerto, 03 Maret 1975', 'Perempuan', 'Janda', idKelompokBT]
    );
    await ctx.db.execute(
      `INSERT INTO jamaah (id_jamaah, nama, tempat_tanggal_lahir, jenis_kelamin, status_menikah, is_kepala_rumah_tangga, id_kepala_rumah_tangga, status_keluarga, id_kelompok)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)`,
      ['0101012612140006', 'Fajar', 'Mojokerto, 01 Januari 2006', 'Laki-laki', 'Belum', krt1, 'Anak', idKelompokBT]
    );

    // Seed 1 jamaah di Mojosari (tidak boleh masuk hitungan default Bangsal Timur!)
    await ctx.db.execute(
      `INSERT INTO jamaah (id_jamaah, nama, tempat_tanggal_lahir, jenis_kelamin, status_menikah, is_kepala_rumah_tangga, id_kelompok)
       VALUES (?, ?, ?, ?, ?, 1, ?)`,
      ['0202022612140001', 'Pak Mojosari', 'Mojokerto, 01 Januari 1990', 'Laki-laki', 'Duda', idKelompokMojosari]
    );

    srv = await mountRouter(createDashboardRouter(ctx.db));
  });

  afterEach(async () => {
    await srv.close();
    await ctx.cleanup();
  });

  it('summarizeJamaahRows menghitung ringkasan gender, pernikahan, KK, dan usia secara akurat', () => {
    const ref = new Date(2026, 11, 14);
    const res = summarizeJamaahRows(
      [
        {
          jenis_kelamin: 'Laki-laki',
          status_menikah: 'Menikah',
          is_kepala_rumah_tangga: 1,
          tempat_tanggal_lahir: '1990-01-01',
        },
        {
          jenis_kelamin: 'Perempuan',
          status_menikah: 'Belum',
          is_kepala_rumah_tangga: 0,
          tempat_tanggal_lahir: '2020-01-01',
        },
        {
          jenis_kelamin: 'Perempuan',
          status_menikah: 'Belum',
          is_kepala_rumah_tangga: 0,
          tempat_tanggal_lahir: '2012-01-01',
        },
        {
          jenis_kelamin: 'Laki-laki',
          status_menikah: 'Belum',
          is_kepala_rumah_tangga: 0,
          tempat_tanggal_lahir: '2005-01-01',
        },
        {
          jenis_kelamin: 'Laki-laki',
          status_menikah: 'Duda',
          is_kepala_rumah_tangga: 1,
          tempat_tanggal_lahir: '',
        },
      ],
      ref
    );

    assert.strictEqual(res.total_jamaah, 5);
    assert.strictEqual(res.laki_laki, 3);
    assert.strictEqual(res.perempuan, 2);
    assert.strictEqual(res.sudah_menikah, 1);
    assert.strictEqual(res.belum_menikah, 3);
    assert.strictEqual(res.duda, 1);
    assert.strictEqual(res.jumlah_kk, 2);
    assert.strictEqual(res.usia.caberawit, 1);
    assert.strictEqual(res.usia.remaja, 1);
    assert.strictEqual(res.usia.usia_nikah, 1);
    assert.strictEqual(res.usia.usia_nikah_belum_menikah, 1);
    assert.strictEqual(res.usia.gte_4, 4);
    assert.strictEqual(res.usia.gte_12, 3);
    assert.strictEqual(res.usia.gte_18, 2);
    assert.strictEqual(res.usia.tidak_diketahui, 1);
  });

  it('GET / memfilter Bangsal Timur secara default dan mendukung filter semua daerah / desa / kelompok', async () => {
    const def = await srv.request('/');
    assert.strictEqual(def.status, 200);
    assert.strictEqual(def.data.bangsalTimurFound, true);
    assert.strictEqual(def.data.appliedFilter.id_daerah, idBangsalTimur);
    assert.strictEqual(def.data.appliedFilter.nama_daerah, 'Bangsal Timur');

    assert.strictEqual(def.data.summary.total_jamaah, 6);
    assert.strictEqual(def.data.summary.laki_laki, 3);
    assert.strictEqual(def.data.summary.perempuan, 3);
    assert.strictEqual(def.data.summary.sudah_menikah, 2);
    assert.strictEqual(def.data.summary.belum_menikah, 3);
    assert.strictEqual(def.data.summary.janda, 1);
    assert.strictEqual(def.data.summary.jumlah_kk, 2);
    assert.strictEqual(def.data.summary.usia.caberawit, 1);
    assert.strictEqual(def.data.summary.usia.remaja, 1);
    assert.strictEqual(def.data.summary.usia.usia_nikah, 1);
    assert.strictEqual(def.data.summary.usia.usia_nikah_belum_menikah, 1);
    assert.strictEqual(def.data.summary.usia.gte_18, 4);

    // Filter semua daerah
    const all = await srv.request('/?id_daerah=all');
    assert.strictEqual(all.status, 200);
    assert.strictEqual(all.data.appliedFilter.id_daerah, null);
    assert.strictEqual(all.data.summary.total_jamaah, 7);
    assert.strictEqual(all.data.summary.duda, 1);
    assert.strictEqual(all.data.summary.jumlah_kk, 3);

    // Filter ke Mojosari saja (Duda >= 18 tidak masuk Usia Nikah)
    const mj = await srv.request(`/?id_daerah=${idMojosari}`);
    assert.strictEqual(mj.status, 200);
    assert.strictEqual(mj.data.summary.total_jamaah, 1);
    assert.strictEqual(mj.data.summary.duda, 1);
    assert.strictEqual(mj.data.summary.usia.usia_nikah, 0);
    assert.strictEqual(mj.data.summary.usia.gte_18, 1);
  });
});
