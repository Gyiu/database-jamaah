const crypto = require('crypto');

function formatTwoDigits(value) {
  const num = Math.abs(Number(value) || 0) % 100;
  return String(Math.floor(num)).padStart(2, '0');
}

function formatDateYYMMDD(date = new Date()) {
  const yy = String(date.getFullYear()).slice(-2);
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yy}${mm}${dd}`;
}

function buildJamaahIdCandidate({ id_daerah, id_desa, id_kelompok }, date = new Date()) {
  const dd = formatTwoDigits(id_daerah);
  const ds = formatTwoDigits(id_desa);
  const kl = formatTwoDigits(id_kelompok);
  const yymmdd = formatDateYYMMDD(date);
  const rand = String(crypto.randomInt(0, 10000)).padStart(4, '0');
  return `${dd}${ds}${kl}${yymmdd}${rand}`;
}

async function generateUniqueJamaahId(
  runner,
  { id_daerah, id_desa, id_kelompok },
  { date = new Date(), usedSet = null } = {}
) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const candidate = buildJamaahIdCandidate({ id_daerah, id_desa, id_kelompok }, date);
    if (usedSet && usedSet.has(candidate)) {
      continue;
    }
    if (runner) {
      const existing = await runner.get('SELECT id_jamaah FROM jamaah WHERE id_jamaah = ?', [
        candidate,
      ]);
      if (existing) {
        continue;
      }
    }
    if (usedSet) {
      usedSet.add(candidate);
    }
    return candidate;
  }
  throw new Error('Gagal menghasilkan ID jamaah 16 digit yang unik.');
}

module.exports = {
  formatTwoDigits,
  formatDateYYMMDD,
  buildJamaahIdCandidate,
  generateUniqueJamaahId,
};
