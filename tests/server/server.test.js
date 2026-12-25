const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { startServer } = require('../../server/index');

describe('server/index.js', () => {
  it('startServer melayani /api/health, static dist/ SPA fallback, dan endpoint terproteksi', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dbt-srv-'));
    const distDir = path.join(tempDir, 'dist');
    fs.mkdirSync(distDir, { recursive: true });
    fs.writeFileSync(path.join(distDir, 'index.html'), '<html><body>Bangsal Timur</body></html>');
    const sqlitePath = path.join(tempDir, 'app.db');

    const srv = await startServer({
      host: '127.0.0.1',
      port: 0,
      distDir,
      dbOptions: { dbType: 'sqlite', sqlitePath },
    });

    try {
      const baseUrl = `http://127.0.0.1:${srv.port}`;

      const healthRes = await fetch(`${baseUrl}/api/health`);
      assert.strictEqual(healthRes.status, 200);
      const healthJson = await healthRes.json();
      assert.deepStrictEqual(healthJson, { ok: true, dbType: 'sqlite' });

      // Protected route without token -> 401
      const unauth = await fetch(`${baseUrl}/api/daerah`);
      assert.strictEqual(unauth.status, 401);

      // SPA fallback serves index.html
      const spaRes = await fetch(`${baseUrl}/halaman-apapun`);
      assert.strictEqual(spaRes.status, 200);
      const html = await spaRes.text();
      assert.ok(html.includes('Bangsal Timur'));
    } finally {
      await srv.close();
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
