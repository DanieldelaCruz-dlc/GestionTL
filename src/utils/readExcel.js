import * as XLSX from 'xlsx';

// Convierte una hoja de cálculo en JSON buscando automáticamente en qué fila están los encabezados reales
function sheetToCleanJson(worksheet) {
  // Leemos toda la hoja como matriz de filas (array de arrays)
  const rawRows = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });
  if (!rawRows || rawRows.length === 0) return [];

  // Buscamos cuál es la fila de encabezados (la primera fila que tenga al menos 3 celdas con texto relevante)
  let headerRowIndex = 0;
  for (let i = 0; i < Math.min(rawRows.length, 15); i++) {
    const rowStr = rawRows[i].map((cell) => String(cell || '').toUpperCase().trim()).join(' | ');
    if (
      rowStr.includes('COUNTRY') ||
      rowStr.includes('FINAL PRICE') ||
      rowStr.includes('STATUS') ||
      rowStr.includes('TEAMLEADER') ||
      rowStr.includes('ASESORES') ||
      rowStr.includes('ASESOR') ||
      rowStr.includes('PEROP1AM') ||
      rowStr.includes('META') ||
      rowStr.includes('FALTANTE') ||
      rowStr.includes('APV DIF')
    ) {
      headerRowIndex = i;
      break;
    }
  }

  const headers = rawRows[headerRowIndex].map((h, idx) => {
    const clean = String(h || '').trim();
    return clean || `COL_${idx}`;
  });

  const dataRows = rawRows.slice(headerRowIndex + 1);

  return dataRows
    .filter((row) => row.some((cell) => String(cell || '').trim() !== ''))
    .map((row) => {
      const obj = {};
      headers.forEach((header, idx) => {
        obj[header] = row[idx] !== undefined ? row[idx] : '';
      });
      return obj;
    });
}

// 1. Leer archivo Excel local (.xls, .xlsx, .csv)
export async function readExcel(file) {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[firstSheetName];
  return sheetToCleanJson(worksheet);
}

// 2. Extraer ID del documento desde el link de Google Sheets
export function extractSpreadsheetId(urlOrId) {
  if (!urlOrId) return '';
  const trimmed = urlOrId.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  return match ? match[1] : trimmed;
}

// 3. Descargar datos desde una pestaña de Google Sheets
// 3. Descargar datos desde una pestaña de Google Sheets (Sin caché para traer datos en tiempo real)
export async function fetchGoogleSheet(urlOrId, sheetName = '') {
  const spreadsheetId = extractSpreadsheetId(urlOrId);
  if (!spreadsheetId) {
    throw new Error('Ingresa un enlace válido de Google Sheets.');
  }

  let exportUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?tqx=out:csv`;
  if (sheetName && sheetName.trim() !== '') {
    exportUrl += `&sheet=${encodeURIComponent(sheetName.trim())}`;
  }

  // cache: 'no-store' obliga al navegador a consultar Google Sheets en tiempo real siempre
  const response = await fetch(exportUrl, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(
      `No se pudo leer la pestaña "${sheetName}". Verifica que el nombre de la pestaña coincida y el archivo sea público con enlace.`
    );
  }

  const csvText = await response.text();

  if (csvText.trim().startsWith('<!DOCTYPE html>') || csvText.includes('<html')) {
    throw new Error(
      'El Google Sheet está restringido. En Google Sheets haz clic en "Compartir" -> "Cualquier persona con el enlace (Lector)".'
    );
  }

  const workbook = XLSX.read(csvText, { type: 'string', raw: false });
  const firstSheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[firstSheetName];
  return sheetToCleanJson(worksheet);
}

// 4. Leer matriz cruda (sin encabezados) desde archivo local o Google Sheets
export async function readExcelRawMatrix(file) {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[firstSheetName];
  return XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });
}

export async function fetchGoogleSheetRawMatrix(urlOrId, sheetName = '') {
  const spreadsheetId = extractSpreadsheetId(urlOrId);
  if (!spreadsheetId) {
    throw new Error('Ingresa un enlace válido de Google Sheets.');
  }

  let exportUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?tqx=out:csv`;
  if (sheetName && sheetName.trim() !== '') {
    exportUrl += `&sheet=${encodeURIComponent(sheetName.trim())}`;
  }

  const response = await fetch(exportUrl, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(
      `No se pudo leer la pestaña "${sheetName}". Verifica que el nombre de la pestaña coincida y el archivo sea público con enlace.`
    );
  }

  const csvText = await response.text();
  if (csvText.trim().startsWith('<!DOCTYPE html>') || csvText.includes('<html')) {
    throw new Error(
      'El Google Sheet está restringido. En Google Sheets haz clic en "Compartir" -> "Cualquier persona con el enlace (Lector)".'
    );
  }

  const workbook = XLSX.read(csvText, { type: 'string', raw: true });
  const firstSheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[firstSheetName];
  return XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });
}

const BI_OP_CODE_REGEX = /(PEROP|CO-OPERATOR|PERHR)[A-Z0-9-]*-\d+/i;

function normalizeBiOperatorCode(rawCell) {
  const str = String(rawCell || '').replace(/\s+/g, '').trim().toUpperCase();
  if (!str) return '';
  const match = str.match(BI_OP_CODE_REGEX);
  if (!match) return '';
  let code = match[0].toUpperCase();
  if (code.startsWith('CO-OPERATOR-')) {
    const inner = code.slice('CO-OPERATOR-'.length);
    if (/^(PEROP|PERHR)[A-Z0-9]*-\d+$/i.test(inner)) {
      code = inner;
    }
  }
  return code;
}

function parseBiNumber(rawVal) {
  if (typeof rawVal === 'number') return Number.isFinite(rawVal) ? rawVal : 0;
  if (rawVal === null || rawVal === undefined) return 0;
  const str = String(rawVal).replace(/[$\s]/g, '').trim();
  if (!str || str === '-') return 0;

  let cleaned = str.replace(/[^\d.,-]/g, '');

  if (/,\d{1,2}$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (cleaned.includes(',') && cleaned.includes('.')) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (cleaned.includes(',')) {
    cleaned = cleaned.replace(',', '.');
  }

  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? num : 0;
}

function parseDurationSeconds(rawVal) {
  if (typeof rawVal === 'number' && rawVal > 0 && rawVal < 1) {
    return Math.round(rawVal * 86400);
  }
  const str = String(rawVal || '').trim();
  if (!str) return 0;
  const parts = str.split(':').map((p) => parseInt(p, 10));
  if (parts.some((n) => isNaN(n))) return 0;
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return 0;
}

function formatSecondsHMS(totalSec) {
  const clamped = Math.max(0, Math.round(totalSec));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatExactTimeText(rawVal) {
  if (typeof rawVal === 'number' && rawVal > 0 && rawVal < 1) {
    return formatSecondsHMS(Math.round(rawVal * 86400));
  }
  const str = String(rawVal ?? '').trim();
  if (!str || str === '-') return '00:00:00';
  return str;
}

function computeRemainingTime(rawTotalTime) {
  const totalSecs = parseDurationSeconds(rawTotalTime);
  const targetSecs = 8 * 3600;
  const remaining = Math.max(0, targetSecs - totalSecs);
  return formatSecondsHMS(remaining);
}

function detectBiBlockColumns(rawRows) {
  const maxCols = rawRows.reduce((max, r) => Math.max(max, r.length), 0);
  const counts = new Array(maxCols).fill(0);

  for (let r = 0; r < rawRows.length; r++) {
    const row = rawRows[r];
    for (let c = 0; c < row.length; c++) {
      if (BI_OP_CODE_REGEX.test(String(row[c] || ''))) {
        counts[c] += 1;
      }
    }
  }

  const candidateCols = [];
  for (let c = 0; c < counts.length; c++) {
    if (counts[c] > 0) {
      candidateCols.push({ col: c, count: counts[c] });
    }
  }

  // Agrupar columnas muy cercanas si hubiera ruido y quedarse con las 3 principales
  const blocks = [];
  for (const cand of candidateCols) {
    if (blocks.length === 0 || cand.col - blocks[blocks.length - 1].col >= 3) {
      blocks.push(cand);
    } else if (cand.count > blocks[blocks.length - 1].count) {
      blocks[blocks.length - 1] = cand;
    }
  }

  return blocks.slice(0, 3).map((b) => b.col);
}

// 5. Parsear los 3 bloques de BI pegados lado a lado en BD3_Resultados
export function parseBd3ResultsMatrix(rawRows) {
  if (!Array.isArray(rawRows) || rawRows.length === 0) return [];

  const [b1Col, b2Col, b3Col] = detectBiBlockColumns(rawRows);
  if (b1Col === undefined && b2Col === undefined && b3Col === undefined) {
    return [];
  }

  const blockMap = new Map();

  const ensureEntry = (code) => {
    if (!blockMap.has(code)) {
      blockMap.set(code, {
        usuario: code,
        time: '00:00:00',
        tiempoRestante: '08:00:00',
        save: '00:00:00',
        ventas: 0,
        reject: 0,
        trash: 0,
        check: 0,
      });
    }
    return blockMap.get(code);
  };

  // Bloque 1 (BI-844 Tiempo): +0 Operador, +1 TIME (HH:MM:SS), +6 SAVE (HH:MM:SS)
  if (b1Col !== undefined) {
    for (let r = 0; r < rawRows.length; r++) {
      const row = rawRows[r];
      const code = normalizeBiOperatorCode(row[b1Col]);
      if (!code) continue;
      const entry = ensureEntry(code);
      const rawTotalTime = row[b1Col + 1];
      entry.time = formatExactTimeText(rawTotalTime);
      entry.tiempoRestante = computeRemainingTime(rawTotalTime);
      entry.call = formatExactTimeText(row[b1Col + 5]);
      entry.save = formatExactTimeText(row[b1Col + 6]);
    }
  }

  // Bloque 2 (BI-97 Ventas): +0 Operador, +17 VENTAS (Approve), +19 REJECT, +21 TRASH
  if (b2Col !== undefined) {
    for (let r = 0; r < rawRows.length; r++) {
      const row = rawRows[r];
      const code = normalizeBiOperatorCode(row[b2Col]);
      if (!code) continue;
      const entry = ensureEntry(code);
      entry.ventas = parseBiNumber(row[b2Col + 17]);
      entry.reject = parseBiNumber(row[b2Col + 19]);
      entry.trash = parseBiNumber(row[b2Col + 21]);
    }
  }

  // Bloque 3 (BI-4 Check): +0 Operador, +14 CHECK (USD)
  if (b3Col !== undefined) {
    for (let r = 0; r < rawRows.length; r++) {
      const row = rawRows[r];
      const code = normalizeBiOperatorCode(row[b3Col]);
      if (!code) continue;
      const entry = ensureEntry(code);
      entry.check = parseBiNumber(row[b3Col + 14]);
    }
  }

  return Array.from(blockMap.values());
}

// 6. Normalización de fechas para DataFallos (DD/MM/YYYY, YYYY-MM-DD, serial Excel)
function parseFallosDate(rawDate) {
  if (typeof rawDate === 'number' && rawDate > 20000 && rawDate < 80000) {
    const utcDays = Math.floor(rawDate - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    const day = d.getUTCDate();
    const month = d.getUTCMonth() + 1;
    const year = d.getUTCFullYear();
    return {
      dateLabel: `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`,
      month,
      year,
    };
  }

  const str = String(rawDate ?? '').trim();
  if (!str) return { dateLabel: '-', month: null, year: null };

  // YYYY-MM-DD o YYYY/MM/DD
  let m = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) {
    const year = parseInt(m[1], 10);
    const month = parseInt(m[2], 10);
    const day = parseInt(m[3], 10);
    return {
      dateLabel: `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`,
      month,
      year,
    };
  }

  // DD/MM/YYYY o DD-MM-YYYY o DD/MM/YY
  m = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (m) {
    const day = parseInt(m[1], 10);
    const month = parseInt(m[2], 10);
    let year = parseInt(m[3], 10);
    if (year < 100) year += 2000;
    return {
      dateLabel: `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`,
      month,
      year,
    };
  }

  return { dateLabel: str, month: null, year: null };
}

function cleanFallosUser(rawVal) {
  const str = String(rawVal || '').replace(/\s+/g, '').trim().toUpperCase();
  if (!str || str === 'PEROP1AM' || str === 'USUARIO' || str === 'OPERADOR') return '';
  return normalizeBiOperatorCode(str) || str;
}

function cleanOrderId(rawVal) {
  return String(rawVal ?? '').replace(/[^\d]/g, '').trim();
}

// 7. Parsear pestaña DataFallos (3 bloques paralelos desde fila 5 en adelante, índice 4)
export function parseDataFallosMatrix(rawRows) {
  if (!Array.isArray(rawRows) || rawRows.length <= 4) return [];

  const records = [];

  for (let r = 4; r < rawRows.length; r++) {
    const row = rawRows[r] || [];

    // Bloque 1: Fallos de Gestión / Auditoría (Cols A:H, índices 0..7)
    const b1User = cleanFallosUser(row[1]);
    const b1OrderId = cleanOrderId(row[4]);
    const b1Tipo = String(row[5] || '').trim();
    const b1Detalle = String(row[6] || '').trim();
    const b1Explicacion = String(row[7] || '').trim();
    if (b1User || b1OrderId || b1Detalle) {
      const { dateLabel, month, year } = parseFallosDate(row[2]);
      records.push({
        id: `gestion_${r}`,
        categoria: 'gestion',
        categoriaLabel: 'Gestión / Auditoría',
        teamLeader: String(row[0] || '').trim(),
        usuario: b1User || 'SIN_USUARIO',
        fecha: dateLabel,
        month,
        year,
        asesor: String(row[3] || '').trim(),
        orderId: b1OrderId || String(row[4] || '').trim(),
        tipoFallo: b1Tipo || 'Auditoría',
        detalleFallo: b1Detalle,
        explicacion: b1Explicacion,
        estado: 'CON ERROR',
        isError: true,
      });
    }

    // Bloque 2: Fallos de Tipificación (Cols K:P, índices 10..15)
    const b2User = cleanFallosUser(row[14]);
    const b2OrderId = cleanOrderId(row[11]);
    const b2SubStatus = String(row[12] || '').trim();
    const b2Comentario = String(row[13] || '').trim();
    if (b2User || b2OrderId || b2SubStatus) {
      const { dateLabel, month, year } = parseFallosDate(row[15]);
      records.push({
        id: `tipificacion_${r}`,
        categoria: 'tipificacion',
        categoriaLabel: 'Tipificación',
        teamLeader: String(row[10] || '').trim(),
        usuario: b2User || 'SIN_USUARIO',
        fecha: dateLabel,
        month,
        year,
        asesor: '',
        orderId: b2OrderId || String(row[11] || '').trim(),
        tipoFallo: 'Tipificación',
        detalleFallo: b2SubStatus || 'Error de tipificación',
        explicacion: b2Comentario,
        estado: 'CON ERROR',
        isError: true,
      });
    }

    // Bloque 3: Fallos de Verificación (Cols S:W, índices 18..22)
    const b3User = cleanFallosUser(row[20]);
    const b3OrderId = cleanOrderId(row[19]);
    const b3Estado = String(row[21] || '').trim();
    const b3Obs = String(row[22] || '').trim();
    if (b3User || b3OrderId || b3Estado) {
      const { dateLabel, month, year } = parseFallosDate(row[18]);
      const estadoUpper = b3Estado.toUpperCase();
      const isError = !estadoUpper.includes('SIN ERROR');
      records.push({
        id: `verificacion_${r}`,
        categoria: 'verificacion',
        categoriaLabel: 'Verificación',
        teamLeader: '',
        usuario: b3User || 'SIN_USUARIO',
        fecha: dateLabel,
        month,
        year,
        asesor: '',
        orderId: b3OrderId || String(row[19] || '').trim(),
        tipoFallo: 'Verificación',
        detalleFallo: b3Estado || 'CON ERROR',
        explicacion: b3Obs,
        estado: b3Estado || 'CON ERROR',
        isError,
      });
    }
  }

  return records;
}

// 8. Parsear pestaña ParametrosAuditoria (Cols A:D)
export function parseParametrosAuditoriaMatrix(rawRows) {
  if (!Array.isArray(rawRows) || rawRows.length === 0) return [];

  const list = [];
  for (let r = 0; r < rawRows.length; r++) {
    const row = rawRows[r] || [];
    const gestion = String(row[0] || '').trim();
    const etapa = String(row[1] || '').trim();
    const detalleFallo = String(row[2] || '').trim();
    const explicacionFallo = String(row[3] || '').trim();

    if (!gestion && !etapa && !detalleFallo) continue;
    const headerCheck = gestion.toUpperCase();
    if (headerCheck === 'GESTION' || headerCheck === 'GESTIÓN') continue;

    list.push({
      id: `param_${r}`,
      gestion: gestion || 'GENERAL',
      etapa: etapa || 'GENERAL',
      detalleFallo,
      explicacionFallo,
    });
  }

  return list;
}