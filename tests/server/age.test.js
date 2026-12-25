const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { parseBirthDate, calculateAgeFromTtl } = require('../../server/utils/age');

describe('server/utils/age.js', () => {
  const ref = new Date(2026, 11, 14); // 14 Desember 2026

  it('parseBirthDate mengenali format ISO, DD-MM-YYYY, nama bulan Indonesia, dan tahun saja', () => {
    assert.deepStrictEqual(parseBirthDate('Mojokerto, 1995-05-10', ref), {
      year: 1995,
      month: 5,
      day: 10,
    });
    assert.deepStrictEqual(parseBirthDate('Surabaya, 15/08/2010', ref), {
      year: 2010,
      month: 8,
      day: 15,
    });
    assert.deepStrictEqual(parseBirthDate('Mojokerto, 10 Mei 2022', ref), {
      year: 2022,
      month: 5,
      day: 10,
    });
    assert.deepStrictEqual(parseBirthDate('Jakarta, 20 Agu 2014', ref), {
      year: 2014,
      month: 8,
      day: 20,
    });
    assert.deepStrictEqual(parseBirthDate('Bandung, 2008', ref), {
      year: 2008,
      month: 1,
      day: 1,
    });
  });

  it('parseBirthDate mengembalikan null untuk input kosong, tidak valid, atau tanggal masa depan', () => {
    assert.strictEqual(parseBirthDate('', ref), null);
    assert.strictEqual(parseBirthDate('Mojokerto', ref), null);
    assert.strictEqual(parseBirthDate('31 Februari 2020', ref), null);
    assert.strictEqual(parseBirthDate('2027-01-01', ref), null);
  });

  it('calculateAgeFromTtl menghitung usia akurat berdasarkan tanggal referensi', () => {
    // 14 Des 2026 vs 10 Mei 2022 -> 4 tahun (caberawit)
    assert.strictEqual(calculateAgeFromTtl('Mojokerto, 10 Mei 2022', ref), 4);
    // 14 Des 2026 vs 20 Des 2022 -> belum ulang tahun ke-4 -> 3 tahun
    assert.strictEqual(calculateAgeFromTtl('Mojokerto, 20 Desember 2022', ref), 3);
    // 14 Des 2026 vs 14 Des 2014 -> tepat 12 tahun (remaja)
    assert.strictEqual(calculateAgeFromTtl('Surabaya, 14 Desember 2014', ref), 12);
    // 14 Des 2026 vs 10 Jan 2008 -> 18 tahun (usia nikah)
    assert.strictEqual(calculateAgeFromTtl('Bandung, 10 Januari 2008', ref), 18);
  });
});
