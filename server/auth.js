const crypto = require('crypto');

const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 hari
let runtimeSecret = '';

function setRuntimeSecret(secret) {
  runtimeSecret = typeof secret === 'string' ? secret : '';
}

function getSecret() {
  return (
    process.env.JWT_SECRET ||
    runtimeSecret ||
    'bangsal-timur-desktop-secret-key-ubah-saat-publish'
  );
}

function hashPassword(plainPassword) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plainPassword, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(plainPassword, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, key] = storedHash.split(':');
  const derived = crypto.scryptSync(plainPassword, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function toBase64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function fromBase64Url(input) {
  const pad = input.length % 4 === 0 ? '' : '='.repeat(4 - (input.length % 4));
  const base64 = input.replace(/-/g, '+').replace(/_/g, '/') + pad;
  return Buffer.from(base64, 'base64').toString('utf8');
}

function signToken(payload) {
  const header = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const body = toBase64Url(
    JSON.stringify({
      ...payload,
      iat: now,
      exp: now + TOKEN_TTL_SECONDS,
    })
  );
  const data = `${header}.${body}`;
  const sig = crypto
    .createHmac('sha256', getSecret())
    .update(data)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${data}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const data = `${header}.${body}`;
  const expectedSig = crypto
    .createHmac('sha256', getSecret())
    .update(data)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(fromBase64Url(body));
    const now = Math.floor(Date.now() / 1000);
    if (!parsed.exp || parsed.exp < now) return null;
    return parsed;
  } catch {
    return null;
  }
}

function createAuthMiddleware(db) {
  return async function requireAuth(req, res, next) {
    try {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
      const decoded = verifyToken(token);
      if (!decoded || !decoded.id_user) {
        return res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir. Silakan login kembali.' });
      }

      const user = await db.get(
        'SELECT id_user, username, aktif, role FROM users WHERE id_user = ?',
        [decoded.id_user]
      );

      if (!user) {
        return res.status(401).json({ error: 'Akun tidak ditemukan. Silakan login kembali.' });
      }

      if (!Number(user.aktif)) {
        return res.status(403).json({ error: 'Akun Anda sedang tidak aktif.' });
      }

      req.user = {
        id_user: Number(user.id_user),
        username: user.username,
        aktif: Boolean(user.aktif),
        role: user.role,
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = {
  setRuntimeSecret,
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  createAuthMiddleware,
  toBase64Url,
  fromBase64Url,
};
