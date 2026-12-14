const SPANISH_MONTHS = {
  ene: 0,
  enero: 0,
  jan: 0,
  feb: 1,
  febrero: 1,
  mar: 2,
  marzo: 2,
  abr: 3,
  abril: 3,
  apr: 3,
  may: 4,
  mayo: 4,
  jun: 5,
  junio: 5,
  jul: 6,
  julio: 6,
  ago: 7,
  agosto: 7,
  aug: 7,
  sep: 8,
  sept: 8,
  set: 8,
  septiembre: 8,
  setiembre: 8,
  oct: 9,
  octubre: 9,
  nov: 10,
  noviembre: 10,
  dic: 11,
  diciembre: 11,
  dec: 11,
};

const MONTH_ABBR_ES = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

function buildResult(day, monthZeroBased, year) {
  if (
    !Number.isInteger(day) ||
    !Number.isInteger(monthZeroBased) ||
    !Number.isInteger(year) ||
    monthZeroBased < 0 ||
    monthZeroBased > 11 ||
    day < 1 ||
    day > 31 ||
    year < 1990 ||
    year > 2100
  ) {
    return null;
  }

  const ts = Date.UTC(year, monthZeroBased, day);
  const check = new Date(ts);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== monthZeroBased ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  const dd = String(day).padStart(2, '0');
  const monAbbr = MONTH_ABBR_ES[monthZeroBased];

  return {
    day,
    month: monthZeroBased, // 0..11
    year,
    timestamp: ts,
    formatted: `${dd} ${monAbbr} ${year}`,
  };
}

/**
 * Parsea fechas provenientes de Google Sheets / Excel en español o ISO:
 * - Serial Excel/Sheets (ej. 46366)
 * - YYYY-MM-DD (ej. 2026-12-10)
 * - DD/MM/YYYY o D/M/YYYY (ej. 10/12/2026)
 * - D-mes-YYYY, D-mes, dom 6 - dic (ej. 4-dic-2026, 30-nov, dom 6 - dic)
 * Devuelve { day, month (0..11), year, timestamp, formatted ('DD/MM/YYYY') } o null si es inválida.
 */
export function parseErrorDate(rawDate) {
  if (rawDate === null || rawDate === undefined || rawDate === '') return null;

  // 1. Número serial de Excel / Google Sheets
  if (typeof rawDate === 'number' || /^\d{5}(\.\d+)?$/.test(String(rawDate).trim())) {
    const num = Number(rawDate);
    if (num > 20000 && num < 80000) {
      const utcDays = Math.floor(num - 25569);
      const d = new Date(utcDays * 86400 * 1000);
      return buildResult(d.getUTCDate(), d.getUTCMonth(), d.getUTCFullYear());
    }
  }

  const str = String(rawDate).trim();
  if (!str || str === '-') return null;

  // 2. YYYY-MM-DD o YYYY/MM/DD
  let m = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:\s|$)/);
  if (m) {
    return buildResult(parseInt(m[3], 10), parseInt(m[2], 10) - 1, parseInt(m[1], 10));
  }

  // 3. DD/MM/YYYY o D/M/YYYY o DD-MM-YYYY
  m = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})(?:\s|$)/);
  if (m) {
    let yr = parseInt(m[3], 10);
    if (yr < 100) yr += 2000;
    return buildResult(parseInt(m[1], 10), parseInt(m[2], 10) - 1, yr);
  }

  // 4. Formatos con mes en español (ej. "4-dic-2026", "30-nov", "dom 6 - dic")
  const norm = str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

  m = norm.match(/(?:^|\b)(\d{1,2})\s*[-/\s]+\s*([a-z]{3,10})(?:\s*[-/\s]+\s*(\d{2,4}))?(?:\b|$)/);
  if (m) {
    const day = parseInt(m[1], 10);
    const monthKey = m[2].replace(/[^a-z]/g, '');
    const monthIdx =
      SPANISH_MONTHS[monthKey] !== undefined
        ? SPANISH_MONTHS[monthKey]
        : SPANISH_MONTHS[monthKey.slice(0, 3)];

    if (monthIdx !== undefined) {
      let year = m[3] ? parseInt(m[3], 10) : new Date().getFullYear();
      if (year < 100) year += 2000;
      return buildResult(day, monthIdx, year);
    }
  }

  return null;
}
