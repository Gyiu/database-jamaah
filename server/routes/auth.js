const express = require('express');
const { verifyPassword, signToken } = require('../auth');

function createAuthRouter(db, requireAuth) {
  const router = express.Router();

  router.post('/login', async (req, res, next) => {
    try {
      const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!username || !password) {
        return res.status(400).json({ error: 'Username dan password wajib diisi.' });
      }

      const user = await db.get(
        'SELECT id_user, username, password, aktif, role FROM users WHERE LOWER(TRIM(username)) = LOWER(TRIM(?))',
        [username]
      );

      if (!user || !verifyPassword(password, user.password)) {
        return res.status(401).json({ error: 'Username atau password salah.' });
      }

      if (!Number(user.aktif)) {
        return res.status(403).json({ error: 'Akun Anda berstatus tidak aktif. Hubungi admin.' });
      }

      const token = signToken({
        id_user: Number(user.id_user),
        username: user.username,
        role: user.role,
      });

      res.json({
        token,
        user: {
          id_user: Number(user.id_user),
          username: user.username,
          aktif: Boolean(user.aktif),
          role: user.role,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  return router;
}

module.exports = createAuthRouter;
