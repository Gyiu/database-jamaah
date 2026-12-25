const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { createTempSqliteDb, mountRouter } = require('./helpers');
const { verifyPassword } = require('../../server/auth');
const createUsersRouter = require('../../server/routes/users');

describe('server/routes/users.js', () => {
  let ctx;
  let srv;

  beforeEach(async () => {
    ctx = await createTempSqliteDb();
    srv = await mountRouter(createUsersRouter(ctx.db), {
      attachUser: { id_user: 1, username: 'admin', aktif: true, role: 'admin' },
    });
  });

  afterEach(async () => {
    await srv.close();
    await ctx.cleanup();
  });

  it('GET / mengembalikan daftar user tanpa field password', async () => {
    const res = await srv.request('/');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.length, 1);
    assert.strictEqual(res.data[0].username, 'admin');
    assert.strictEqual(res.data[0].password, undefined);
    assert.strictEqual(res.data[0].role, 'admin');
  });

  it('POST / validasi username/password, mencegah duplikat, dan memaksa role = admin', async () => {
    const shortUser = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ username: 'ab', password: 'password' }),
    });
    assert.strictEqual(shortUser.status, 400);

    const spaceUser = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ username: 'user baru', password: 'password' }),
    });
    assert.strictEqual(spaceUser.status, 400);

    const shortPass = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ username: 'user1', password: '123' }),
    });
    assert.strictEqual(shortPass.status, 400);

    const dup = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ username: 'ADMIN', password: 'password' }),
    });
    assert.strictEqual(dup.status, 409);

    const created = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({
        username: 'operator',
        password: 'password123',
        aktif: false,
        role: 'superadmin',
      }),
    });
    assert.strictEqual(created.status, 201);
    assert.strictEqual(created.data.role, 'admin');
    assert.strictEqual(created.data.aktif, false);
  });

  it('PUT /:id menjaga password lama jika kosong, update password jika diisi, dan melarang menonaktifkan diri sendiri', async () => {
    const created = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ username: 'petugas', password: 'lama', aktif: true }),
    });
    const uid = created.data.id_user;

    // Cegah menonaktifkan akun sendiri
    const selfDeactivate = await srv.request('/1', {
      method: 'PUT',
      body: JSON.stringify({ username: 'admin', aktif: false }),
    });
    assert.strictEqual(selfDeactivate.status, 400);

    // Edit tanpa isi password -> password tetap 'lama'
    const editNoPass = await srv.request(`/${uid}`, {
      method: 'PUT',
      body: JSON.stringify({ username: 'petugas_baru', aktif: false }),
    });
    assert.strictEqual(editNoPass.status, 200);
    assert.strictEqual(editNoPass.data.username, 'petugas_baru');
    const rowAfter1 = await ctx.db.get('SELECT password FROM users WHERE id_user = ?', [uid]);
    assert.strictEqual(verifyPassword('lama', rowAfter1.password), true);

    // Edit dengan password baru
    const editWithPass = await srv.request(`/${uid}`, {
      method: 'PUT',
      body: JSON.stringify({ username: 'petugas_baru', password: 'baru', aktif: true }),
    });
    assert.strictEqual(editWithPass.status, 200);
    const rowAfter2 = await ctx.db.get('SELECT password FROM users WHERE id_user = ?', [uid]);
    assert.strictEqual(verifyPassword('baru', rowAfter2.password), true);
  });

  it('DELETE /:id melarang hapus diri sendiri dan berhasil menghapus user lain', async () => {
    const selfDel = await srv.request('/1', { method: 'DELETE' });
    assert.strictEqual(selfDel.status, 400);

    const notFound = await srv.request('/999', { method: 'DELETE' });
    assert.strictEqual(notFound.status, 404);

    const created = await srv.request('/', {
      method: 'POST',
      body: JSON.stringify({ username: 'sementara', password: 'password', aktif: true }),
    });

    const delOk = await srv.request(`/${created.data.id_user}`, { method: 'DELETE' });
    assert.strictEqual(delOk.status, 200);
  });
});
