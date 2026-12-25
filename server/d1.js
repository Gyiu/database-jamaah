const { hashPassword } = require('./auth');

const SCHEMA_STATEMENTS = [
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

function sanitizeParams(params = []) {
  return params.map((val) => {
    if (val === undefined) return null;
    if (typeof val === 'boolean') return val ? 1 : 0;
    return val;
  });
}

class D1Adapter {
  constructor(getBinding) {
    this.type = 'd1';
    this.getBinding = typeof getBinding === 'function' ? getBinding : () => getBinding;
    this._initializedFor = null;
    this._initPromise = null;
  }

  _db() {
    const binding = this.getBinding();
    if (!binding) {
      throw new Error('Binding Cloudflare D1 (env.DB) belum tersedia.');
    }
    return binding;
  }

  async ensureInitialized() {
    const binding = this._db();
    if (this._initializedFor === binding) {
      return;
    }
    if (!this._initPromise) {
      this._initPromise = (async () => {
        await binding.batch(SCHEMA_STATEMENTS.map((sql) => binding.prepare(sql)));
        const countRow = await binding.prepare('SELECT COUNT(*) AS total FROM users').first();
        if (!countRow || Number(countRow.total) === 0) {
          const passwordHash = hashPassword('password');
          await binding
            .prepare('INSERT INTO users (username, password, aktif, role) VALUES (?, ?, ?, ?)')
            .bind('admin', passwordHash, 1, 'admin')
            .run();
        }
        this._initializedFor = binding;
      })().catch((err) => {
        this._initPromise = null;
        throw err;
      });
    }
    await this._initPromise;
  }

  async init() {
    await this.ensureInitialized();
  }

  async query(sql, params = []) {
    await this.ensureInitialized();
    const res = await this._db()
      .prepare(sql)
      .bind(...sanitizeParams(params))
      .all();
    return res.results || [];
  }

  async get(sql, params = []) {
    await this.ensureInitialized();
    const row = await this._db()
      .prepare(sql)
      .bind(...sanitizeParams(params))
      .first();
    return row ?? null;
  }

  async execute(sql, params = []) {
    await this.ensureInitialized();
    const res = await this._db()
      .prepare(sql)
      .bind(...sanitizeParams(params))
      .run();
    return {
      insertId: res.meta?.last_row_id ?? 0,
      affectedRows: res.meta?.changes ?? 0,
    };
  }

  async transaction(fn) {
    // D1 executes sequential RPC statements without interactive BEGIN/COMMIT transactions.
    await this.ensureInitialized();
    return fn(this);
  }

  async close() {
    // D1 managed by Cloudflare runtime; nothing to close.
  }
}

module.exports = {
  D1Adapter,
  SCHEMA_STATEMENTS,
  sanitizeParams,
};
