const fs = require('fs');
const path = require('path');
require('dotenv').config();

const { createDatabase } = require('./db');
const { createApp } = require('./app');

async function startServer(options = {}) {
  const db = await createDatabase(options.dbOptions || {});
  const distDir = options.distDir || path.resolve(__dirname, '..', 'dist');

  const app = createApp(db, {
    afterRoutes: (expressApp) => {
      if (fs.existsSync(distDir)) {
        const express = require('express');
        expressApp.use(express.static(distDir));
        expressApp.get('*', (req, res, next) => {
          if (req.path.startsWith('/api/')) return next();
          res.sendFile(path.join(distDir, 'index.html'));
        });
      }
    },
  });

  const port = options.port !== undefined ? options.port : Number(process.env.PORT || 3001);
  const host = options.host || '0.0.0.0';

  const server = await new Promise((resolve) => {
    const srv = app.listen(port, host, () => resolve(srv));
  });

  const address = server.address();
  const actualPort = typeof address === 'object' && address ? address.port : port;

  return {
    app,
    server,
    db,
    port: actualPort,
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await db.close();
    },
  };
}

if (require.main === module) {
  startServer()
    .then(({ port, db }) => {
      console.log(`Server Database Bangsal Timur berjalan di http://localhost:${port} (DB: ${db.type})`);
    })
    .catch((err) => {
      console.error('Gagal menjalankan server:', err);
      process.exit(1);
    });
}

module.exports = { startServer };
