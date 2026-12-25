const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');
const { SqliteAdapter, seedDefaultAdmin } = require('../../server/db');

async function createTempSqliteDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dbt-unit-'));
  const sqlitePath = path.join(dir, 'unit.db');
  const db = new SqliteAdapter(sqlitePath);
  await db.init();
  await seedDefaultAdmin(db);
  return {
    db,
    dir,
    sqlitePath,
    cleanup: async () => {
      await db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

async function mountRouter(router, { attachUser = null } = {}) {
  const app = express();
  app.use(express.json());
  if (attachUser) {
    app.use((req, _res, next) => {
      req.user = attachUser;
      next();
    });
  }
  app.use('/', router);
  app.use((err, _req, res, _next) => {
    res.status(500).json({ error: err.message });
  });

  const server = await new Promise((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    baseUrl,
    request: async (pathname, options = {}) => {
      const res = await fetch(`${baseUrl}${pathname}`, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          ...(options.headers || {}),
        },
      });
      const data = await res.json();
      return { status: res.status, data };
    },
    requestBuffer: async (pathname) => {
      const res = await fetch(`${baseUrl}${pathname}`);
      const buffer = Buffer.from(await res.arrayBuffer());
      return {
        status: res.status,
        contentType: res.headers.get('content-type') || '',
        disposition: res.headers.get('content-disposition') || '',
        buffer,
      };
    },
    uploadFile: async (pathname, buffer, filename, fields = {}) => {
      const form = new FormData();
      form.append('file', new Blob([buffer]), filename);
      for (const [k, v] of Object.entries(fields)) {
        form.append(k, String(v));
      }
      const res = await fetch(`${baseUrl}${pathname}`, {
        method: 'POST',
        body: form,
      });
      const data = await res.json();
      return { status: res.status, data };
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

module.exports = { createTempSqliteDb, mountRouter };
