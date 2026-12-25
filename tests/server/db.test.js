const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  createDatabase,
  SqliteAdapter,
  MysqlAdapter,
  seedDefaultAdmin,
  resolveSqlJsWasmDir,
} = require('../../server/db');

describe('server/db.js', () => {
  it('resolveSqlJsWasmDir menemukan direktori sql-wasm.wasm', () => {
    const dir = resolveSqlJsWasmDir();
    assert.ok(fs.existsSync(path.join(dir, 'sql-wasm.wasm')));
  });

  describe('SqliteAdapter & seedDefaultAdmin', () => {
    it('membuat schema, seed admin default, menyimpan data ke file, dan menjaga foreign keys', async () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dbt-db-'));
      const sqlitePath = path.join(dir, 'nested', 'test.db');

      try {
        const db = await createDatabase({ dbType: 'sqlite', sqlitePath });
        assert.strictEqual(db.type, 'sqlite');
        assert.ok(fs.existsSync(sqlitePath));

        // Seeded default admin
        const admin = await db.get('SELECT * FROM users WHERE username = ?', ['admin']);
        assert.ok(admin);
        assert.strictEqual(admin.role, 'admin');
        assert.strictEqual(Number(admin.aktif), 1);

        // seedDefaultAdmin bersifat idempoten (tidak menggandakan admin)
        await seedDefaultAdmin(db);
        const count = await db.get('SELECT COUNT(*) AS total FROM users');
        assert.strictEqual(Number(count.total), 1);

        // Insert daerah & verifikasi persistensi setelah close + reopen
        const ins = await db.execute('INSERT INTO daerah (nama) VALUES (?)', ['Bangsal Timur']);
        assert.ok(ins.insertId > 0);
        assert.strictEqual(ins.affectedRows, 1);

        // Foreign key harus aktif (insert desa dengan id_daerah tidak ada harus gagal)
        await assert.rejects(
          async () => db.execute('INSERT INTO desa (nama, id_daerah) VALUES (?, ?)', ['X', 9999]),
          /FOREIGN KEY/i
        );

        // Transaction commit & rollback
        await db.transaction(async (tx) => {
          await tx.execute('INSERT INTO daerah (nama) VALUES (?)', ['Transaksi Sukses']);
        });
        await assert.rejects(
          async () =>
            db.transaction(async (tx) => {
              await tx.execute('INSERT INTO daerah (nama) VALUES (?)', ['Transaksi Batal']);
              throw new Error('Simulasi gagal');
            }),
          /Simulasi gagal/
        );
        const rowsInTx = await db.query('SELECT nama FROM daerah ORDER BY id_daerah ASC');
        assert.deepStrictEqual(
          rowsInTx.map((r) => r.nama),
          ['Bangsal Timur', 'Transaksi Sukses']
        );

        await db.close();

        // Reopen file yang sama dan pastikan data masih tersimpan
        const reopened = new SqliteAdapter(sqlitePath);
        await reopened.init();
        const rows = await reopened.query('SELECT * FROM daerah');
        assert.strictEqual(rows.length, 2);
        assert.strictEqual(rows[0].nama, 'Bangsal Timur');
        assert.strictEqual(rows[1].nama, 'Transaksi Sukses');
        await reopened.close();

        // Migrasi otomatis database SQLite lama (INTEGER id_jamaah) -> 16 digit TEXT sambil menjaga relasi KRT
        const legacyPath = path.join(dir, 'legacy.db');
        const initSqlJs = require('sql.js');
        const SQL = await initSqlJs({
          locateFile: (file) => path.join(resolveSqlJsWasmDir(), file),
        });
        const legacyRaw = new SQL.Database();
        legacyRaw.run(`
          PRAGMA foreign_keys = ON;
          CREATE TABLE daerah (id_daerah INTEGER PRIMARY KEY AUTOINCREMENT, nama TEXT NOT NULL UNIQUE);
          CREATE TABLE desa (id_desa INTEGER PRIMARY KEY AUTOINCREMENT, nama TEXT NOT NULL, id_daerah INTEGER NOT NULL, FOREIGN KEY (id_daerah) REFERENCES daerah(id_daerah));
          CREATE TABLE kelompok (id_kelompok INTEGER PRIMARY KEY AUTOINCREMENT, nama TEXT NOT NULL, id_desa INTEGER NOT NULL, FOREIGN KEY (id_desa) REFERENCES desa(id_desa));
          CREATE TABLE dapuan (id_dapuan INTEGER PRIMARY KEY AUTOINCREMENT, nama TEXT NOT NULL UNIQUE);
          CREATE TABLE jamaah (
            id_jamaah INTEGER PRIMARY KEY AUTOINCREMENT,
            nama TEXT NOT NULL,
            tempat_tanggal_lahir TEXT DEFAULT '',
            jenis_kelamin TEXT NOT NULL,
            id_dapuan INTEGER NULL,
            dapuan TEXT DEFAULT '',
            id_kelompok INTEGER NOT NULL,
            status_menikah TEXT NOT NULL DEFAULT 'Belum',
            is_kepala_rumah_tangga INTEGER NOT NULL DEFAULT 1,
            id_kepala_rumah_tangga INTEGER NULL REFERENCES jamaah(id_jamaah) ON DELETE RESTRICT,
            status_keluarga TEXT NULL,
            FOREIGN KEY (id_kelompok) REFERENCES kelompok(id_kelompok)
          );
          CREATE TABLE users (id_user INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE, password TEXT NOT NULL, aktif INTEGER NOT NULL DEFAULT 1, role TEXT NOT NULL DEFAULT 'admin');
          INSERT INTO daerah (id_daerah, nama) VALUES (1, 'Bangsal Timur');
          INSERT INTO desa (id_desa, nama, id_daerah) VALUES (2, 'Bangsal', 1);
          INSERT INTO kelompok (id_kelompok, nama, id_desa) VALUES (3, 'Barat', 2);
          INSERT INTO jamaah (id_jamaah, nama, jenis_kelamin, id_kelompok, status_menikah, is_kepala_rumah_tangga, id_kepala_rumah_tangga, status_keluarga)
            VALUES (1, 'Pak Legacy', 'Laki-laki', 3, 'Menikah', 1, NULL, NULL);
          INSERT INTO jamaah (id_jamaah, nama, jenis_kelamin, id_kelompok, status_menikah, is_kepala_rumah_tangga, id_kepala_rumah_tangga, status_keluarga)
            VALUES (2, 'Bu Legacy', 'Perempuan', 3, 'Menikah', 0, 1, 'Istri');
        `);
        fs.writeFileSync(legacyPath, Buffer.from(legacyRaw.export()));
        legacyRaw.close();

        const migratedDb = await createDatabase({ dbType: 'sqlite', sqlitePath: legacyPath });
        const pak = await migratedDb.get('SELECT * FROM jamaah WHERE nama = ?', ['Pak Legacy']);
        const bu = await migratedDb.get('SELECT * FROM jamaah WHERE nama = ?', ['Bu Legacy']);

        assert.match(String(pak.id_jamaah), /^010203\d{10}$/);
        assert.match(String(bu.id_jamaah), /^010203\d{10}$/);
        assert.notStrictEqual(pak.id_jamaah, bu.id_jamaah);
        assert.strictEqual(bu.id_kepala_rumah_tangga, pak.id_jamaah);

        const colInfo = await migratedDb.query("PRAGMA table_info('jamaah')");
        const idCol = colInfo.find((c) => c.name === 'id_jamaah');
        assert.strictEqual(String(idCol.type).toUpperCase(), 'TEXT');
        await migratedDb.close();

        // Buka ulang harus idempoten (ID tidak berubah lagi)
        const reopenedMigrated = await createDatabase({ dbType: 'sqlite', sqlitePath: legacyPath });
        const pakAgain = await reopenedMigrated.get('SELECT id_jamaah FROM jamaah WHERE nama = ?', [
          'Pak Legacy',
        ]);
        assert.strictEqual(pakAgain.id_jamaah, pak.id_jamaah);
        await reopenedMigrated.close();
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    });
  });

  describe('MysqlAdapter (mocked mysql2/promise pool)', () => {
    it('menjalankan init, initSchema, query, get, execute, dan close dengan pool MySQL', async () => {
      const calls = [];
      const fakePool = {
        async query(sql) {
          calls.push({ method: 'query', sql });
          return [[]];
        },
        async execute(sql, params) {
          calls.push({ method: 'execute', sql, params });
          if (sql.includes('INFORMATION_SCHEMA.COLUMNS')) {
            return [
              [
                { COLUMN_NAME: 'id_jamaah' },
                { COLUMN_NAME: 'id_dapuan' },
                { COLUMN_NAME: 'status_menikah' },
                { COLUMN_NAME: 'is_kepala_rumah_tangga' },
                { COLUMN_NAME: 'id_kepala_rumah_tangga' },
                { COLUMN_NAME: 'status_keluarga' },
              ],
            ];
          }
          if (sql.startsWith('SELECT')) {
            return [[{ id_daerah: 7, nama: 'Timur' }]];
          }
          return [{ insertId: 7, affectedRows: 1 }];
        },
        async getConnection() {
          return {
            async beginTransaction() {
              calls.push({ method: 'beginTransaction' });
            },
            async execute(sql, params) {
              calls.push({ method: 'tx.execute', sql, params });
              return [{ insertId: 9, affectedRows: 1 }];
            },
            async commit() {
              calls.push({ method: 'commit' });
            },
            async rollback() {
              calls.push({ method: 'rollback' });
            },
            release() {
              calls.push({ method: 'release' });
            },
          };
        },
        async end() {
          calls.push({ method: 'end' });
        },
      };

      const mysql2Path = require.resolve('mysql2/promise');
      const originalExport = require.cache[mysql2Path];
      require.cache[mysql2Path] = {
        id: mysql2Path,
        filename: mysql2Path,
        loaded: true,
        exports: {
          createPool: (cfg) => {
            calls.push({ method: 'createPool', cfg });
            return fakePool;
          },
        },
      };

      try {
        const adapter = new MysqlAdapter({
          host: 'db.example.com',
          port: 3306,
          user: 'u',
          password: 'p',
          database: 'bangsal',
        });
        await adapter.init();
        assert.strictEqual(adapter.type, 'mysql');
        assert.strictEqual(calls.filter((c) => c.method === 'query').length, 6);

        const list = await adapter.query('SELECT * FROM daerah WHERE id_daerah = ?', [7]);
        assert.deepStrictEqual(list, [{ id_daerah: 7, nama: 'Timur' }]);

        const one = await adapter.get('SELECT * FROM daerah WHERE id_daerah = ?', [7]);
        assert.deepStrictEqual(one, { id_daerah: 7, nama: 'Timur' });

        const res = await adapter.execute('INSERT INTO daerah (nama) VALUES (?)', ['Timur']);
        assert.deepStrictEqual(res, { insertId: 7, affectedRows: 1 });

        const txResult = await adapter.transaction(async (tx) => {
          return tx.execute('INSERT INTO daerah (nama) VALUES (?)', ['Tx']);
        });
        assert.deepStrictEqual(txResult, { insertId: 9, affectedRows: 1 });
        assert.ok(calls.some((c) => c.method === 'commit'));

        await assert.rejects(
          async () =>
            adapter.transaction(async () => {
              throw new Error('fail-tx');
            }),
          /fail-tx/
        );
        assert.ok(calls.some((c) => c.method === 'rollback'));

        await adapter.close();
        assert.ok(calls.some((c) => c.method === 'end'));
      } finally {
        if (originalExport) {
          require.cache[mysql2Path] = originalExport;
        } else {
          delete require.cache[mysql2Path];
        }
      }
    });
  });
});
