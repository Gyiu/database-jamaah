const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  formatTwoDigits,
  formatDateYYMMDD,
  buildJamaahIdCandidate,
  generateUniqueJamaahId,
} = require('../../server/utils/jamaahId');

describe('server/utils/jamaahId.js', () => {
  it('formatTwoDigits memformat angka menjadi tepat 2 digit dengan zero-padding', () => {
    assert.strictEqual(formatTwoDigits(0), '00');
    assert.strictEqual(formatTwoDigits(1), '01');
    assert.strictEqual(formatTwoDigits(9), '09');
    assert.strictEqual(formatTwoDigits(24), '24');
    assert.strictEqual(formatTwoDigits(105), '05');
    assert.strictEqual(formatTwoDigits(-7), '07');
  });

  it('formatDateYYMMDD memformat tanggal ke YYMMDD 6 digit', () => {
    const dt = new Date(2026, 11, 14);
    assert.strictEqual(formatDateYYMMDD(dt), '261214');

    const jan = new Date(2026, 0, 5);
    assert.strictEqual(formatDateYYMMDD(jan), '260105');
  });

  it('buildJamaahIdCandidate menghasilkan ID 16 digit sesuai format DD+DS+KL+YYMMDD+RRRR', () => {
    const dt = new Date(2026, 11, 14);
    const id = buildJamaahIdCandidate({ id_daerah: 1, id_desa: 2, id_kelompok: 3 }, dt);
    assert.strictEqual(typeof id, 'string');
    assert.match(id, /^010203261214\d{4}$/);
    assert.strictEqual(id.length, 16);
  });

  it('generateUniqueJamaahId menghindari duplikat di usedSet maupun database', async () => {
    const dt = new Date(2026, 11, 14);
    const existingSet = new Set();
    let checks = 0;

    const fakeRunner = {
      async get(_sql, [candidate]) {
        checks += 1;
        // Simulasikan 2 kali tabrakan DB pertama lalu unik
        if (checks <= 2) {
          return { id_jamaah: candidate };
        }
        return null;
      },
    };

    const id1 = await generateUniqueJamaahId(
      fakeRunner,
      { id_daerah: 5, id_desa: 12, id_kelompok: 9 },
      { date: dt, usedSet: existingSet }
    );
    assert.match(id1, /^051209261214\d{4}$/);
    assert.strictEqual(checks, 3);
    assert.ok(existingSet.has(id1));

    const id2 = await generateUniqueJamaahId(
      fakeRunner,
      { id_daerah: 5, id_desa: 12, id_kelompok: 9 },
      { date: dt, usedSet: existingSet }
    );
    assert.notStrictEqual(id1, id2);
    assert.ok(existingSet.has(id2));
  });

  it('generateUniqueJamaahId melempar error jika gagal mendapat ID unik setelah batas percobaan', async () => {
    const alwaysExistsRunner = {
      async get(_sql, [candidate]) {
        return { id_jamaah: candidate };
      },
    };

    await assert.rejects(
      async () =>
        generateUniqueJamaahId(alwaysExistsRunner, { id_daerah: 1, id_desa: 1, id_kelompok: 1 }),
      /Gagal menghasilkan ID jamaah 16 digit/
    );
  });
});
