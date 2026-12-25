const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { createTempSqliteDb, mountRouter } = require('./helpers');
const { createAuthMiddleware, hashPassword } = require('../../server/auth');
const createAuthRouter = require('../../server/routes/auth');

describe('server/routes/auth.js', () => {
  let ctx;
  let srv;

  beforeEach(async () => {
    ctx = await createTempSqliteDb();
    const requireAuth = createAuthMiddleware(ctx.db);
    srv = await mountRouter(createAuthRouter(ctx.db, requireAuth));
  });

  afterEach(async () => {
    await srv.close();
    await ctx.cleanup();
  });

  it('POST /login menolak field kosong (400)', async () => {
    const res = await srv.request('/login', {
      method: 'POST',
      body: JSON.stringify({ username: '', password: '' }),
    });
    assert.strictEqual(res.status, 400);
  });

  it('POST /login menolak username tidak ada atau password salah (401)', async () => {
    const r1 = await srv.request('/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'tidakada', password: 'password' }),
    });
    assert.strictEqual(r1.status, 401);

    const r2 = await srv.request('/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'admin', password: 'salah' }),
    });
    assert.strictEqual(r2.status, 401);
  });

  it('POST /login menolak akun berstatus tidak aktif (403)', async () => {
    await ctx.db.execute(
      'INSERT INTO users (username, password, aktif, role) VALUES (?, ?, ?, ?)',
      ['nonaktif', hashPassword('secret'), 0, 'admin']
    );
    const res = await srv.request('/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'nonaktif', password: 'secret' }),
    });
    assert.strictEqual(res.status, 403);
  });

  it('POST /login berhasil untuk admin aktif (case-insensitive username) dan GET /me mengembalikan user', async () => {
    const login = await srv.request('/login', {
      method: 'POST',
      body: JSON.stringify({ username: ' ADMIN ', password: 'password' }),
    });
    assert.strictEqual(login.status, 200);
    assert.ok(login.data.token);
    assert.deepStrictEqual(login.data.user, {
      id_user: 1,
      username: 'admin',
      aktif: true,
      role: 'admin',
    });

    const me = await srv.request('/me', {
      headers: { Authorization: `Bearer ${login.data.token}` },
    });
    assert.strictEqual(me.status, 200);
    assert.deepStrictEqual(me.data.user, login.data.user);
  });
});
