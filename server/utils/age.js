const MONTH_MAP = {
  januari: 1,
  jan: 1,
  january: 1,
  februari: 2,
  feb: 2,
  pebruari: 2,
  peb: 2,
  february: 2,
  maret: 3,
  mar: 3,
  march: 3,
  april: 4,
  apr: 4,
  mei: 5,
  may: 5,
  juni: 6,
  jun: 6,
  june: 6,
  juli: 7,
  jul: 7,
  july: 7,
  agustus: 8,
  agu: 8,
  ags: 8,
  aug: 8,
  august: 8,
  september: 9,
  sep: 9,
  sept: 9,
  oktober: 10,
  okt: 10,
  oct: 10,
  october: 10,
  november: 11,
  nov: 11,
  nop: 11,
  desember: 12,
  des: 12,
  dec: 12,
  december: 12,
};

function isValidCalendarDate(year, month, day, referenceDate) {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  if (year < 1900 || year > referenceDate.getFullYear()) return false;
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) {
    return false;
  }
  return d.getTime() <= referenceDate.getTime();
}

function parseBirthDate(ttl, referenceDate = new Date()) {
  const text = String(ttl || '').trim();
  if (!text) return null;

  // 1. YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = text.match(/\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    return isValidCalendarDate(year, month, day, referenceDate)
      ? { year, month, day }
      : null;
  }

  // 2. DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = text.match(/\b(\d{1,2})[-/](\d{1,2})[-/](\d{4})\b/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    return isValidCalendarDate(year, month, day, referenceDate)
      ? { year, month, day }
      : null;
  }

  // 3. DD NamaBulan YYYY (Indonesia / Inggris)
  const monthNamesPattern = Object.keys(MONTH_MAP).join('|');
  const namedRegex = new RegExp(
    `\\b(\\d{1,2})\\s+(${monthNamesPattern})\\s+(\\d{4})\\b`,
    'i'
  );
  const namedMatch = text.match(namedRegex);
  if (namedMatch) {
    const day = Number(namedMatch[1]);
    const month = MONTH_MAP[namedMatch[2].toLowerCase()];
    const year = Number(namedMatch[3]);
    return month && isValidCalendarDate(year, month, day, referenceDate)
      ? { year, month, day }
      : null;
  }

  // 4. Fallback standalone year YYYY
  const yearMatch = text.match(/\b(19\d{2}|20\d{2})\b/);
  if (yearMatch) {
    const year = Number(yearMatch[1]);
    if (isValidCalendarDate(year, 1, 1, referenceDate)) {
      return { year, month: 1, day: 1 };
    }
  }

  return null;
}

function calculateAgeFromTtl(ttl, referenceDate = new Date()) {
  const birth = parseBirthDate(ttl, referenceDate);
  if (!birth) return null;

  const refYear = referenceDate.getFullYear();
  const refMonth = referenceDate.getMonth() + 1;
  const refDay = referenceDate.getDate();

  let age = refYear - birth.year;
  if (refMonth < birth.month || (refMonth === birth.month && refDay < birth.day)) {
    age -= 1;
  }
  return age >= 0 ? age : null;
}

module.exports = {
  MONTH_MAP,
  parseBirthDate,
  calculateAgeFromTtl,
};
