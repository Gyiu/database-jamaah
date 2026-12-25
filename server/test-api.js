const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { startServer } = require('./index');

async function request(baseUrl, pathname, options = {}) {
  const res = await fetch(`${baseUrl}${pathname}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const data = await res.json();
  return { status: res.status, data };
}

async function runTests() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dbt-test-'));
  const sqlitePath = path.join(tempDir, 'test.db');

  const srv = await startServer({
    host: '127.0.0.1',
    port: 0,
    distDir: path.join(__dirname, '__nonexistent__'),
    dbOptions: { dbType: 'sqlite', sqlitePath },
  });

  const baseUrl = `http://127.0.0.1:${srv.port}`;

  try {
    // 1. Login tests
    const badLogin = await request(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'admin', password: 'wrong' }),
    });
    assert.strictEqual(badLogin.status, 401);

    const loginRes = await request(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'admin', password: 'password' }),
    });
    assert.strictEqual(loginRes.status, 200);
    assert.ok(loginRes.data.token);
    assert.strictEqual(loginRes.data.user.username, 'admin');
    assert.strictEqual(loginRes.data.user.role, 'admin');
    const authHeader = { Authorization: `Bearer ${loginRes.data.token}` };

    // 2. Master Daerah tests
    const dr1 = await request(baseUrl, '/api/daerah', {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({ nama: 'Bangsal Timur' }),
    });
    assert.strictEqual(dr1.status, 201);

    const drDup = await request(baseUrl, '/api/daerah', {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({ nama: 'bangsal timur' }),
    });
    assert.strictEqual(drDup.status, 409);

    const dr2 = await request(baseUrl, '/api/daerah', {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({ nama: 'Bangsal Barat' }),
    });
    assert.strictEqual(dr2.status, 201);

    const drEdit = await request(baseUrl, `/api/daerah/${dr2.data.id_daerah}`, {
      method: 'PUT',
      headers: authHeader,
      body: JSON.stringify({ nama: 'Mojosari' }),
    });
    assert.strictEqual(drEdit.status, 200);
    assert.strictEqual(drEdit.data.nama, 'Mojosari');

    // 3. Master Desa tests
    const ds1 = await request(baseUrl, '/api/desa', {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({ nama: 'Desa A', id_daerah: dr1.data.id_daerah }),
    });
    assert.strictEqual(ds1.status, 201);

    // Duplicate desa in same daerah -> 409
    const dsDupSameDaerah = await request(baseUrl, '/api/desa', {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({ nama: 'desa a', id_daerah: dr1.data.id_daerah }),
    });
    assert.strictEqual(dsDupSameDaerah.status, 409);

    // Same desa name in DIFFERENT daerah -> allowed (201)
    const dsSameNameDiffDaerah = await request(baseUrl, '/api/desa', {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({ nama: 'Desa A', id_daerah: dr2.data.id_daerah }),
    });
    assert.strictEqual(dsSameNameDiffDaerah.status, 201);

    // Daerah used by desa cannot be deleted -> 409
    const drDeleteBlocked = await request(baseUrl, `/api/daerah/${dr1.data.id_daerah}`, {
      method: 'DELETE',
      headers: authHeader,
    });
    assert.strictEqual(drDeleteBlocked.status, 409);

    // 4. Master Kelompok tests
    const kl1 = await request(baseUrl, '/api/kelompok', {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({ nama: 'Kelompok 1', id_desa: ds1.data.id_desa }),
    });
    assert.strictEqual(kl1.status, 201);

    // Duplicate kelompok in same desa -> 409
    const klDupSameDesa = await request(baseUrl, '/api/kelompok', {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({ nama: 'kelompok 1', id_desa: ds1.data.id_desa }),
    });
    assert.strictEqual(klDupSameDesa.status, 409);

    // Same kelompok name in DIFFERENT desa -> allowed (201)
    const klDiffDesa = await request(baseUrl, '/api/kelompok', {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({ nama: 'Kelompok 1', id_desa: dsSameNameDiffDaerah.data.id_desa }),
    });
    assert.strictEqual(klDiffDesa.status, 201);

    // Desa used by kelompok cannot be deleted -> 409
    const dsDeleteBlocked = await request(baseUrl, `/api/desa/${ds1.data.id_desa}`, {
      method: 'DELETE',
      headers: authHeader,
    });
    assert.strictEqual(dsDeleteBlocked.status, 409);

    // 5. Master Jamaah tests
    const jm1 = await request(baseUrl, '/api/jamaah', {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({
        nama: 'Ahmad Fauzi',
        tempat_tanggal_lahir: 'Mojokerto, 10 Mei 1995',
        jenis_kelamin: 'Laki-laki',
        dapuan: 'Anggota',
        id_kelompok: kl1.data.id_kelompok,
      }),
    });
    assert.strictEqual(jm1.status, 201);

    // Kelompok used by jamaah cannot be deleted -> 409
    const klDeleteBlocked = await request(baseUrl, `/api/kelompok/${kl1.data.id_kelompok}`, {
      method: 'DELETE',
      headers: authHeader,
    });
    assert.strictEqual(klDeleteBlocked.status, 409);

    // Update jamaah
    const jmEdit = await request(baseUrl, `/api/jamaah/${jm1.data.id_jamaah}`, {
      method: 'PUT',
      headers: authHeader,
      body: JSON.stringify({
        nama: 'Ahmad Fauzi',
        tempat_tanggal_lahir: 'Mojokerto, 10 Mei 1995',
        jenis_kelamin: 'Laki-laki',
        dapuan: 'Pengurus',
        id_kelompok: kl1.data.id_kelompok,
      }),
    });
    assert.strictEqual(jmEdit.status, 200);
    assert.strictEqual(jmEdit.data.dapuan, 'Pengurus');

    // Delete jamaah -> now kelompok, desa, daerah become deletable in order
    const jmDel = await request(baseUrl, `/api/jamaah/${jm1.data.id_jamaah}`, {
      method: 'DELETE',
      headers: authHeader,
    });
    assert.strictEqual(jmDel.status, 200);

    const klDel = await request(baseUrl, `/api/kelompok/${kl1.data.id_kelompok}`, {
      method: 'DELETE',
      headers: authHeader,
    });
    assert.strictEqual(klDel.status, 200);

    const dsDel = await request(baseUrl, `/api/desa/${ds1.data.id_desa}`, {
      method: 'DELETE',
      headers: authHeader,
    });
    assert.strictEqual(dsDel.status, 200);

    const drDel = await request(baseUrl, `/api/daerah/${dr1.data.id_daerah}`, {
      method: 'DELETE',
      headers: authHeader,
    });
    assert.strictEqual(drDel.status, 200);

    // 6. Users CRUD tests
    const uCreate = await request(baseUrl, '/api/users', {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({
        username: 'petugas1',
        password: 'secret',
        aktif: true,
        role: 'admin',
      }),
    });
    assert.strictEqual(uCreate.status, 201);
    assert.strictEqual(uCreate.data.role, 'admin');

    const uLogin = await request(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'petugas1', password: 'secret' }),
    });
    assert.strictEqual(uLogin.status, 200);

    // Deactivate petugas1 -> login should fail with 403
    const uDeactivate = await request(baseUrl, `/api/users/${uCreate.data.id_user}`, {
      method: 'PUT',
      headers: authHeader,
      body: JSON.stringify({
        username: 'petugas1',
        aktif: false,
      }),
    });
    assert.strictEqual(uDeactivate.status, 200);
    assert.strictEqual(uDeactivate.data.aktif, false);

    const uLoginBlocked = await request(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'petugas1', password: 'secret' }),
    });
    assert.strictEqual(uLoginBlocked.status, 403);

    const uDelete = await request(baseUrl, `/api/users/${uCreate.data.id_user}`, {
      method: 'DELETE',
      headers: authHeader,
    });
    assert.strictEqual(uDelete.status, 200);

    console.log('ALL API & BUSINESS RULE TESTS PASSED!');
  } finally {
    await srv.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
