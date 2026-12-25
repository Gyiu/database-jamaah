const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { createTempSqliteDb, mountRouter } = require('./helpers');
const createJamaahRouter = require('../../server/routes/jamaah');
const {
  validateFamilyConsistency,
  normalizeGenderInput,
  normalizeMaritalInput,
  parseIsKrtCell,
} = createJamaahRouter;

describe('server/routes/jamaah.js', () => {
  let ctx;
  let srv;
  let idDaerah;
  let idDesa;
  let idKelompok1;
  let idKelompok2;

  beforeEach(async () => {
    ctx = await createTempSqliteDb();
    idDaerah = (await ctx.db.execute('INSERT INTO daerah (nama) VALUES (?)', ['Bangsal Timur'])).insertId;
    idDesa = (
      await ctx.db.execute('INSERT INTO desa (nama, id_daerah) VALUES (?, ?)', ['Bangsal', idDaerah])
    ).insertId;
    idKelompok1 = (
      await ctx.db.execute('INSERT INTO kelompok (nama, id_desa) VALUES (?, ?)', ['Barat', idDesa])
    ).insertId;
    idKelompok2 = (
      await ctx.db.execute('INSERT INTO kelompok (nama, id_desa) VALUES (?, ?)', ['Timur', idDesa])
    ).insertId;
    srv = await mountRouter(createJamaahRouter(ctx.db));
  });

  afterEach(async () => {
    await srv.close();
    await ctx.cleanup();
  });

  it('POST / validasi nama, jenis_kelamin, status_menikah, dan id_kelompok', async () => {
    const noNama = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: '', jenis_kelamin: 'Laki-laki', id_kelompok: idKelompok1 }),
    });
    assert.strictEqual(noNama.status, 400);

    const badGender = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: 'Andi', jenis_kelamin: 'Lainnya', id_kelompok: idKelompok1 }),
    });
    assert.strictEqual(badGender.status, 400);

    const badMarital = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({
        nama: 'Andi',
        jenis_kelamin: 'Laki-laki',
        status_menikah: 'Tunangan',
        id_kelompok: idKelompok1,
      }),
    });
    assert.strictEqual(badMarital.status, 400);

    const badKelompok = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ nama: 'Andi', jenis_kelamin: 'Laki-laki', id_kelompok: 9999 }),
    });
    assert.strictEqual(badKelompok.status, 400);

    const created = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({
        nama: 'Andi Pratama',
        tempat_tanggal_lahir: 'Mojokerto, 12 April 1998',
        jenis_kelamin: 'Laki-laki',
        status_menikah: 'Duda',
        dapuan: 'Ketua',
        id_kelompok: idKelompok1,
        is_kepala_rumah_tangga: true,
      }),
    });
    assert.strictEqual(created.status, 201);
    assert.strictEqual(typeof created.data.id_jamaah, 'string');
    assert.match(created.data.id_jamaah, /^010101\d{10}$/);
    assert.strictEqual(created.data.status_menikah, 'Duda');
    assert.strictEqual(created.data.is_kepala_rumah_tangga, true);
    assert.strictEqual(created.data.nama_kelompok, 'Barat');
  });

  it('POST / dan GET /:id mendukung pembuatan Kepala Rumah Tangga beserta anggota_keluarga serta validasi non-KRT', async () => {
    // Bukan KRT tanpa id_kepala_rumah_tangga -> 400
    const missingKrt = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({
        nama: 'Siti',
        jenis_kelamin: 'Perempuan',
        status_menikah: 'Menikah',
        id_kelompok: idKelompok1,
        is_kepala_rumah_tangga: false,
        status_keluarga: 'Istri',
      }),
    });
    assert.strictEqual(missingKrt.status, 400);

    // KRT dibuat sekaligus dengan 2 anggota keluarga (istri & anak)
    const krtRes = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({
        nama: 'Bapak Budi',
        jenis_kelamin: 'Laki-laki',
        status_menikah: 'Menikah',
        id_kelompok: idKelompok1,
        is_kepala_rumah_tangga: true,
        anggota_keluarga: [
          {
            nama: 'Ibu Ani',
            jenis_kelamin: 'Perempuan',
            status_menikah: 'Menikah',
            status_keluarga: 'Istri',
          },
          {
            nama: 'Dina',
            jenis_kelamin: 'Perempuan',
            status_menikah: 'Belum',
            status_keluarga: 'Anak',
            id_kelompok: idKelompok2,
          },
        ],
      }),
    });
    assert.strictEqual(krtRes.status, 201);
    assert.strictEqual(krtRes.data.jumlah_anggota, 2);
    assert.strictEqual(krtRes.data.anggota_keluarga.length, 2);
    const ibuAni = krtRes.data.anggota_keluarga.find((m) => m.nama === 'Ibu Ani');
    const dina = krtRes.data.anggota_keluarga.find((m) => m.nama === 'Dina');
    assert.strictEqual(ibuAni.status_keluarga, 'Istri');
    assert.strictEqual(ibuAni.id_kelompok, idKelompok1);
    assert.strictEqual(dina.status_keluarga, 'Anak');
    assert.strictEqual(dina.id_kelompok, idKelompok2);

    // Tambah anggota langsung via POST bukan KRT menunjuk KRT
    const ibuRes = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({
        nama: 'Nenek Sumi',
        jenis_kelamin: 'Perempuan',
        status_menikah: 'Janda',
        id_kelompok: idKelompok1,
        is_kepala_rumah_tangga: false,
        id_kepala_rumah_tangga: krtRes.data.id_jamaah,
        status_keluarga: 'Ibu',
      }),
    });
    assert.strictEqual(ibuRes.status, 201);
    assert.strictEqual(ibuRes.data.status_menikah, 'Janda');
    assert.strictEqual(ibuRes.data.nama_kepala_rumah_tangga, 'Bapak Budi');

    // Anggota tidak boleh dijadikan rujukan KRT untuk anggota lain
    const invalidRef = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({
        nama: 'Cucu',
        jenis_kelamin: 'Laki-laki',
        status_menikah: 'Belum',
        id_kelompok: idKelompok1,
        is_kepala_rumah_tangga: false,
        id_kepala_rumah_tangga: ibuRes.data.id_jamaah,
        status_keluarga: 'Anak',
      }),
    });
    assert.strictEqual(invalidRef.status, 400);

    // KRT yang masih punya anggota tidak boleh dihapus (409) atau diubah jadi non-KRT (409)
    const delKrtBlocked = await srv.request(`/${krtRes.data.id_jamaah}`, { method: 'DELETE' });
    assert.strictEqual(delKrtBlocked.status, 409);

    const demoteBlocked = await srv.request(`/${krtRes.data.id_jamaah}`, {
      method: 'PUT',
      body: JSON.stringify({
        nama: 'Bapak Budi',
        jenis_kelamin: 'Laki-laki',
        status_menikah: 'Menikah',
        id_kelompok: idKelompok1,
        is_kepala_rumah_tangga: false,
        id_kepala_rumah_tangga: krtRes.data.id_jamaah,
        status_keluarga: 'Ayah',
      }),
    });
    assert.strictEqual(demoteBlocked.status, 409);

    const detail = await srv.request(`/${krtRes.data.id_jamaah}`);
    assert.strictEqual(detail.status, 200);
    assert.strictEqual(detail.data.anggota_keluarga.length, 3);
  });

  it('GET / mendukung pencarian dan filter id_kelompok, id_desa, id_daerah, jenis_kelamin, status_menikah, dan is_kepala_rumah_tangga', async () => {
    const krt = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({
        nama: 'Ahmad',
        tempat_tanggal_lahir: 'Surabaya, 1 Jan 1990',
        jenis_kelamin: 'Laki-laki',
        status_menikah: 'Menikah',
        dapuan: 'Pengurus',
        id_kelompok: idKelompok1,
        is_kepala_rumah_tangga: true,
      }),
    });
    await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({
        nama: 'Siti Aminah',
        tempat_tanggal_lahir: 'Sidoarjo, 5 Mei 1994',
        jenis_kelamin: 'Perempuan',
        status_menikah: 'Janda',
        dapuan: 'Anggota',
        id_kelompok: idKelompok2,
        is_kepala_rumah_tangga: false,
        id_kepala_rumah_tangga: krt.data.id_jamaah,
        status_keluarga: 'Ibu',
      }),
    });

    const bySearch = await srv.request('/?search=pengurus');
    assert.strictEqual(bySearch.data.length, 1);
    assert.strictEqual(bySearch.data[0].nama, 'Ahmad');

    const byMarital = await srv.request('/?status_menikah=Janda');
    assert.strictEqual(byMarital.data.length, 1);
    assert.strictEqual(byMarital.data[0].nama, 'Siti Aminah');

    const byKrt = await srv.request('/?is_kepala_rumah_tangga=1');
    assert.strictEqual(byKrt.data.length, 1);
    assert.strictEqual(byKrt.data[0].nama, 'Ahmad');

    const byDesa = await srv.request(`/?id_desa=${idDesa}`);
    assert.strictEqual(byDesa.data.length, 2);

    const byDaerah = await srv.request(`/?id_daerah=${idDaerah}`);
    assert.strictEqual(byDaerah.data.length, 2);
  });

  it('PUT /:id memperbarui jamaah & anggota baru dan DELETE /:id menghapus data', async () => {
    const created = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({
        nama: 'Hendra',
        jenis_kelamin: 'Laki-laki',
        status_menikah: 'Menikah',
        id_kelompok: idKelompok1,
        is_kepala_rumah_tangga: true,
      }),
    });

    const updated = await srv.request(`/${created.data.id_jamaah}`, {
      method: 'PUT',
      body: JSON.stringify({
        nama: 'Hendra Wijaya',
        tempat_tanggal_lahir: 'Kediri, 3 Maret 1985',
        jenis_kelamin: 'Laki-laki',
        status_menikah: 'Menikah',
        dapuan: 'Bendahara',
        id_kelompok: idKelompok2,
        is_kepala_rumah_tangga: true,
        anggota_keluarga: [
          {
            nama: 'Lina',
            jenis_kelamin: 'Perempuan',
            status_menikah: 'Menikah',
            status_keluarga: 'Istri',
          },
        ],
      }),
    });
    assert.strictEqual(updated.status, 200);
    assert.strictEqual(updated.data.nama, 'Hendra Wijaya');
    assert.strictEqual(updated.data.anggota_keluarga.length, 1);

    // Hapus anggota dulu, baru hapus KRT
    const delAnggota = await srv.request(`/${updated.data.anggota_keluarga[0].id_jamaah}`, {
      method: 'DELETE',
    });
    assert.strictEqual(delAnggota.status, 200);

    const delKrt = await srv.request(`/${created.data.id_jamaah}`, { method: 'DELETE' });
    assert.strictEqual(delKrt.status, 200);
  });

  it('validateFamilyConsistency menolak ketidaksesuaian gender/status menikah pada peran tertentu', () => {
    assert.ok(validateFamilyConsistency('Istri', 'Laki-laki', 'Menikah'));
    assert.ok(validateFamilyConsistency('Istri', 'Perempuan', 'Belum'));
    assert.ok(validateFamilyConsistency('Ayah', 'Perempuan', 'Menikah'));
    assert.ok(validateFamilyConsistency('Kakek', 'Perempuan', 'Duda'));
    assert.strictEqual(validateFamilyConsistency('Istri', 'Perempuan', 'Menikah'), null);
    assert.strictEqual(validateFamilyConsistency('Anak', 'Laki-laki', 'Belum'), null);
  });

  it('PUT /:id mendukung removed_anggota_ids dan menolak menghapus anggota di luar keluarga', async () => {
    const krt = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({
        nama: 'Pak Rudi',
        jenis_kelamin: 'Laki-laki',
        status_menikah: 'Menikah',
        id_kelompok: idKelompok1,
        is_kepala_rumah_tangga: true,
        anggota_keluarga: [
          {
            nama: 'Bu Santi',
            jenis_kelamin: 'Perempuan',
            status_menikah: 'Menikah',
            status_keluarga: 'Istri',
          },
          {
            nama: 'Andi Kecil',
            jenis_kelamin: 'Laki-laki',
            status_menikah: 'Belum',
            status_keluarga: 'Anak',
          },
        ],
      }),
    });
    const otherKrt = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({
        nama: 'Pak Lain',
        jenis_kelamin: 'Laki-laki',
        status_menikah: 'Belum',
        id_kelompok: idKelompok1,
        is_kepala_rumah_tangga: true,
      }),
    });

    const badRemove = await srv.request(`/${krt.data.id_jamaah}`, {
      method: 'PUT',
      body: JSON.stringify({
        nama: 'Pak Rudi',
        jenis_kelamin: 'Laki-laki',
        status_menikah: 'Menikah',
        id_kelompok: idKelompok1,
        is_kepala_rumah_tangga: true,
        removed_anggota_ids: [otherKrt.data.id_jamaah],
      }),
    });
    assert.strictEqual(badRemove.status, 400);

    const idSanti = krt.data.anggota_keluarga.find((m) => m.nama === 'Bu Santi').id_jamaah;
    const removedOk = await srv.request(`/${krt.data.id_jamaah}`, {
      method: 'PUT',
      body: JSON.stringify({
        nama: 'Pak Rudi',
        jenis_kelamin: 'Laki-laki',
        status_menikah: 'Duda',
        id_kelompok: idKelompok1,
        is_kepala_rumah_tangga: true,
        anggota_keluarga: krt.data.anggota_keluarga,
        removed_anggota_ids: [idSanti],
      }),
    });
    assert.strictEqual(removedOk.status, 200);
    assert.strictEqual(removedOk.data.anggota_keluarga.length, 1);
    assert.strictEqual(removedOk.data.anggota_keluarga[0].nama, 'Andi Kecil');
  });

  it('POST /:id/transfer-krt mengalihkan KRT (demote & delete) dan GET / mengelompokkan baris per keluarga', async () => {
    const krt1 = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({
        nama: 'KRT Pertama',
        jenis_kelamin: 'Laki-laki',
        status_menikah: 'Menikah',
        id_kelompok: idKelompok1,
        is_kepala_rumah_tangga: true,
        anggota_keluarga: [
          {
            nama: 'Ibu Pertama',
            jenis_kelamin: 'Perempuan',
            status_menikah: 'Menikah',
            status_keluarga: 'Istri',
          },
          {
            nama: 'Anak Pertama',
            jenis_kelamin: 'Laki-laki',
            status_menikah: 'Belum',
            status_keluarga: 'Anak',
          },
        ],
      }),
    });

    const krt2 = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({
        nama: 'KRT Kedua',
        jenis_kelamin: 'Laki-laki',
        status_menikah: 'Belum',
        id_kelompok: idKelompok1,
        is_kepala_rumah_tangga: true,
      }),
    });

    // Tambah anggota baru ke KRT Pertama belakangan -> GET / tetap harus mengelompokkan di bawah KRT Pertama
    await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({
        nama: 'Anak Kedua',
        jenis_kelamin: 'Perempuan',
        status_menikah: 'Belum',
        id_kelompok: idKelompok1,
        is_kepala_rumah_tangga: false,
        id_kepala_rumah_tangga: krt1.data.id_jamaah,
        status_keluarga: 'Anak',
      }),
    });

    const groupedList = await srv.request('/');
    const idxKrt1 = groupedList.data.findIndex((r) => r.nama === 'KRT Pertama');
    assert.ok(idxKrt1 >= 0);
    const householdMembers = groupedList.data
      .slice(idxKrt1 + 1, idxKrt1 + 4)
      .map((m) => m.nama)
      .sort();
    assert.deepStrictEqual(householdMembers, ['Anak Kedua', 'Anak Pertama', 'Ibu Pertama']);
    const idxKrt2 = groupedList.data.findIndex((r) => r.nama === 'KRT Kedua');
    assert.ok(idxKrt2 === 0 || idxKrt2 === 4);

    // Alihkan KRT Pertama ke Ibu Pertama dengan mode demote (KRT Pertama menjadi Suami)
    const idIbu = krt1.data.anggota_keluarga.find((m) => m.nama === 'Ibu Pertama').id_jamaah;
    const transferred = await srv.request(`/${krt1.data.id_jamaah}/transfer-krt`, {
      method: 'POST',
      body: JSON.stringify({
        id_pengganti: idIbu,
        mode: 'demote',
        status_keluarga_lama: 'Suami',
      }),
    });
    assert.strictEqual(transferred.status, 200);
    assert.strictEqual(transferred.data.id_jamaah, idIbu);
    assert.strictEqual(transferred.data.is_kepala_rumah_tangga, true);
    assert.strictEqual(transferred.data.anggota_keluarga.length, 3);
    const oldAsMember = transferred.data.anggota_keluarga.find(
      (m) => m.id_jamaah === krt1.data.id_jamaah
    );
    assert.strictEqual(oldAsMember.status_keluarga, 'Suami');

    // Alihkan dari Ibu Pertama ke Anak Pertama dengan mode delete
    const idAnak1 = krt1.data.anggota_keluarga.find((m) => m.nama === 'Anak Pertama').id_jamaah;
    const transferredDel = await srv.request(`/${idIbu}/transfer-krt`, {
      method: 'POST',
      body: JSON.stringify({
        id_pengganti: idAnak1,
        mode: 'delete',
      }),
    });
    assert.strictEqual(transferredDel.status, 200);
    assert.strictEqual(transferredDel.data.id_jamaah, idAnak1);
    assert.strictEqual(transferredDel.data.anggota_keluarga.length, 2);

    const checkDeleted = await srv.request(`/${idIbu}`);
    assert.strictEqual(checkDeleted.status, 404);
    assert.ok(krt2.data.id_jamaah);
  });

  it('helper normalisasi import jamaah (gender, status menikah, dan status KRT) bekerja benar', () => {
    assert.strictEqual(normalizeGenderInput('L'), 'Laki-laki');
    assert.strictEqual(normalizeGenderInput('Perempuan'), 'Perempuan');
    assert.strictEqual(normalizeGenderInput('X'), null);

    assert.strictEqual(normalizeMaritalInput(''), 'Belum');
    assert.strictEqual(normalizeMaritalInput('kawin'), 'Menikah');
    assert.strictEqual(normalizeMaritalInput('Duda'), 'Duda');
    assert.strictEqual(normalizeMaritalInput('Janda'), 'Janda');
    assert.strictEqual(normalizeMaritalInput('lain'), null);

    assert.strictEqual(parseIsKrtCell('Ya', false), true);
    assert.strictEqual(parseIsKrtCell('Tidak', true), false);
    assert.strictEqual(parseIsKrtCell('', true), false);
    assert.strictEqual(parseIsKrtCell('mungkin', false), null);
  });

  it('GET /export, GET /template, dan POST /import mendukung Excel (.xlsx) & CSV dengan relasi KRT + rollback saat gagal', async () => {
    const {
      buildXlsxBuffer,
      toCsvBuffer,
      parseSpreadsheetBuffer,
    } = require('../../server/utils/spreadsheet');

    const tpl = await srv.requestBuffer('/template?format=xlsx');
    assert.strictEqual(tpl.status, 200);
    assert.ok(tpl.disposition.includes('template-data-jamaah.xlsx'));

    // Import Excel berisi 1 KRT + 1 Istri + wilayah baru otomatis
    const importXlsx = await buildXlsxBuffer([
      {
        name: 'Data Jamaah',
        columns: [
          { header: 'Nama', key: 'nama', width: 20 },
          { header: 'Tempat, Tanggal Lahir', key: 'ttl', width: 20 },
          { header: 'Jenis Kelamin', key: 'jk', width: 15 },
          { header: 'Status Menikah', key: 'sm', width: 15 },
          { header: 'Dapuan', key: 'dapuan', width: 15 },
          { header: 'Daerah', key: 'daerah', width: 20 },
          { header: 'Desa', key: 'desa', width: 20 },
          { header: 'Kelompok', key: 'kelompok', width: 20 },
          { header: 'Kepala Rumah Tangga', key: 'krt', width: 15 },
          { header: 'Nama Kepala Rumah Tangga', key: 'nama_krt', width: 20 },
          { header: 'Status Keluarga', key: 'status_kel', width: 15 },
        ],
        rows: [
          {
            nama: 'Pak Yusuf',
            ttl: 'Mojokerto, 1 Jan 1980',
            jk: 'Laki-laki',
            sm: 'Menikah',
            dapuan: 'Ketua',
            daerah: 'Daerah Impor',
            desa: 'Desa Impor',
            kelompok: 'Kelompok Impor',
            krt: 'Ya',
            nama_krt: '',
            status_kel: '',
          },
          {
            nama: 'Bu Aminah',
            ttl: 'Mojokerto, 5 Feb 1984',
            jk: 'Perempuan',
            sm: 'Menikah',
            dapuan: 'Anggota',
            daerah: 'Daerah Impor',
            desa: 'Desa Impor',
            kelompok: 'Kelompok Impor',
            krt: 'Tidak',
            nama_krt: 'Pak Yusuf',
            status_kel: 'Istri',
          },
        ],
      },
    ]);

    const impOk = await srv.uploadFile('/import', importXlsx, 'jamaah.xlsx', {
      autoCreateMaster: 'true',
    });
    assert.strictEqual(impOk.status, 200);
    assert.strictEqual(impOk.data.imported, 2);
    assert.strictEqual(impOk.data.krtCount, 1);
    assert.strictEqual(impOk.data.anggotaCount, 1);
    assert.strictEqual(impOk.data.createdMaster.kelompok, 1);

    // Export Excel & verifikasi isi
    const expXlsx = await srv.requestBuffer('/export?format=xlsx');
    assert.strictEqual(expXlsx.status, 200);
    const parsedExp = await parseSpreadsheetBuffer(expXlsx.buffer, 'data-jamaah.xlsx');
    assert.strictEqual(parsedExp.rows.length, 2);
    assert.strictEqual(parsedExp.rows[0].data.nama, 'Pak Yusuf');
    assert.strictEqual(parsedExp.rows[1].data['nama kepala rumah tangga'], 'Pak Yusuf');

    // Import CSV dengan KRT tidak ditemukan -> harus gagal 400 dan rollback seluruh baris (tidak ada KRT orphan masuk)
    const badCsv = toCsvBuffer(
      [
        'Nama',
        'Jenis Kelamin',
        'Status Menikah',
        'Daerah',
        'Desa',
        'Kelompok',
        'Kepala Rumah Tangga',
        'Nama Kepala Rumah Tangga',
        'Status Keluarga',
      ],
      [
        ['KRT Sementara', 'Laki-laki', 'Menikah', 'Bangsal Timur', 'Bangsal', 'Barat', 'Ya', '', ''],
        [
          'Anak Orphan',
          'Laki-laki',
          'Belum',
          'Bangsal Timur',
          'Bangsal',
          'Barat',
          'Tidak',
          'KRT Gaib',
          'Anak',
        ],
      ]
    );

    const impFail = await srv.uploadFile('/import', badCsv, 'bad.csv');
    assert.strictEqual(impFail.status, 400);
    assert.ok(impFail.data.error.includes('KRT Gaib'));

    const afterFail = await srv.request('/');
    assert.strictEqual(afterFail.data.length, 2);
  });
});
