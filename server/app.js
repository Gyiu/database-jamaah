const express = require('express');
const cors = require('cors');

const { createAuthMiddleware } = require('./auth');
const createAuthRouter = require('./routes/auth');
const createDaerahRouter = require('./routes/daerah');
const createDesaRouter = require('./routes/desa');
const createKelompokRouter = require('./routes/kelompok');
const createJamaahRouter = require('./routes/jamaah');
const createDapuanRouter = require('./routes/dapuan');
const createDashboardRouter = require('./routes/dashboard');
const createBackupRouter = require('./routes/backup');
const createUsersRouter = require('./routes/users');

function createApp(db, options = {}) {
  const app = express();
  const requireAuth = createAuthMiddleware(db);

  app.use(cors());
  app.use(express.json());

  if (typeof options.beforeRoutes === 'function') {
    app.use(options.beforeRoutes);
  }

  app.get('/api/health', async (_req, res, next) => {
    try {
      if (db.type === 'd1' && typeof db.ensureInitialized === 'function') {
        await db.ensureInitialized();
      }
      res.json({ ok: true, dbType: db.type });
    } catch (err) {
      next(err);
    }
  });

  app.use('/api/auth', createAuthRouter(db, requireAuth));
  app.use('/api/daerah', requireAuth, createDaerahRouter(db));
  app.use('/api/desa', requireAuth, createDesaRouter(db));
  app.use('/api/kelompok', requireAuth, createKelompokRouter(db));
  app.use('/api/dapuan', requireAuth, createDapuanRouter(db));
  app.use('/api/jamaah', requireAuth, createJamaahRouter(db));
  app.use('/api/dashboard', requireAuth, createDashboardRouter(db));
  app.use('/api/data', requireAuth, createBackupRouter(db));
  app.use('/api/users', requireAuth, createUsersRouter(db));

  if (typeof options.afterRoutes === 'function') {
    options.afterRoutes(app);
  }

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  app.use((err, req, res, _next) => {
    console.error(
      JSON.stringify({
        message: 'request failed',
        method: req.method,
        path: req.path,
        error: err instanceof Error ? err.message : String(err),
      })
    );
    res.status(500).json({
      error: 'Terjadi kesalahan pada server.',
      detail: process.env.NODE_ENV === 'development' ? err.message : undefined,
    });
  });

  return app;
}

module.exports = { createApp };
