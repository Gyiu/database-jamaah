const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  createAuthMiddleware,
  toBase64Url,
  fromBase64Url,
} = require('../../server/auth');

describe('server/auth.js', () => {
  describe('hashPassword & verifyPassword', () => {
    it('menghasilkan hash dengan format salt:key dan salt berbeda tiap pemanggilan', () => {
      const h1 = hashPassword('password');
      const h2 = hashPassword('password');
      assert.ok(h1.includes(':'));
      assert.notStrictEqual(h1, h2);
      assert.strictEqual(verifyPassword('password', h1), true);
      assert.strictEqual(verifyPassword('password', h2), true);
    });

    it('menolak password salah atau format hash tidak valid', () => {
      const hash = hashPassword('rahasia123');
      assert.strictEqual(verifyPassword('salah', hash), false);
      assert.strictEqual(verifyPassword('rahasia123', ''), false);
      assert.strictEqual(verifyPassword('rahasia123', null), false);
      assert.strictEqual(verifyPassword('rahasia123', 'tanpatitikdua'), false);
      assert.strictEqual(verifyPassword('rahasia123', 'abcd:ef'), false);
    });
  });

  describe('toBase64Url & fromBase64Url', () => {
    it('melakukan encode dan decode UTF-8 secara simetris tanpa karakter +, /, =', () => {
      const text = '{"msg":"Halo+Dunia/Bangsal=Timur"}';
      const encoded = toBase64Url(text);
      assert.ok(!encoded.includes('+'));
      assert.ok(!encoded.includes('/'));
      assert.ok(!encoded.includes('='));
      assert.strictEqual(fromBase64Url(encoded), text);
    });
  });

  describe('signToken & verifyToken', () => {
    it('menandatangani dan memverifikasi payload token yang valid', () => {
      const token = signToken({ id_user: 1, username: 'admin', role: 'admin' });
      const decoded = verifyToken(token);
      assert.ok(decoded);
      assert.strictEqual(decoded.id_user, 1);
      assert.strictEqual(decoded.username, 'admin');
      assert.strictEqual(decoded.role, 'admin');
      assert.ok(decoded.exp > decoded.iat);
    });

    it('mengembalikan null untuk token kosong, format salah, atau signature dimodifikasi', () => {
      assert.strictEqual(verifyToken(null), null);
      assert.strictEqual(verifyToken(''), null);
      assert.strictEqual(verifyToken('abc.def'), null);

      const token = signToken({ id_user: 1 });
      const parts = token.split('.');
      const tamperedBody = toBase64Url(JSON.stringify({ id_user: 999, exp: 9999999999 }));
      assert.strictEqual(verifyToken(`${parts[0]}.${tamperedBody}.${parts[2]}`), null);

      const badSig = `${parts[0]}.${parts[1]}.${'a'.repeat(parts[2].length)}`;
      assert.strictEqual(verifyToken(badSig), null);
    });

    it('mengembalikan null untuk token yang sudah kedaluwarsa', () => {
      const header = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
      const expiredBody = toBase64Url(JSON.stringify({ id_user: 1, exp: 1000 }));
      const crypto = require('crypto');
      const secret = process.env.JWT_SECRET || 'bangsal-timur-desktop-secret-key-ubah-saat-publish';
      const sig = crypto
        .createHmac('sha256', secret)
        .update(`${header}.${expiredBody}`)
        .digest('base64')
        .replace(/=/g, '')
        .replace(/\+/g, '-')
        .replace(/\//g, '_');
      assert.strictEqual(verifyToken(`${header}.${expiredBody}.${sig}`), null);
    });
  });

  describe('createAuthMiddleware', () => {
    function createRes() {
      return {
        statusCode: 200,
        body: null,
        status(code) {
          this.statusCode = code;
          return this;
        },
        json(data) {
          this.body = data;
          return this;
        },
      };
    }

    it('menolak request tanpa header Authorization Bearer (401)', async () => {
      const middleware = createAuthMiddleware({ get: async () => null });
      const req = { headers: {} };
      const res = createRes();
      let nextCalled = false;
      await middleware(req, res, () => {
        nextCalled = true;
      });
      assert.strictEqual(nextCalled, false);
      assert.strictEqual(res.statusCode, 401);
    });

    it('menolak jika user tidak ditemukan di database (401)', async () => {
      const token = signToken({ id_user: 99, username: 'ghost' });
      const middleware = createAuthMiddleware({ get: async () => null });
      const req = { headers: { authorization: `Bearer ${token}` } };
      const res = createRes();
      await middleware(req, res, () => {});
      assert.strictEqual(res.statusCode, 401);
    });

    it('menolak jika user berstatus tidak aktif (403)', async () => {
      const token = signToken({ id_user: 2, username: 'nonaktif' });
      const middleware = createAuthMiddleware({
        get: async () => ({ id_user: 2, username: 'nonaktif', aktif: 0, role: 'admin' }),
      });
      const req = { headers: { authorization: `Bearer ${token}` } };
      const res = createRes();
      await middleware(req, res, () => {});
      assert.strictEqual(res.statusCode, 403);
    });

    it('meloloskan user aktif dan menempelkan req.user', async () => {
      const token = signToken({ id_user: 1, username: 'admin' });
      const middleware = createAuthMiddleware({
        get: async () => ({ id_user: 1, username: 'admin', aktif: 1, role: 'admin' }),
      });
      const req = { headers: { authorization: `Bearer ${token}` } };
      const res = createRes();
      let nextErr = 'not-called';
      await middleware(req, res, (err) => {
        nextErr = err;
      });
      assert.strictEqual(nextErr, undefined);
      assert.deepStrictEqual(req.user, {
        id_user: 1,
        username: 'admin',
        aktif: true,
        role: 'admin',
      });
    });

    it('meneruskan error database ke next(err)', async () => {
      const token = signToken({ id_user: 1, username: 'admin' });
      const dbErr = new Error('DB down');
      const middleware = createAuthMiddleware({
        get: async () => {
          throw dbErr;
        },
      });
      const req = { headers: { authorization: `Bearer ${token}` } };
      const res = createRes();
      let caught = null;
      await middleware(req, res, (err) => {
        caught = err;
      });
      assert.strictEqual(caught, dbErr);
    });
  });
});
