const express = require('express');
const { hashPassword } = require('../auth');

function createUsersRouter(db) {
  const router = express.Router();

  router.get('/', async (_req, res, next) => {
    try {
      const rows = await db.query(
        'SELECT id_user, username, aktif, role FROM users ORDER BY id_user ASC'
      );
      res.json(
        rows.map((r) => ({
          id_user: Number(r.id_user),
          username: r.username,
          aktif: Boolean(r.aktif),
          role: r.role,
        }))
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const aktif = req.body?.aktif === undefined ? true : Boolean(req.body.aktif);
      const role = 'admin';

      if (!username || username.length < 3) {
        return res.status(400).json({ error: 'Username minimal 3 karakter.' });
      }
      if (/\s/.test(username)) {
        return res.status(400).json({ error: 'Username tidak boleh mengandung spasi.' });
      }
      if (!password || password.length < 4) {
        return res.status(400).json({ error: 'Password minimal 4 karakter.' });
      }

      const existing = await db.get(
        'SELECT id_user FROM users WHERE LOWER(TRIM(username)) = LOWER(TRIM(?))',
        [username]
      );
      if (existing) {
        return res.status(409).json({ error: `Username "${username}" sudah digunakan.` });
      }

      const passwordHash = hashPassword(password);
      const result = await db.execute(
        'INSERT INTO users (username, password, aktif, role) VALUES (?, ?, ?, ?)',
        [username, passwordHash, aktif ? 1 : 0, role]
      );

      res.status(201).json({
        id_user: result.insertId,
        username,
        aktif,
        role,
      });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const aktif = req.body?.aktif === undefined ? true : Boolean(req.body.aktif);
      const role = 'admin';

      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'ID user tidak valid.' });
      }
      if (!username || username.length < 3) {
        return res.status(400).json({ error: 'Username minimal 3 karakter.' });
      }
      if (/\s/.test(username)) {
        return res.status(400).json({ error: 'Username tidak boleh mengandung spasi.' });
      }

      const current = await db.get('SELECT id_user, password FROM users WHERE id_user = ?', [id]);
      if (!current) {
        return res.status(404).json({ error: 'User tidak ditemukan.' });
      }

      if (id === req.user.id_user && !aktif) {
        return res.status(400).json({
          error: 'Tidak dapat menonaktifkan akun yang sedang Anda gunakan.',
        });
      }

      const duplicate = await db.get(
        'SELECT id_user FROM users WHERE LOWER(TRIM(username)) = LOWER(TRIM(?)) AND id_user != ?',
        [username, id]
      );
      if (duplicate) {
        return res.status(409).json({ error: `Username "${username}" sudah digunakan.` });
      }

      if (password && password.length < 4) {
        return res.status(400).json({ error: 'Password baru minimal 4 karakter.' });
      }

      const nextPassword = password ? hashPassword(password) : current.password;

      await db.execute(
        'UPDATE users SET username = ?, password = ?, aktif = ?, role = ? WHERE id_user = ?',
        [username, nextPassword, aktif ? 1 : 0, role, id]
      );

      res.json({
        id_user: id,
        username,
        aktif,
        role,
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'ID user tidak valid.' });
      }

      if (id === req.user.id_user) {
        return res.status(400).json({
          error: 'Tidak dapat menghapus akun yang sedang Anda gunakan.',
        });
      }

      const current = await db.get('SELECT id_user, aktif FROM users WHERE id_user = ?', [id]);
      if (!current) {
        return res.status(404).json({ error: 'User tidak ditemukan.' });
      }

      if (Number(current.aktif) === 1) {
        const activeAdmins = await db.get(
          'SELECT COUNT(*) AS total FROM users WHERE aktif = 1 AND id_user != ?',
          [id]
        );
        if (Number(activeAdmins.total) === 0) {
          return res.status(400).json({
            error: 'Minimal harus ada 1 user admin aktif.',
          });
        }
      }

      await db.execute('DELETE FROM users WHERE id_user = ?', [id]);
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = createUsersRouter;
