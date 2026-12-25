const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { D1Adapter, sanitizeParams, SCHEMA_STATEMENTS } = require('../../server/d1');

function createMockD1() {
  const executed = [];
  const rowsBySql = new Map();

  function makeStmt(sql, bound = []) {
    return {
      bind(...args) {
        return makeStmt(sql, args);
      },
      async first() {
        executed.push({ op: 'first', sql, bound });
        if (sql.includes('COUNT(*) AS total FROM users')) {
          return { total: 0 };
        }
        return rowsBySql.get(sql) ?? null;
      },
      async all() {
        executed.push({ op: 'all', sql, bound });
        return { results: rowsBySql.get(sql) || [{ id_daerah: 1, nama: 'Bangsal Timur' }] };
      },
      async run() {
        executed.push({ op: 'run', sql, bound });
        return { success: true, meta: { last_row_id: 42, changes: 1 } };
      },
    };
  }

  return {
    executed,
    rowsBySql,
    prepare(sql) {
      return makeStmt(sql, []);
    },
    async batch(stmts) {
      executed.push({ op: 'batch', count: stmts.length });
      return stmts.map(() => ({ success: true, results: [], meta: {} }));
    },
  };
}

describe('server/d1.js', () => {
  it('sanitizeParams mengubah undefined menjadi null dan boolean menjadi 1/0', () => {
    assert.deepStrictEqual(sanitizeParams([undefined, true, false, 'abc', 123, null]), [
      null,
      1,
      0,
      'abc',
      123,
      null,
    ]);
  });

  it('D1Adapter menjalankan inisialisasi schema batch, seed admin default, query, get, execute, dan transaction', async () => {
    const mockD1 = createMockD1();
    const adapter = new D1Adapter(() => mockD1);
    assert.strictEqual(adapter.type, 'd1');

    const rows = await adapter.query('SELECT * FROM daerah WHERE id_daerah = ?', [undefined]);
    assert.deepStrictEqual(rows, [{ id_daerah: 1, nama: 'Bangsal Timur' }]);

    // Schema batch + seed admin hanya dijalankan sekali
    const batchCalls = mockD1.executed.filter((e) => e.op === 'batch');
    assert.strictEqual(batchCalls.length, 1);
    assert.strictEqual(batchCalls[0].count, SCHEMA_STATEMENTS.length);
    assert.ok(
      mockD1.executed.some(
        (e) => e.op === 'run' && e.sql.includes('INSERT INTO users') && e.bound[0] === 'admin'
      )
    );

    // Parameter undefined tersanitasi menjadi null
    const selectCall = mockD1.executed.find((e) => e.op === 'all');
    assert.deepStrictEqual(selectCall.bound, [null]);

    const missing = await adapter.get('SELECT * FROM daerah WHERE id_daerah = ?', [999]);
    assert.strictEqual(missing, null);

    const execRes = await adapter.execute('INSERT INTO daerah (nama) VALUES (?)', ['Baru']);
    assert.deepStrictEqual(execRes, { insertId: 42, affectedRows: 1 });

    const txRes = await adapter.transaction(async (tx) => {
      return tx.execute('UPDATE daerah SET nama = ? WHERE id_daerah = ?', ['Ubah', 42]);
    });
    assert.deepStrictEqual(txRes, { insertId: 42, affectedRows: 1 });
    assert.strictEqual(mockD1.executed.filter((e) => e.op === 'batch').length, 1);
  });

  it('D1Adapter melempar error jelas jika binding env.DB tidak tersedia', async () => {
    const adapter = new D1Adapter(() => null);
    await assert.rejects(() => adapter.query('SELECT 1'), /Binding Cloudflare D1/);
  });
});
