const fs = require('fs');
const path = require('path');
const { hashPassword } = require('./auth');
const { generateUniqueJamaahId } = require('./utils/jamaahId');

function resolveSqlJsWasmDir() {
  const pkgDir = path.dirname(require.resolve('sql.js'));
  const unpackedDir = pkgDir.replace('app.asar', 'app.asar.unpacked');
  if (fs.existsSync(path.join(unpackedDir, 'sql-wasm.wasm'))) {
    return unpackedDir;
  }
  return pkgDir;
}

class SqliteAdapter {
  constructor(sqlitePath) {
    this.type = 'sqlite';
    this.sqlitePath = sqlitePath;
    this.db = null;
    this.inTransaction = false;
  }

  async init() {
    const initSqlJs = require('sql.js');
    const wasmDir = resolveSqlJsWasmDir();
    const SQL = await initSqlJs({
      locateFile: (file) => path.join(wasmDir, file),
    });

    const dir = path.dirname(this.sqlitePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    if (fs.existsSync(this.sqlitePath)) {
      const fileBuffer = fs.readFileSync(this.sqlitePath);
      this.db = new SQL.Database(fileBuffer);
    } else {
      this.db = new SQL.Database();
    }

    this.db.run('PRAGMA foreign_keys = ON;');
    await this.initSchema();
  }

  persist() {
    const data = this.db.export();
    const buffer = Buffer.from(data);
    const tmpPath = `${this.sqlitePath}.tmp`;
    fs.writeFileSync(tmpPath, buffer);
    fs.renameSync(tmpPath, this.sqlitePath);
  }

  async initSchema() {
    const statements = [
      `CREATE TABLE IF NOT EXISTS users (
        id_user INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password TEXT NOT NULL,
        aktif INTEGER NOT NULL DEFAULT 1,
        role TEXT NOT NULL DEFAULT 'admin'
      );`,
      `CREATE TABLE IF NOT EXISTS daerah (
        id_daerah INTEGER PRIMARY KEY AUTOINCREMENT,
        nama TEXT NOT NULL UNIQUE COLLATE NOCASE
      );`,
      `CREATE TABLE IF NOT EXISTS desa (
        id_desa INTEGER PRIMARY KEY AUTOINCREMENT,
        nama TEXT NOT NULL COLLATE NOCASE,
        id_daerah INTEGER NOT NULL,
        UNIQUE(id_daerah, nama),
        FOREIGN KEY (id_daerah) REFERENCES daerah(id_daerah) ON DELETE RESTRICT ON UPDATE CASCADE
      );`,
      `CREATE TABLE IF NOT EXISTS kelompok (
        id_kelompok INTEGER PRIMARY KEY AUTOINCREMENT,
        nama TEXT NOT NULL COLLATE NOCASE,
        id_desa INTEGER NOT NULL,
        UNIQUE(id_desa, nama),
        FOREIGN KEY (id_desa) REFERENCES desa(id_desa) ON DELETE RESTRICT ON UPDATE CASCADE
      );`,
      `CREATE TABLE IF NOT EXISTS dapuan (
        id_dapuan INTEGER PRIMARY KEY AUTOINCREMENT,
        nama TEXT NOT NULL UNIQUE COLLATE NOCASE
      );`,
      `CREATE TABLE IF NOT EXISTS jamaah (
        id_jamaah TEXT PRIMARY KEY,
        nama TEXT NOT NULL,
        tempat_tanggal_lahir TEXT NOT NULL DEFAULT '',
        jenis_kelamin TEXT NOT NULL,
        dapuan TEXT NOT NULL DEFAULT '',
        id_dapuan INTEGER NULL,
        id_kelompok INTEGER NOT NULL,
        status_menikah TEXT NOT NULL DEFAULT 'Belum',
        is_kepala_rumah_tangga INTEGER NOT NULL DEFAULT 1,
        id_kepala_rumah_tangga TEXT NULL,
        status_keluarga TEXT NULL,
        FOREIGN KEY (id_kelompok) REFERENCES kelompok(id_kelompok) ON DELETE RESTRICT ON UPDATE CASCADE,
        FOREIGN KEY (id_dapuan) REFERENCES dapuan(id_dapuan) ON DELETE RESTRICT ON UPDATE CASCADE,
        FOREIGN KEY (id_kepala_rumah_tangga) REFERENCES jamaah(id_jamaah) ON DELETE RESTRICT ON UPDATE CASCADE
      );`,
    ];

    for (const sql of statements) {
      this.db.run(sql);
    }

    const existingCols = await this.query('PRAGMA table_info(jamaah)');
    const colNames = new Set(existingCols.map((c) => c.name));
    const migrations = [
      [
        'id_dapuan',
        'ALTER TABLE jamaah ADD COLUMN id_dapuan INTEGER NULL REFERENCES dapuan(id_dapuan)',
      ],
      [
        'status_menikah',
        "ALTER TABLE jamaah ADD COLUMN status_menikah TEXT NOT NULL DEFAULT 'Belum'",
      ],
      [
        'is_kepala_rumah_tangga',
        'ALTER TABLE jamaah ADD COLUMN is_kepala_rumah_tangga INTEGER NOT NULL DEFAULT 1',
      ],
      [
        'id_kepala_rumah_tangga',
        'ALTER TABLE jamaah ADD COLUMN id_kepala_rumah_tangga TEXT NULL REFERENCES jamaah(id_jamaah)',
      ],
      ['status_keluarga', 'ALTER TABLE jamaah ADD COLUMN status_keluarga TEXT NULL'],
    ];
    for (const [col, alterSql] of migrations) {
      if (!colNames.has(col)) {
        this.db.run(alterSql);
      }
    }

    await migrateJamaahIdTo16DigitsSqlite(this);
    await backfillDapuan(this);
    this.persist();
  }

  async query(sql, params = []) {
    const stmt = this.db.prepare(sql);
    try {
      stmt.bind(params);
      const rows = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject());
      }
      return rows;
    } finally {
      stmt.free();
    }
  }

  async get(sql, params = []) {
    const rows = await this.query(sql, params);
    return rows[0] || null;
  }

  async execute(sql, params = []) {
    const stmt = this.db.prepare(sql);
    try {
      stmt.bind(params);
      stmt.step();
    } finally {
      stmt.free();
    }
    const row = await this.get('SELECT last_insert_rowid() AS id');
    const affectedRows = this.db.getRowsModified();
    if (!this.inTransaction) {
      this.persist();
    }
    return {
      insertId: row ? Number(row.id) : 0,
      affectedRows,
    };
  }

  async transaction(fn) {
    if (this.inTransaction) {
      return fn(this);
    }
    this.db.run('BEGIN IMMEDIATE;');
    this.inTransaction = true;
    try {
      const result = await fn(this);
      this.db.run('COMMIT;');
      this.inTransaction = false;
      this.persist();
      return result;
    } catch (err) {
      this.inTransaction = false;
      try {
        this.db.run('ROLLBACK;');
      } catch {
        // ignore rollback error
      }
      throw err;
    }
  }

  async close() {
    if (this.db) {
      this.persist();
      this.db.close();
      this.db = null;
    }
  }
}

class MysqlAdapter {
  constructor(config) {
    this.type = 'mysql';
    this.config = config;
    this.pool = null;
  }

  async init() {
    const mysql = require('mysql2/promise');
    this.pool = mysql.createPool({
      host: this.config.host,
      port: this.config.port,
      user: this.config.user,
      password: this.config.password,
      database: this.config.database,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
    });
    await this.initSchema();
  }

  async initSchema() {
    const statements = [
      `CREATE TABLE IF NOT EXISTS users (
        id_user INT AUTO_INCREMENT PRIMARY KEY,
        username VARCHAR(100) NOT NULL UNIQUE,
        password VARCHAR(255) NOT NULL,
        aktif TINYINT(1) NOT NULL DEFAULT 1,
        role VARCHAR(50) NOT NULL DEFAULT 'admin'
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
      `CREATE TABLE IF NOT EXISTS daerah (
        id_daerah INT AUTO_INCREMENT PRIMARY KEY,
        nama VARCHAR(150) NOT NULL UNIQUE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
      `CREATE TABLE IF NOT EXISTS desa (
        id_desa INT AUTO_INCREMENT PRIMARY KEY,
        nama VARCHAR(150) NOT NULL,
        id_daerah INT NOT NULL,
        UNIQUE KEY uq_desa_daerah (id_daerah, nama),
        CONSTRAINT fk_desa_daerah FOREIGN KEY (id_daerah) REFERENCES daerah(id_daerah) ON DELETE RESTRICT ON UPDATE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
      `CREATE TABLE IF NOT EXISTS kelompok (
        id_kelompok INT AUTO_INCREMENT PRIMARY KEY,
        nama VARCHAR(150) NOT NULL,
        id_desa INT NOT NULL,
        UNIQUE KEY uq_kelompok_desa (id_desa, nama),
        CONSTRAINT fk_kelompok_desa FOREIGN KEY (id_desa) REFERENCES desa(id_desa) ON DELETE RESTRICT ON UPDATE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
      `CREATE TABLE IF NOT EXISTS dapuan (
        id_dapuan INT AUTO_INCREMENT PRIMARY KEY,
        nama VARCHAR(150) NOT NULL UNIQUE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
      `CREATE TABLE IF NOT EXISTS jamaah (
        id_jamaah VARCHAR(16) PRIMARY KEY,
        nama VARCHAR(150) NOT NULL,
        tempat_tanggal_lahir VARCHAR(200) NOT NULL DEFAULT '',
        jenis_kelamin VARCHAR(20) NOT NULL,
        dapuan VARCHAR(150) NOT NULL DEFAULT '',
        id_dapuan INT NULL,
        id_kelompok INT NOT NULL,
        status_menikah VARCHAR(20) NOT NULL DEFAULT 'Belum',
        is_kepala_rumah_tangga TINYINT(1) NOT NULL DEFAULT 1,
        id_kepala_rumah_tangga VARCHAR(16) NULL,
        status_keluarga VARCHAR(50) NULL,
        CONSTRAINT fk_jamaah_kelompok FOREIGN KEY (id_kelompok) REFERENCES kelompok(id_kelompok) ON DELETE RESTRICT ON UPDATE CASCADE,
        CONSTRAINT fk_jamaah_dapuan FOREIGN KEY (id_dapuan) REFERENCES dapuan(id_dapuan) ON DELETE RESTRICT ON UPDATE CASCADE,
        CONSTRAINT fk_jamaah_krt FOREIGN KEY (id_kepala_rumah_tangga) REFERENCES jamaah(id_jamaah) ON DELETE RESTRICT ON UPDATE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
    ];

    for (const sql of statements) {
      await this.pool.query(sql);
    }

    const cols = await this.query(
      `SELECT COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'jamaah'`
    );
    if (cols.length > 0) {
      const colNames = new Set(cols.map((c) => c.COLUMN_NAME));
      const migrations = [
        ['id_dapuan', 'ALTER TABLE jamaah ADD COLUMN id_dapuan INT NULL'],
        [
          'status_menikah',
          "ALTER TABLE jamaah ADD COLUMN status_menikah VARCHAR(20) NOT NULL DEFAULT 'Belum'",
        ],
        [
          'is_kepala_rumah_tangga',
          'ALTER TABLE jamaah ADD COLUMN is_kepala_rumah_tangga TINYINT(1) NOT NULL DEFAULT 1',
        ],
        [
          'id_kepala_rumah_tangga',
          'ALTER TABLE jamaah ADD COLUMN id_kepala_rumah_tangga VARCHAR(16) NULL',
        ],
        ['status_keluarga', 'ALTER TABLE jamaah ADD COLUMN status_keluarga VARCHAR(50) NULL'],
      ];
      for (const [col, alterSql] of migrations) {
        if (!colNames.has(col)) {
          await this.pool.query(alterSql);
        }
      }
      await migrateJamaahIdToVarcharMysql(this, cols);
      await backfillDapuan(this);
    }
  }

  async query(sql, params = []) {
    const [rows] = await this.pool.execute(sql, params);
    return rows;
  }

  async get(sql, params = []) {
    const rows = await this.query(sql, params);
    return rows[0] || null;
  }

  async execute(sql, params = []) {
    const [result] = await this.pool.execute(sql, params);
    return {
      insertId: result.insertId || 0,
      affectedRows: result.affectedRows || 0,
    };
  }

  async transaction(fn) {
    const conn = await this.pool.getConnection();
    await conn.beginTransaction();
    const txDb = {
      type: 'mysql',
      query: async (sql, params = []) => {
        const [rows] = await conn.execute(sql, params);
        return rows;
      },
      get: async (sql, params = []) => {
        const [rows] = await conn.execute(sql, params);
        return rows[0] || null;
      },
      execute: async (sql, params = []) => {
        const [result] = await conn.execute(sql, params);
        return {
          insertId: result.insertId || 0,
          affectedRows: result.affectedRows || 0,
        };
      },
    };
    try {
      const result = await fn(txDb);
      await conn.commit();
      return result;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async close() {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }
}

async function backfillDapuan(db) {
  const rows = await db.query(
    "SELECT id_jamaah, dapuan FROM jamaah WHERE id_dapuan IS NULL AND dapuan IS NOT NULL AND TRIM(dapuan) != ''"
  );
  for (const row of rows) {
    const namaDapuan = String(row.dapuan).trim();
    if (!namaDapuan) continue;
    let dp = await db.get('SELECT id_dapuan FROM dapuan WHERE LOWER(TRIM(nama)) = LOWER(TRIM(?))', [
      namaDapuan,
    ]);
    if (!dp) {
      const ins = await db.execute('INSERT INTO dapuan (nama) VALUES (?)', [namaDapuan]);
      dp = { id_dapuan: ins.insertId };
    }
    await db.execute('UPDATE jamaah SET id_dapuan = ? WHERE id_jamaah = ?', [
      Number(dp.id_dapuan),
      String(row.id_jamaah),
    ]);
  }
}

async function migrateJamaahIdTo16DigitsSqlite(adapter) {
  const cols = await adapter.query('PRAGMA table_info(jamaah)');
  const idCol = cols.find((c) => c.name === 'id_jamaah');
  if (!idCol || String(idCol.type || '').toUpperCase() === 'TEXT') {
    return;
  }

  const rows = await adapter.query(
    `SELECT j.*, k.id_desa, ds.id_daerah
     FROM jamaah j
     LEFT JOIN kelompok k ON k.id_kelompok = j.id_kelompok
     LEFT JOIN desa ds ON ds.id_desa = k.id_desa
     ORDER BY j.id_jamaah ASC`
  );

  const usedSet = new Set();
  const idMap = new Map();
  for (const r of rows) {
    const newId = await generateUniqueJamaahId(
      null,
      {
        id_daerah: r.id_daerah || 0,
        id_desa: r.id_desa || 0,
        id_kelompok: r.id_kelompok || 0,
      },
      { usedSet }
    );
    idMap.set(String(r.id_jamaah), newId);
  }

  adapter.db.run('PRAGMA foreign_keys = OFF;');
  try {
    adapter.db.run(`
      CREATE TABLE jamaah_new (
        id_jamaah TEXT PRIMARY KEY,
        nama TEXT NOT NULL,
        tempat_tanggal_lahir TEXT NOT NULL DEFAULT '',
        jenis_kelamin TEXT NOT NULL,
        dapuan TEXT NOT NULL DEFAULT '',
        id_dapuan INTEGER NULL,
        id_kelompok INTEGER NOT NULL,
        status_menikah TEXT NOT NULL DEFAULT 'Belum',
        is_kepala_rumah_tangga INTEGER NOT NULL DEFAULT 1,
        id_kepala_rumah_tangga TEXT NULL,
        status_keluarga TEXT NULL,
        FOREIGN KEY (id_kelompok) REFERENCES kelompok(id_kelompok) ON DELETE RESTRICT ON UPDATE CASCADE,
        FOREIGN KEY (id_dapuan) REFERENCES dapuan(id_dapuan) ON DELETE RESTRICT ON UPDATE CASCADE,
        FOREIGN KEY (id_kepala_rumah_tangga) REFERENCES jamaah_new(id_jamaah) ON DELETE RESTRICT ON UPDATE CASCADE
      );
    `);

    for (const r of rows) {
      const newId = idMap.get(String(r.id_jamaah));
      const newKrtId =
        r.id_kepala_rumah_tangga !== null && r.id_kepala_rumah_tangga !== undefined
          ? idMap.get(String(r.id_kepala_rumah_tangga)) || null
          : null;
      const stmt = adapter.db.prepare(
        `INSERT INTO jamaah_new
          (id_jamaah, nama, tempat_tanggal_lahir, jenis_kelamin, dapuan, id_dapuan, id_kelompok, status_menikah, is_kepala_rumah_tangga, id_kepala_rumah_tangga, status_keluarga)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      try {
        stmt.bind([
          newId,
          r.nama,
          r.tempat_tanggal_lahir || '',
          r.jenis_kelamin,
          r.dapuan || '',
          r.id_dapuan !== null && r.id_dapuan !== undefined ? Number(r.id_dapuan) : null,
          Number(r.id_kelompok),
          r.status_menikah || 'Belum',
          Number(r.is_kepala_rumah_tangga),
          newKrtId,
          r.status_keluarga || null,
        ]);
        stmt.step();
      } finally {
        stmt.free();
      }
    }

    adapter.db.run('DROP TABLE jamaah;');
    adapter.db.run('ALTER TABLE jamaah_new RENAME TO jamaah;');
  } finally {
    adapter.db.run('PRAGMA foreign_keys = ON;');
  }
}

async function migrateJamaahIdToVarcharMysql(adapter, cols) {
  const idCol = cols.find((c) => c.COLUMN_NAME === 'id_jamaah');
  if (!idCol || !idCol.DATA_TYPE) return;
  const dataType = String(idCol.DATA_TYPE).toLowerCase();
  if (['varchar', 'char', 'text'].includes(dataType)) return;

  const rows = await adapter.query(
    `SELECT j.*, k.id_desa, ds.id_daerah
     FROM jamaah j
     LEFT JOIN kelompok k ON k.id_kelompok = j.id_kelompok
     LEFT JOIN desa ds ON ds.id_desa = k.id_desa
     ORDER BY j.id_jamaah ASC`
  );

  const usedSet = new Set();
  const idMap = new Map();
  for (const r of rows) {
    const newId = await generateUniqueJamaahId(
      null,
      {
        id_daerah: r.id_daerah || 0,
        id_desa: r.id_desa || 0,
        id_kelompok: r.id_kelompok || 0,
      },
      { usedSet }
    );
    idMap.set(String(r.id_jamaah), newId);
  }

  await adapter.pool.query('SET FOREIGN_KEY_CHECKS = 0');
  try {
    await adapter.pool.query(`
      CREATE TABLE jamaah_new (
        id_jamaah VARCHAR(16) PRIMARY KEY,
        nama VARCHAR(150) NOT NULL,
        tempat_tanggal_lahir VARCHAR(200) NOT NULL DEFAULT '',
        jenis_kelamin VARCHAR(20) NOT NULL,
        dapuan VARCHAR(150) NOT NULL DEFAULT '',
        id_dapuan INT NULL,
        id_kelompok INT NOT NULL,
        status_menikah VARCHAR(20) NOT NULL DEFAULT 'Belum',
        is_kepala_rumah_tangga TINYINT(1) NOT NULL DEFAULT 1,
        id_kepala_rumah_tangga VARCHAR(16) NULL,
        status_keluarga VARCHAR(50) NULL,
        CONSTRAINT fk_jamaah_kelompok FOREIGN KEY (id_kelompok) REFERENCES kelompok(id_kelompok) ON DELETE RESTRICT ON UPDATE CASCADE,
        CONSTRAINT fk_jamaah_dapuan FOREIGN KEY (id_dapuan) REFERENCES dapuan(id_dapuan) ON DELETE RESTRICT ON UPDATE CASCADE,
        CONSTRAINT fk_jamaah_krt FOREIGN KEY (id_kepala_rumah_tangga) REFERENCES jamaah_new(id_jamaah) ON DELETE RESTRICT ON UPDATE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    for (const r of rows) {
      const newId = idMap.get(String(r.id_jamaah));
      const newKrtId =
        r.id_kepala_rumah_tangga !== null && r.id_kepala_rumah_tangga !== undefined
          ? idMap.get(String(r.id_kepala_rumah_tangga)) || null
          : null;
      await adapter.pool.execute(
        `INSERT INTO jamaah_new
          (id_jamaah, nama, tempat_tanggal_lahir, jenis_kelamin, dapuan, id_dapuan, id_kelompok, status_menikah, is_kepala_rumah_tangga, id_kepala_rumah_tangga, status_keluarga)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          newId,
          r.nama,
          r.tempat_tanggal_lahir || '',
          r.jenis_kelamin,
          r.dapuan || '',
          r.id_dapuan !== null && r.id_dapuan !== undefined ? Number(r.id_dapuan) : null,
          Number(r.id_kelompok),
          r.status_menikah || 'Belum',
          Number(r.is_kepala_rumah_tangga),
          newKrtId,
          r.status_keluarga || null,
        ]
      );
    }

    await adapter.pool.query('DROP TABLE jamaah');
    await adapter.pool.query('RENAME TABLE jamaah_new TO jamaah');
  } finally {
    await adapter.pool.query('SET FOREIGN_KEY_CHECKS = 1');
  }
}

async function seedDefaultAdmin(db) {
  const countRow = await db.get('SELECT COUNT(*) AS total FROM users');
  if (Number(countRow.total) === 0) {
    const passwordHash = hashPassword('password');
    await db.execute(
      'INSERT INTO users (username, password, aktif, role) VALUES (?, ?, ?, ?)',
      ['admin', passwordHash, 1, 'admin']
    );
  }
}

async function createDatabase(options = {}) {
  const dbType = (options.dbType || process.env.DB_TYPE || 'sqlite').toLowerCase();

  let adapter;
  if (dbType === 'mysql') {
    adapter = new MysqlAdapter({
      host: options.host || process.env.DB_HOST || 'localhost',
      port: Number(options.port || process.env.DB_PORT || 3306),
      user: options.user || process.env.DB_USER || 'root',
      password: options.password ?? process.env.DB_PASSWORD ?? '',
      database: options.database || process.env.DB_NAME || 'database_bangsal_timur',
    });
  } else {
    const defaultPath = path.join(process.cwd(), 'data', 'bangsal-timur.db');
    const sqlitePath = options.sqlitePath || process.env.DB_SQLITE_PATH || defaultPath;
    adapter = new SqliteAdapter(sqlitePath);
  }

  await adapter.init();
  await seedDefaultAdmin(adapter);
  return adapter;
}

module.exports = {
  createDatabase,
  SqliteAdapter,
  MysqlAdapter,
  seedDefaultAdmin,
  resolveSqlJsWasmDir,
};
