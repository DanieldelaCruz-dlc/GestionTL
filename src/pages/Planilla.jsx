import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarCheck,
  CheckSquare,
  Send,
  ExternalLink,
  Save,
  Search,
  Crown,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  CalendarDays,
  Clock,
  ShieldAlert,
  Upload,
  Copy,
  Check,
  ClipboardPaste,
  Database,
  Globe,
  X,
  Activity,
} from 'lucide-react';
import { supabase } from '../utils/supabaseClient';
import { usePersistedState } from '../hooks/usePersistedState';
import { readExcelRawMatrix } from '../utils/readExcel';

const GOOGLE_FORM_BASE =
  'https://docs.google.com/forms/d/e/1FAIpQLSc1fWL6jhC9ueh4Q0sN6Ld_qXqeUsbNo4QeXNljZsdahdIscg';

const extractOperatorNumericId = (code) =>
  String(code || '').trim().match(/(\d+)$/)?.[1] || '';

function formatIsoToDisplayDate(iso) {
  const match = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return String(iso || '');
  return `${match[3]}/${match[2]}/${match[1]}`;
}

const PLANILLA_STATUS_OPTIONS = [
  '',
  '9',
  '8',
  '7',
  '6',
  '5',
  '4',
  '3',
  '2',
  '1',
  'OFF',
  'Fa',
  'DM',
  'VA',
  'LM',
  'Fe',
  'S',
];

const VALID_CAMPAIGNS = [
  'PERU',
  'CHILE',
  'MEXICO',
  'PSMEXICO',
  'ECUADOR',
  'URUGUAY',
  'COLOMBIA',
  'PARAGUAY',
  'COSTA RICA',
];

const VALID_HORARIOS = [
  '07:00-16:00',
  '09:00-18:00',
  '10:00-19:00',
  '12:00-21:00',
  '13:00-22:00',
  '15:00-00:00',
  '17:00-21:00',
  '22:00-07:00',
];

const WEEKDAYS_UPPER = [
  'DOMINGO',
  'LUNES',
  'MARTES',
  'MIERCOLES',
  'JUEVES',
  'VIERNES',
  'SABADO',
];

const DAYS_01_31 = Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0'));

function getPeruIsoDate(offsetDays = 0) {
  const now = new Date();
  const target = new Date(now.getTime() + offsetDays * 86400 * 1000);
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Lima',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(target);
  } catch {
    const y = target.getFullYear();
    const m = String(target.getMonth() + 1).padStart(2, '0');
    const d = String(target.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
}

function getWeekdayUpperFromIso(isoDate) {
  const parts = String(isoDate || '').split('-').map((n) => parseInt(n, 10));
  if (parts.length !== 3 || parts.some((n) => isNaN(n))) return '';
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return WEEKDAYS_UPPER[dt.getUTCDay()] || '';
}

function normalizeText(val) {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
}

function parseTimeToMinutes(timeStr) {
  const str = String(timeStr || '').trim();
  if (!str || str === '-') return 0;
  const parts = str.split(':').map((n) => parseInt(n, 10));
  if (parts.length < 2 || parts.some((n) => isNaN(n))) return 0;
  return (parts[0] || 0) * 60 + (parts[1] || 0);
}

function formatMinutesToHHMM(totalMin) {
  const safe = Math.max(0, Math.floor(totalMin || 0));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function computePlanillaSuggestion({
  hrMinutes,
  additionalMinutes,
  additionalReason,
  descanso,
  workDate,
}) {
  const totalMinutos = (Number(hrMinutes) || 0) + (Number(additionalMinutes) || 0);
  let suggestedHours = '';

  if (totalMinutos > 0) {
    const conBreak = totalMinutos >= 300 ? totalMinutos + 60 : totalMinutos;
    if (conBreak >= 525) {
      suggestedHours = '9';
    } else {
      suggestedHours = String(Math.floor(conBreak / 60));
    }
  } else {
    const dayName = getWeekdayUpperFromIso(workDate);
    if (dayName && normalizeText(descanso) === normalizeText(dayName)) {
      suggestedHours = 'OFF';
    }
  }

  const suggestedObs =
    Number(additionalMinutes) > 0
      ? `Se le adiciona ${additionalMinutes} min de ${additionalReason || 'Tiempo adicional'}.`
      : '';

  return { suggestedHours, suggestedObs };
}

function getDayCellBadgeStyle(rawVal) {
  const val = String(rawVal || '').trim();
  const upper = val.toUpperCase();
  if (!val || val === '-') {
    return { bg: 'transparent', color: 'var(--text-muted)', border: '1px solid transparent' };
  }
  if (upper === '9' || upper === '8') {
    return {
      bg: 'var(--badge-green-bg)',
      color: 'var(--badge-green-text)',
      border: '1px solid rgba(16, 185, 129, 0.25)',
    };
  }
  if (/^[1-7]$/.test(upper)) {
    return {
      bg: 'var(--badge-amber-bg)',
      color: 'var(--badge-amber-text)',
      border: '1px solid rgba(245, 158, 11, 0.25)',
    };
  }
  if (upper === 'OFF') {
    return {
      bg: 'rgba(148, 163, 184, 0.16)',
      color: 'var(--text-secondary)',
      border: '1px solid rgba(148, 163, 184, 0.28)',
    };
  }
  if (upper === 'FA') {
    return {
      bg: 'var(--badge-red-bg)',
      color: 'var(--badge-red-text)',
      border: '1px solid rgba(244, 63, 94, 0.35)',
    };
  }
  // DM, VA, LM, Fe, S
  return {
    bg: 'rgba(99, 102, 241, 0.18)',
    color: '#818CF8',
    border: '1px solid rgba(99, 102, 241, 0.32)',
  };
}

function summarizeDays(daysObj = {}) {
  let workedDays = 0;
  let totalHours = 0;
  let offDays = 0;
  let absences = 0;
  let permits = 0;

  DAYS_01_31.forEach((d) => {
    const val = String(daysObj[d] || '').trim();
    if (!val) return;
    const upper = val.toUpperCase();
    if (/^\d+(\.\d+)?$/.test(upper)) {
      const n = parseFloat(upper);
      if (n > 0) {
        workedDays += 1;
        totalHours += n;
      }
    } else if (upper === 'OFF') {
      offDays += 1;
    } else if (upper === 'FA') {
      absences += 1;
    } else if (['DM', 'VA', 'LM', 'FE', 'S'].includes(upper)) {
      permits += 1;
    }
  });

  return { workedDays, totalHours, offDays, absences, permits };
}

const GROUP_TIME_REASONS = [
  'Falla técnica',
  'Feedback',
  'Reunión',
  'Capacitación',
  'Otro',
];

function extractOperatorDigits(code) {
  const str = String(code || '').trim();
  const match = str.match(/(\d+)$/);
  return match ? match[1] : '';
}

function buildDirectSubmitUrl(row, workDate) {
  const digitsOnly = extractOperatorDigits(row.operatorCode);
  const params = new URLSearchParams({
    usp: 'pp_url',
    'entry.808678484': String(row.teamLeader || '').trim(),
    'entry.582539325': digitsOnly,
    'entry.1197529582': String(workDate || '').trim(),
    'entry.1373616438': String(row.campaign || '').trim().toUpperCase(),
    'entry.1850882939': String(row.hoursSent || '').trim(),
    'entry.2092518052': String(row.heHours ?? '0').trim(),
    'entry.1564270574': String(row.horario || '').trim(),
    'entry.1988132588': String(row.observation || '').trim(),
  });
  return `${GOOGLE_FORM_BASE}/formResponse?${params.toString()}`;
}

function buildPrefilledFormUrl(row, workDate) {
  const digitsOnly = extractOperatorDigits(row.operatorCode);
  const params = new URLSearchParams({
    usp: 'pp_url',
    'entry.808678484': row.teamLeader || '',
    'entry.582539325': digitsOnly,
    'entry.1197529582': workDate,
    'entry.1373616438': String(row.campaign || '').toUpperCase(),
    'entry.1850882939': row.hoursSent || '',
    'entry.2092518052': String(row.heHours ?? '0'),
    'entry.1564270574': String(row.horario || '').trim(),
    'entry.1988132588': row.observation || '',
  });
  return `${GOOGLE_FORM_BASE}/viewform?${params.toString()}`;
}

const MONTHS_ES_FULL = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const HOURS_OP_REGEX = /(PEROP|CO-OPERATOR|VE-OPERATOR|PERHR)[A-Z0-9-]*-\d+/i;

function normalizeHoursOpCode(rawCell) {
  const str = String(rawCell || '').replace(/\s+/g, '').trim().toUpperCase();
  const match = str.match(HOURS_OP_REGEX);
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

function parseHoursCellToHMS(rawVal) {
  if (typeof rawVal === 'number' && rawVal > 0 && rawVal < 1) {
    const totalSec = Math.round(rawVal * 86400);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  const str = String(rawVal ?? '').trim();
  if (!str || str === '-' || str === '0') return '';
  const match = str.match(/^(\d{1,3}):(\d{1,2})(?::(\d{1,2}))?$/);
  if (!match) return '';
  const h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  const s = match[3] !== undefined ? parseInt(match[3], 10) : 0;
  if (h === 0 && m === 0 && s === 0) return '';
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatHMSToHHMM(hms) {
  const str = String(hms || '').trim();
  if (!str) return '';
  const parts = str.split(':');
  if (parts.length < 2) return str;
  return `${String(parts[0]).padStart(2, '0')}:${String(parts[1]).padStart(2, '0')}`;
}

const BI_2WCALL_URL = 'https://bi.2wcall.com/l/66';
const CC_PERU_HOURS_URL =
  'https://docs.google.com/spreadsheets/d/1-DN5tE-GyolCxlpdwuvlYkW2MTZH6fBOBbQICdlVHAk/edit?pli=1&gid=1773910772#gid=1773910772';
const RUSIA_OPS_STORAGE_KEY = 'gtl_rusia_operators_list';

function buildIsoDateRange(startIso, endIso) {
  if (!startIso && !endIso) return [];
  let s = startIso || endIso;
  let e = endIso || startIso;
  if (s > e) {
    const tmp = s;
    s = e;
    e = tmp;
  }
  const m1 = String(s).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const m2 = String(e).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m1 || !m2) return [s];

  const cur = new Date(Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]), 12));
  const end = new Date(Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]), 12));
  const dates = [];
  let guard = 0;
  while (cur <= end && guard < 120) {
    const y = cur.getUTCFullYear();
    const m = String(cur.getUTCMonth() + 1).padStart(2, '0');
    const d = String(cur.getUTCDate()).padStart(2, '0');
    dates.push(`${y}-${m}-${d}`);
    cur.setUTCDate(cur.getUTCDate() + 1);
    guard += 1;
  }
  return dates;
}

function formatIsoShortDM(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return String(iso || '');
  return `${m[3]}/${m[2]}`;
}

function cleanBiTimeValue(rawVal) {
  if (typeof rawVal === 'number' && rawVal > 0 && rawVal < 1) {
    const totalSec = Math.round(rawVal * 86400);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  const str = String(rawVal ?? '').trim();
  if (!str || str === '-' || str === '0') return '';
  const match = str.match(/^(\d{1,3}):(\d{1,2})(?::(\d{1,2}))?$/);
  if (!match) return '';
  const h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  const s = match[3] !== undefined ? parseInt(match[3], 10) : 0;
  if (h === 0 && m === 0 && s === 0) return '';
  return match[3] !== undefined
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${h}:${String(m).padStart(2, '0')}`;
}

function cleanBiCallsValue(rawVal) {
  if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
    return rawVal > 0 ? String(Math.round(rawVal)) : '';
  }
  const str = String(rawVal ?? '').trim();
  if (!str || str === '-' || str === '0') return '';
  const digits = str.replace(/[,\s.]/g, '');
  if (!/^\d+$/.test(digits)) return '';
  const num = parseInt(digits, 10);
  return num > 0 ? String(num) : '';
}

function parseBiBdhMetrics(rawRows, defaultDate) {
  const byDate = {};
  const datesSet = new Set();
  const opsSet = new Set();
  const supabaseMap = new Map();
  const supabaseHoursOnlyMap = new Map();
  let recordsCount = 0;

  if (!rawRows || rawRows.length === 0) {
    return {
      byDate,
      dates: [],
      operatorsCount: 0,
      recordsCount: 0,
      supabaseRecords: [],
      supabaseHoursOnlyRecords: [],
    };
  }

  let currentDate = defaultDate || '';

  for (let r = 0; r < rawRows.length; r++) {
    const row = rawRows[r];
    if (!Array.isArray(row) || row.length === 0) continue;

    // Detectar fila de fecha YYYY-MM-DD
    for (let c = 0; c < row.length; c++) {
      const dateMatch = String(row[c] || '').match(/\b(20\d{2}-\d{2}-\d{2})\b/);
      if (dateMatch) {
        currentDate = dateMatch[1];
        break;
      }
    }

    // Buscar columna del código de operador
    let opCol = -1;
    let opCode = '';
    for (let c = 0; c < Math.min(row.length, 4); c++) {
      const code = normalizeHoursOpCode(row[c]);
      if (code) {
        opCol = c;
        opCode = code;
        break;
      }
    }
    if (!opCode || !currentDate) continue;

    const hours = cleanBiTimeValue(row[opCol + 1]);
    const calls = cleanBiCallsValue(row[opCol + 2]);
    const save = cleanBiTimeValue(row[opCol + 6]);

    // Si la fila no trae ninguna de las 3 métricas, ignorarla
    if (!hours && !calls && !save) continue;

    if (!byDate[currentDate]) byDate[currentDate] = {};
    byDate[currentDate][opCode] = { hours, calls, save };
    datesSet.add(currentDate);
    opsSet.add(opCode);
    recordsCount += 1;

    const hms = parseHoursCellToHMS(hours);
    const saveHms = parseHoursCellToHMS(save);
    const callsInt = calls ? parseInt(calls, 10) : null;

    supabaseMap.set(`${opCode}__${currentDate}`, {
      operator_code: opCode,
      work_date: currentDate,
      total_time: hms || null,
      calls: Number.isFinite(callsInt) ? callsInt : null,
      save_time: saveHms || null,
    });

    if (hms) {
      supabaseHoursOnlyMap.set(`${opCode}__${currentDate}`, {
        operator_code: opCode,
        work_date: currentDate,
        total_time: hms,
      });
    }
  }

  return {
    byDate,
    dates: Array.from(datesSet).sort(),
    operatorsCount: opsSet.size,
    recordsCount,
    supabaseRecords: Array.from(supabaseMap.values()),
    supabaseHoursOnlyRecords: Array.from(supabaseHoursOnlyMap.values()),
  };
}

function parseHoursMatrixFromText(text) {
  if (!text || !text.trim()) return [];
  return text
    .split(/\r?\n/)
    .map((line) => (line.includes('\t') ? line.split('\t') : line.trim().split(/\s{2,}/)).map((c) => c.trim()))
    .filter((row) => row.some((c) => c !== ''));
}

function detectHoursFormat(rawRows) {
  if (!rawRows || rawRows.length === 0) return 'daily';
  for (let r = 0; r < Math.min(rawRows.length, 4); r++) {
    let dayCols = 0;
    for (let c = 0; c < rawRows[r].length; c++) {
      const cell = String(rawRows[r][c] || '').trim();
      if (/^(0?[1-9]|[12]\d|3[01])$/.test(cell)) dayCols += 1;
    }
    if (dayCols >= 5) return 'monthly';
  }
  for (let r = 0; r < Math.min(rawRows.length, 20); r++) {
    let timeCount = 0;
    for (let c = 0; c < rawRows[r].length; c++) {
      if (parseHoursCellToHMS(rawRows[r][c])) timeCount += 1;
    }
    if (timeCount >= 8) return 'monthly';
  }
  return 'daily';
}

function parseRussianHoursRows(rawRows, formatMode, defaultDailyDate, monthNum, yearNum) {
  if (!rawRows || rawRows.length === 0) return [];
  const mode = formatMode === 'auto' ? detectHoursFormat(rawRows) : formatMode;
  const dedupMap = new Map();

  if (mode === 'daily') {
    let currentDate = defaultDailyDate;
    for (let r = 0; r < rawRows.length; r++) {
      const row = rawRows[r];
      for (let c = 0; c < row.length; c++) {
        const dateMatch = String(row[c] || '').match(/\b(20\d{2}-\d{2}-\d{2})\b/);
        if (dateMatch) {
          currentDate = dateMatch[1];
          break;
        }
      }

      let opCol = -1;
      let opCode = '';
      for (let c = 0; c < Math.min(row.length, 4); c++) {
        const code = normalizeHoursOpCode(row[c]);
        if (code) {
          opCol = c;
          opCode = code;
          break;
        }
      }
      if (!opCode || !currentDate) continue;

      let totalTime = '';
      for (let c = opCol + 1; c < row.length; c++) {
        const hms = parseHoursCellToHMS(row[c]);
        if (hms) {
          totalTime = hms;
          break;
        }
      }
      if (!totalTime) continue;

      dedupMap.set(`${opCode}__${currentDate}`, {
        operator_code: opCode,
        work_date: currentDate,
        total_time: totalTime,
      });
    }
  } else {
    let dayMap = null;
    let startRow = 0;
    for (let r = 0; r < Math.min(rawRows.length, 4); r++) {
      const candidate = {};
      let count = 0;
      for (let c = 0; c < rawRows[r].length; c++) {
        const cell = String(rawRows[r][c] || '').trim();
        if (/^(0?[1-9]|[12]\d|3[01])$/.test(cell)) {
          candidate[c] = parseInt(cell, 10);
          count += 1;
        }
      }
      if (count >= 5) {
        dayMap = candidate;
        startRow = r + 1;
        break;
      }
    }

    for (let r = startRow; r < rawRows.length; r++) {
      const row = rawRows[r];
      let opCol = -1;
      let opCode = '';
      for (let c = 0; c < Math.min(row.length, 4); c++) {
        const code = normalizeHoursOpCode(row[c]);
        if (code) {
          opCol = c;
          opCode = code;
          break;
        }
      }
      if (!opCode) continue;

      for (let c = opCol + 1; c < row.length; c++) {
        const dayNum = dayMap ? dayMap[c] : c - opCol;
        if (!dayNum || dayNum < 1 || dayNum > 31) continue;
        const hms = parseHoursCellToHMS(row[c]);
        if (!hms) continue;

        const targetDate = `${yearNum}-${String(monthNum).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
        dedupMap.set(`${opCode}__${targetDate}`, {
          operator_code: opCode,
          work_date: targetDate,
          total_time: hms,
        });
      }
    }
  }

  return Array.from(dedupMap.values());
}

export default function Planilla({
  userRole = 'operador',
  userOperatorCode = '',
  defaultTeamLeader = 'Todos',
  operatorDirectoryList = [],
  teamLeadersList = [],
  planillaSheetData = [],
  bd3Data = [],
}) {
  const isManager = userRole === 'admin' || userRole === 'tl';
  const userKey = String(userOperatorCode || userRole || 'anon').trim().toUpperCase();
  const [activeTabRaw, setActiveTab] = usePersistedState(
    'gtl_planilla_subtab',
    isManager ? 'llenado' : 'historial'
  );
  const activeTab = isManager ? activeTabRaw : 'historial';

  // =========================================================================
  // ESTADO PESTAÑA 1: LLENADO DIARIO (SOLO ADMIN / TL)
  // =========================================================================
  const [workDate, setWorkDate] = usePersistedState(
    `gtl_${userKey}_planilla_work_date`,
    () => getPeruIsoDate(-1)
  );
  const tlStorageKey = `gtl_${userKey}_planilla_tl`;
  const hasSavedTLRef = useRef(
    typeof localStorage !== 'undefined' && localStorage.getItem(tlStorageKey) !== null
  );
  const [selectedTL, setSelectedTL] = usePersistedState(
    tlStorageKey,
    userRole === 'tl' ? defaultTeamLeader || 'Todos' : 'Todos'
  );
  const [dailySearch, setDailySearch] = usePersistedState(
    `gtl_${userKey}_planilla_daily_search`,
    ''
  );
  const [adjustmentsMap, setAdjustmentsMap] = useState({});
  const [submissionsMap, setSubmissionsMap] = useState({});
  const [loadedHoursMap, setLoadedHoursMap] = useState({});
  const [loadingDaily, setLoadingDaily] = useState(false);
  const [rowEdits, setRowEdits] = useState({});
  const [selectedCodes, setSelectedCodes] = useState({});
  const [sendingProgress, setSendingProgress] = useState('');
  const [sendingRowCode, setSendingRowCode] = useState('');
  const [dailyNotice, setDailyNotice] = useState({ type: '', text: '' });
  const [sortConfig, setSortConfig] = useState({ key: 'operador', direction: 'asc' });
  const [groupCampaign, setGroupCampaign] = useState('PERU');
  const [showGroupTimeModal, setShowGroupTimeModal] = useState(false);
  const [groupTimeMinutes, setGroupTimeMinutes] = useState('15');
  const [groupTimeReason, setGroupTimeReason] = useState('Falla técnica');
  const [obsModalRow, setObsModalRow] = useState(null);
  const dateInputRef = useRef(null);
  const userChangedTLRef = useRef(false);
  const batchSubmitRef = useRef(null);

  useEffect(() => {
    if (!obsModalRow) return;
    const handleEsc = (e) => {
      if (e.key === 'Escape') setObsModalRow(null);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [obsModalRow]);

  useEffect(() => {
    if (userRole === 'tl' && !hasSavedTLRef.current && !userChangedTLRef.current && defaultTeamLeader) {
      setSelectedTL(defaultTeamLeader);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userRole, defaultTeamLeader]);

  // Cargar operator_time_adjustments, planilla_submissions y operator_hours para workDate
  const fetchDailySupabaseData = async (targetDate) => {
    if (!supabase || !isManager || !targetDate) return;
    setLoadingDaily(true);
    try {
      const [adjRes, subRes, hrsRes] = await Promise.all([
        supabase
          .from('operator_time_adjustments')
          .select('operator_code, extra_minutes, reason')
          .eq('work_date', targetDate),
        supabase
          .from('planilla_submissions')
          .select('*')
          .eq('work_date', targetDate),
        supabase
          .from('operator_hours')
          .select('operator_code, total_time')
          .eq('work_date', targetDate),
      ]);

      const nextAdj = {};
      if (!adjRes.error && Array.isArray(adjRes.data)) {
        adjRes.data.forEach((item) => {
          const code = String(item.operator_code || '').trim().toUpperCase();
          if (code) {
            nextAdj[code] = {
              extra_minutes: Number(item.extra_minutes) || 0,
              reason: item.reason || 'Tiempo adicional',
            };
          }
        });
      }
      setAdjustmentsMap(nextAdj);

      const nextSub = {};
      if (!subRes.error && Array.isArray(subRes.data)) {
        subRes.data.forEach((item) => {
          const code = String(item.operator_code || '').trim().toUpperCase();
          if (code) nextSub[code] = item;
        });
      }
      setSubmissionsMap(nextSub);

      const nextHrs = {};
      if (!hrsRes.error && Array.isArray(hrsRes.data)) {
        hrsRes.data.forEach((item) => {
          const code = String(item.operator_code || '').trim().toUpperCase();
          if (code) nextHrs[code] = parseTimeToMinutes(item.total_time);
        });
      }
      setLoadedHoursMap(nextHrs);

      setRowEdits({});
      setSelectedCodes({});
    } catch (err) {
      console.error('Error cargando datos diarios de planilla:', err);
    } finally {
      setLoadingDaily(false);
    }
  };

  useEffect(() => {
    if (isManager) {
      fetchDailySupabaseData(workDate);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workDate, isManager]);

  const bd3MinutesMap = useMemo(() => {
    const map = new Map();
    bd3Data.forEach((r) => {
      const code = String(r.usuario || '').trim().toUpperCase();
      if (code) map.set(code, parseTimeToMinutes(r.time));
    });
    return map;
  }, [bd3Data]);

  const hasLoadedHoursForDate = useMemo(
    () => Object.keys(loadedHoursMap).length > 0,
    [loadedHoursMap]
  );

  const planillaSheetHorarioMap = useMemo(() => {
    const map = new Map();
    planillaSheetData.forEach((r) => {
      const code = String(r.operatorCode || '').trim().toUpperCase();
      const h = String(r.horario || '').trim();
      if (code && h) map.set(code, h);
    });
    return map;
  }, [planillaSheetData]);

  const dailyRows = useMemo(() => {
    if (!isManager) return [];
    const q = dailySearch.trim().toLowerCase();
    const tlTarget = normalizeText(selectedTL);

    const rows = operatorDirectoryList
      .filter((op) => {
        if (selectedTL !== 'Todos' && normalizeText(op.teamLeader) !== tlTarget) {
          return false;
        }
        if (q) {
          const matchName = String(op.operador || '').toLowerCase().includes(q);
          const matchCode = String(op.usuario || '').toLowerCase().includes(q);
          if (!matchName && !matchCode) return false;
        }
        return true;
      })
      .map((op) => {
        const code = String(op.usuario || '').trim().toUpperCase();
        const sub = submissionsMap[code];
        const adj = adjustmentsMap[code] || { extra_minutes: 0, reason: '' };
        const baseHrMin = hasLoadedHoursForDate
          ? loadedHoursMap[code] ?? 0
          : bd3MinutesMap.get(code) || 0;
        const edit = rowEdits[code] || {};

        const hrText =
          edit.hrText !== undefined ? edit.hrText : formatMinutesToHHMM(baseHrMin);
        const effectiveHrMin = parseTimeToMinutes(hrText);

        const rawAdditional =
          edit.additionalMinutes !== undefined
            ? edit.additionalMinutes
            : adj.extra_minutes;
        const numericAdditional = Math.max(0, parseInt(rawAdditional, 10) || 0);
        const additionalMinutesInput =
          edit.additionalMinutes !== undefined
            ? edit.additionalMinutes
            : String(adj.extra_minutes || 0);

        const rawCampaign =
          edit.campaign !== undefined
            ? edit.campaign
            : op.campaign
              ? String(op.campaign).trim().toUpperCase()
              : '';

        const rawDescanso =
          edit.descanso !== undefined
            ? edit.descanso
            : op.descanso && op.descanso !== '-'
              ? op.descanso.toUpperCase()
              : sub?.descanso || '';

        const opHorarioClean = String(op.horario || '').trim();
        const sheetHorario = planillaSheetHorarioMap.get(code) || '';
        const rawHorario =
          edit.horario !== undefined
            ? edit.horario
            : VALID_HORARIOS.includes(opHorarioClean)
              ? opHorarioClean
              : sheetHorario || sub?.horario || '';

        const { suggestedHours, suggestedObs } = computePlanillaSuggestion({
          hrMinutes: effectiveHrMin,
          additionalMinutes: numericAdditional,
          additionalReason: edit.additionalReason || adj.reason,
          descanso: rawDescanso,
          workDate,
        });

        const hoursSent =
          edit.hoursSent !== undefined
            ? edit.hoursSent
            : sub?.hours_sent ?? suggestedHours;

        const heHours =
          edit.heHours !== undefined ? edit.heHours : String(sub?.he_hours ?? '0');

        const observation =
          edit.observation !== undefined
            ? edit.observation
            : sub?.observation ?? suggestedObs;

        const isSent = Boolean(sub);

        return {
          operatorCode: code,
          operador: op.operador || code,
          teamLeader: op.teamLeader || 'Sin asignar',
          campaign: rawCampaign,
          descanso: rawDescanso,
          horario: rawHorario,
          hrText,
          hrMinutes: effectiveHrMin,
          additionalMinutes: numericAdditional,
          additionalMinutesInput,
          additionalReason: edit.additionalReason || adj.reason,
          hoursSent,
          heHours,
          observation,
          isSent,
        };
      });

    const dir = sortConfig.direction === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      switch (sortConfig.key) {
        case 'campaign':
          return String(a.campaign || '').localeCompare(String(b.campaign || '')) * dir;
        case 'hr':
          return (a.hrMinutes - b.hrMinutes) * dir;
        case 'additionalMinutes':
          return (a.additionalMinutes - b.additionalMinutes) * dir;
        case 'hoursSent': {
          const valA = String(a.hoursSent || '').trim();
          const valB = String(b.hoursSent || '').trim();
          const isNumA = /^\d+(\.\d+)?$/.test(valA);
          const isNumB = /^\d+(\.\d+)?$/.test(valB);
          if (isNumA && isNumB) return (parseFloat(valA) - parseFloat(valB)) * dir;
          if (isNumA !== isNumB) return isNumA ? -1 : 1;
          if (!valA && valB) return 1;
          if (valA && !valB) return -1;
          return valA.localeCompare(valB) * dir;
        }
        case 'heHours':
          return (Number(a.heHours || 0) - Number(b.heHours || 0)) * dir;
        case 'isSent':
          return (Number(a.isSent) - Number(b.isSent)) * dir;
        case 'operador':
        default:
          return String(a.operador || '').localeCompare(String(b.operador || '')) * dir;
      }
    });

    return rows;
  }, [
    isManager,
    operatorDirectoryList,
    selectedTL,
    dailySearch,
    submissionsMap,
    adjustmentsMap,
    hasLoadedHoursForDate,
    loadedHoursMap,
    bd3MinutesMap,
    planillaSheetHorarioMap,
    rowEdits,
    workDate,
    sortConfig,
  ]);

  const handleSortDaily = (key) => {
    setSortConfig((prev) => {
      if (prev.key === key) {
        return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      const defaultDir = key === 'operador' || key === 'campaign' ? 'asc' : 'desc';
      return { key, direction: defaultDir };
    });
  };

  const updateRowEdit = (code, patch) => {
    setRowEdits((prev) => ({
      ...prev,
      [code]: { ...(prev[code] || {}), ...patch },
    }));
  };

  const handleHrChange = (row, newHrText) => {
    const { suggestedHours } = computePlanillaSuggestion({
      hrMinutes: parseTimeToMinutes(newHrText),
      additionalMinutes: row.additionalMinutes,
      additionalReason: row.additionalReason || 'Tiempo adicional',
      descanso: row.descanso,
      workDate,
    });
    updateRowEdit(row.operatorCode, {
      hrText: newHrText,
      hoursSent: suggestedHours,
    });
  };

  const handleAdditionalMinutesChange = (row, newVal) => {
    const numericAdic = Math.max(0, parseInt(newVal, 10) || 0);
    const { suggestedHours, suggestedObs } = computePlanillaSuggestion({
      hrMinutes: parseTimeToMinutes(row.hrText),
      additionalMinutes: numericAdic,
      additionalReason: row.additionalReason || 'Tiempo adicional',
      descanso: row.descanso,
      workDate,
    });
    updateRowEdit(row.operatorCode, {
      additionalMinutes: newVal,
      hoursSent: suggestedHours,
      observation: suggestedObs,
    });
  };

  const selectedDailyRows = useMemo(
    () => dailyRows.filter((r) => selectedCodes[r.operatorCode]),
    [dailyRows, selectedCodes]
  );

  const visiblePendingRows = useMemo(
    () => dailyRows.filter((r) => !r.isSent),
    [dailyRows]
  );

  const allVisiblePendingSelected = useMemo(
    () =>
      visiblePendingRows.length > 0 &&
      visiblePendingRows.every((r) => Boolean(selectedCodes[r.operatorCode])),
    [visiblePendingRows, selectedCodes]
  );

  const allVisibleSelected = useMemo(
    () =>
      dailyRows.length > 0 &&
      dailyRows.every((r) => Boolean(selectedCodes[r.operatorCode])),
    [dailyRows, selectedCodes]
  );

  const hiddenSelectedCount = useMemo(() => {
    const visibleSet = new Set(dailyRows.map((r) => r.operatorCode));
    return Object.entries(selectedCodes).filter(
      ([code, isChecked]) => isChecked && !visibleSet.has(code)
    ).length;
  }, [dailyRows, selectedCodes]);

  const handleTogglePendingVisible = () => {
    setSelectedCodes((prev) => {
      const next = { ...prev };
      if (allVisiblePendingSelected) {
        dailyRows.forEach((r) => {
          delete next[r.operatorCode];
        });
      } else {
        visiblePendingRows.forEach((r) => {
          next[r.operatorCode] = true;
        });
      }
      return next;
    });
  };

  const handleToggleAllVisible = () => {
    setSelectedCodes((prev) => {
      const next = { ...prev };
      if (allVisibleSelected) {
        dailyRows.forEach((r) => {
          delete next[r.operatorCode];
        });
      } else {
        dailyRows.forEach((r) => {
          next[r.operatorCode] = true;
        });
      }
      return next;
    });
  };

  const validatePlanillaRow = (row) => {
    const missing = [];
    if (!String(row.campaign || '').trim()) missing.push('Campaña');
    if (!String(row.horario || '').trim()) missing.push('Horario');
    if (!String(row.hoursSent || '').trim()) missing.push('Planilla');
    return missing;
  };

  const saveSubmissionsToSupabase = async (rows, targetDate) => {
    const nowIso = new Date().toISOString();
    const payloads = rows.map((row) => ({
      work_date: targetDate,
      operator_code: row.operatorCode,
      operator_name: row.operador,
      team_leader: row.teamLeader,
      descanso: String(row.descanso || '').toUpperCase(),
      horario: String(row.horario || '').trim(),
      hours_sent: String(row.hoursSent || '').trim(),
      he_hours: Number(row.heHours) || 0,
      observation: String(row.observation || '').trim(),
      submitted_at: nowIso,
    }));

    let savedRows = payloads;
    if (supabase && payloads.length > 0) {
      const { data, error } = await supabase
        .from('planilla_submissions')
        .upsert(payloads, { onConflict: 'work_date,operator_code' })
        .select();
      if (error) {
        console.error('Error guardando planilla_submissions:', error);
      } else if (Array.isArray(data) && data.length > 0) {
        savedRows = data;
      }
    }

    setSubmissionsMap((prev) => {
      const next = { ...prev };
      savedRows.forEach((item) => {
        const code = String(item.operator_code || '').trim().toUpperCase();
        if (code) next[code] = item;
      });
      return next;
    });
  };

  const submitSingleRowToGoogleForm = async (row, targetDate) => {
    const url = buildDirectSubmitUrl(row, targetDate);
    const win = window.open(url, '_blank');
    if (!win) {
      throw new Error(
        'Activa las ventanas emergentes (pop-ups) para gestion-tl.vercel.app en la barra de direcciones y vuelve a intentar.'
      );
    }
    try {
      win.opener = null;
    } catch {
      // Ignorar restricciones cross-origin
    }

    await saveSubmissionsToSupabase([row], targetDate);
  };

  const handleSingleSubmit = async (row) => {
    if (!isManager || sendingProgress || sendingRowCode) return;
    setDailyNotice({ type: '', text: '' });

    const missing = validatePlanillaRow(row);
    if (missing.length > 0) {
      setDailyNotice({
        type: 'error',
        text: `Falta completar ${missing.join(', ')} para ${row.operador} (${row.operatorCode}) antes de enviar.`,
      });
      return;
    }

    setSendingRowCode(row.operatorCode);
    try {
      await submitSingleRowToGoogleForm(row, workDate);
      setDailyNotice({
        type: 'success',
        text: `Registro de ${row.operador} (${row.operatorCode}) enviado a RRHH y guardado en Supabase.`,
      });
    } catch (err) {
      console.error('Error en envío individual de Planilla:', err);
      setDailyNotice({
        type: 'error',
        text: err?.message || `No se pudo enviar el registro de ${row.operador}.`,
      });
    } finally {
      setSendingRowCode('');
    }
  };

  const handleBatchSubmit = async () => {
    if (!isManager || selectedDailyRows.length === 0 || sendingProgress || sendingRowCode) return;
    setDailyNotice({ type: '', text: '' });

    for (const row of selectedDailyRows) {
      const missing = validatePlanillaRow(row);
      if (missing.length > 0) {
        setDailyNotice({
          type: 'error',
          text: `Falta completar ${missing.join(', ')} para ${row.operador} (${row.operatorCode}) antes de enviar.`,
        });
        return;
      }
    }

    const total = selectedDailyRows.length;

    // Abrir todas las pestañas de forma síncrona dentro del clic del usuario
    for (let i = 0; i < total; i++) {
      const url = buildDirectSubmitUrl(selectedDailyRows[i], workDate);
      const win = window.open(url, '_blank');
      if (i === 0 && !win) {
        setDailyNotice({
          type: 'error',
          text: 'Activa las ventanas emergentes (pop-ups) para gestion-tl.vercel.app en la barra de direcciones y vuelve a intentar.',
        });
        return;
      }
      if (win) {
        try {
          win.opener = null;
        } catch {
          // Ignorar restricciones cross-origin
        }
      }
    }

    setSendingProgress(`Guardando ${total} registros...`);
    try {
      await saveSubmissionsToSupabase(selectedDailyRows, workDate);
      setDailyNotice({
        type: 'success',
        text: `Se enviaron ${total} registros al formulario de RRHH y se respaldaron en Supabase.`,
      });
      setSelectedCodes({});
    } catch (err) {
      console.error('Error en envío masivo de Planilla:', err);
      setDailyNotice({
        type: 'error',
        text: err?.message || 'Ocurrió un error al respaldar los envíos en Supabase.',
      });
    } finally {
      setSendingProgress('');
    }
  };

  batchSubmitRef.current = handleBatchSubmit;

  useEffect(() => {
    if (!isManager || activeTab !== 'llenado') return;
    const onKeyDown = (e) => {
      if (e.altKey && e.key === 'Enter') {
        e.preventDefault();
        if (batchSubmitRef.current) batchSubmitRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isManager, activeTab]);

  const handleApplyGroupCampaign = () => {
    if (dailyRows.length === 0 || !groupCampaign) return;
    setRowEdits((prev) => {
      const next = { ...prev };
      dailyRows.forEach((row) => {
        next[row.operatorCode] = {
          ...(next[row.operatorCode] || {}),
          campaign: groupCampaign,
        };
      });
      return next;
    });
    setDailyNotice({
      type: 'success',
      text: `Se asignó la campaña ${groupCampaign} a los ${dailyRows.length} operadores visibles.`,
    });
  };

  const handleApplyGroupTime = () => {
    const minsToAdd = parseInt(groupTimeMinutes, 10) || 0;
    if (minsToAdd <= 0 || dailyRows.length === 0) return;

    setRowEdits((prev) => {
      const next = { ...prev };
      dailyRows.forEach((row) => {
        const newAdic = Number(row.additionalMinutes || 0) + minsToAdd;
        const { suggestedHours, suggestedObs } = computePlanillaSuggestion({
          hrMinutes: parseTimeToMinutes(row.hrText),
          additionalMinutes: newAdic,
          additionalReason: groupTimeReason,
          descanso: row.descanso,
          workDate,
        });
        next[row.operatorCode] = {
          ...(next[row.operatorCode] || {}),
          additionalMinutes: String(newAdic),
          additionalReason: groupTimeReason,
          hoursSent: suggestedHours,
          observation: suggestedObs,
        };
      });
      return next;
    });

    setShowGroupTimeModal(false);
    setDailyNotice({
      type: 'success',
      text: `Se sumaron +${minsToAdd} min (${groupTimeReason}) a los ${dailyRows.length} operadores visibles.`,
    });
  };

  // =========================================================================
  // ESTADO PESTAÑA 2: HISTORIAL / RESGUARDO MENSUAL (TODOS LOS ROLES)
  // =========================================================================
  const [selectedSnapshotMonth, setSelectedSnapshotMonth] = usePersistedState(
    `gtl_${userKey}_planilla_snapshot_month`,
    'live'
  );
  const [archivedMonths, setArchivedMonths] = useState([]);
  const [snapshotRows, setSnapshotRows] = useState([]);
  const [loadingSnapshot, setLoadingSnapshot] = useState(false);

  // Respaldo (solo Admin/TL)
  const [backupPeriod, setBackupPeriod] = useState(() => getPeruIsoDate(0).slice(0, 7));
  const [backingUp, setBackingUp] = useState(false);
  const [backupNotice, setBackupNotice] = useState({ type: '', text: '' });

  // Filtros Historial (Admin/TL) + Detalle individual
  const [histTL, setHistTL] = usePersistedState(
    `gtl_${userKey}_planilla_hist_tl`,
    userRole === 'tl' ? defaultTeamLeader || 'Todos' : 'Todos'
  );
  const [histSearch, setHistSearch] = usePersistedState(
    `gtl_${userKey}_planilla_hist_search`,
    ''
  );
  const [inspectedOpCode, setInspectedOpCode] = useState(null);

  const loadArchivedMonths = async () => {
    if (!supabase) return;
    try {
      const { data, error } = await supabase
        .from('planilla_monthly_snapshots')
        .select('period_month')
        .order('period_month', { ascending: false });

      if (!error && Array.isArray(data)) {
        const unique = Array.from(
          new Set(data.map((r) => r.period_month).filter(Boolean))
        ).sort((a, b) => b.localeCompare(a));
        setArchivedMonths(unique);
      }
    } catch (err) {
      console.error('Error listando meses respaldados:', err);
    }
  };

  useEffect(() => {
    loadArchivedMonths();
  }, []);

  useEffect(() => {
    if (selectedSnapshotMonth === 'live' || !supabase) {
      setSnapshotRows([]);
      return;
    }

    let mounted = true;
    setLoadingSnapshot(true);
    supabase
      .from('planilla_monthly_snapshots')
      .select('*')
      .eq('period_month', selectedSnapshotMonth)
      .order('operator_name', { ascending: true })
      .then(({ data, error }) => {
        if (!mounted) return;
        if (!error && Array.isArray(data)) {
          setSnapshotRows(data);
        } else {
          setSnapshotRows([]);
        }
        setLoadingSnapshot(false);
      });

    return () => {
      mounted = false;
    };
  }, [selectedSnapshotMonth]);

  const handleBackupMonth = async () => {
    if (!supabase || !isManager || !backupPeriod || planillaSheetData.length === 0) return;
    setBackingUp(true);
    setBackupNotice({ type: '', text: '' });

    try {
      const dedup = new Map();
      planillaSheetData.forEach((r) => {
        const code = String(r.operatorCode || '').trim().toUpperCase();
        if (!code) return;
        dedup.set(code, {
          period_month: backupPeriod,
          operator_code: code,
          operator_name: r.asesor || code,
          team_leader: r.teamLeader || 'Sin asignar',
          descanso: r.descanso || '',
          horario: r.horario || '',
          days_data: r.days || {},
          updated_at: new Date().toISOString(),
        });
      });

      const payload = Array.from(dedup.values());
      const batchSize = 500;
      for (let i = 0; i < payload.length; i += batchSize) {
        const chunk = payload.slice(i, i + batchSize);
        const { error } = await supabase
          .from('planilla_monthly_snapshots')
          .upsert(chunk, { onConflict: 'period_month,operator_code' });
        if (error) throw error;
      }

      setBackupNotice({
        type: 'success',
        text: `Mes ${backupPeriod} respaldado correctamente (${payload.length} asesores).`,
      });
      await loadArchivedMonths();
    } catch (err) {
      console.error('Error respaldando mes de Planilla:', err);
      setBackupNotice({
        type: 'error',
        text: err?.message || 'No se pudo respaldar el mes en Supabase.',
      });
    } finally {
      setBackingUp(false);
    }
  };

  // =========================================================================
  // ESTADO PESTAÑA 3: CARGA DE HORAS (RUSIA / CC-PERU HOURS) — SOLO ADMIN / TL
  // =========================================================================
  const [rangeStart, setRangeStart] = useState(() => getPeruIsoDate(-1));
  const [rangeEnd, setRangeEnd] = useState(() => getPeruIsoDate(-1));
  const [hoursPastedText, setHoursPastedText] = useState('');
  const [hoursFileMatrix, setHoursFileMatrix] = useState([]);
  const [hoursFileName, setHoursFileName] = useState('');
  const [savingHours, setSavingHours] = useState(false);
  const [hoursNotice, setHoursNotice] = useState({ type: '', text: '' });
  const [rusiaOperatorsText, setRusiaOperatorsText] = useState(() => {
    try {
      return localStorage.getItem(RUSIA_OPS_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [previewMetric, setPreviewMetric] = useState('hours'); // 'hours' | 'calls' | 'save'
  const [copiedMetricToast, setCopiedMetricToast] = useState('');
  const [supabaseRangeData, setSupabaseRangeData] = useState({});
  const [supabaseRangeMeta, setSupabaseRangeMeta] = useState({
    loading: false,
    dates: [],
    recordsCount: 0,
    error: '',
  });
  const rangeStartInputRef = useRef(null);
  const rangeEndInputRef = useRef(null);

  const fetchRusiaSupabaseRange = async (startIso, endIso) => {
    if (!supabase || !isManager || !startIso || !endIso) return;
    const s = startIso <= endIso ? startIso : endIso;
    const e = startIso <= endIso ? endIso : startIso;

    setSupabaseRangeMeta((prev) => ({ ...prev, loading: true, error: '' }));
    try {
      let allRows = [];
      let from = 0;
      const pageSize = 1000;

      while (true) {
        const { data, error } = await supabase
          .from('operator_hours')
          .select('*')
          .gte('work_date', s)
          .lte('work_date', e)
          .order('work_date', { ascending: true })
          .range(from, from + pageSize - 1);

        if (error) throw error;
        if (!data || data.length === 0) break;
        allRows = allRows.concat(data);
        if (data.length < pageSize) break;
        from += pageSize;
      }

      const byDate = {};
      const datesSet = new Set();
      allRows.forEach((row) => {
        const dateKey = String(row.work_date || '').slice(0, 10);
        const rawCode = String(row.operator_code || '').trim().toUpperCase().replace(/\s+/g, '');
        const normCode = normalizeHoursOpCode(rawCode) || rawCode;
        if (!dateKey || !normCode) return;

        if (!byDate[dateKey]) byDate[dateKey] = {};
        byDate[dateKey][normCode] = {
          hours: cleanBiTimeValue(row.total_time),
          calls: cleanBiCallsValue(row.calls),
          save: cleanBiTimeValue(row.save_time ?? row.save),
        };
        datesSet.add(dateKey);
      });

      setSupabaseRangeData(byDate);
      setSupabaseRangeMeta({
        loading: false,
        dates: Array.from(datesSet).sort(),
        recordsCount: allRows.length,
        error: '',
      });
    } catch (err) {
      console.error('Error cargando rango desde operator_hours:', err);
      setSupabaseRangeMeta({
        loading: false,
        dates: [],
        recordsCount: 0,
        error: err?.message || 'Error leyendo Supabase.',
      });
    }
  };

  useEffect(() => {
    if (isManager && activeTab === 'horas') {
      fetchRusiaSupabaseRange(rangeStart, rangeEnd);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isManager, activeTab, rangeStart, rangeEnd]);

  useEffect(() => {
    try {
      localStorage.setItem(RUSIA_OPS_STORAGE_KEY, rusiaOperatorsText);
    } catch {
      // Silencioso si localStorage no está disponible
    }
  }, [rusiaOperatorsText]);

  const activeRangeDates = useMemo(
    () => buildIsoDateRange(rangeStart, rangeEnd),
    [rangeStart, rangeEnd]
  );

  const applyQuickRange = (preset) => {
    if (preset === 'today') {
      const d = getPeruIsoDate(0);
      setRangeStart(d);
      setRangeEnd(d);
    } else if (preset === 'yesterday') {
      const d = getPeruIsoDate(-1);
      setRangeStart(d);
      setRangeEnd(d);
    } else if (preset === 'last3') {
      setRangeStart(getPeruIsoDate(-3));
      setRangeEnd(getPeruIsoDate(-1));
    } else if (preset === 'last7') {
      setRangeStart(getPeruIsoDate(-7));
      setRangeEnd(getPeruIsoDate(-1));
    }
  };

  const hoursActiveMatrix = useMemo(() => {
    if (hoursPastedText.trim()) return parseHoursMatrixFromText(hoursPastedText);
    return hoursFileMatrix;
  }, [hoursPastedText, hoursFileMatrix]);

  const parsedBiBdh = useMemo(
    () => parseBiBdhMetrics(hoursActiveMatrix, rangeStart),
    [hoursActiveMatrix, rangeStart]
  );

  // Mapa combinado: Supabase (base) + pegado/archivo local (encima)
  const combinedRusiaByDate = useMemo(() => {
    const merged = {};
    Object.entries(supabaseRangeData || {}).forEach(([dateKey, opsMap]) => {
      merged[dateKey] = { ...opsMap };
    });
    Object.entries(parsedBiBdh.byDate || {}).forEach(([dateKey, opsMap]) => {
      if (!merged[dateKey]) merged[dateKey] = {};
      Object.entries(opsMap).forEach(([opCode, vals]) => {
        const prev = merged[dateKey][opCode] || {};
        merged[dateKey][opCode] = {
          hours: vals.hours || prev.hours || '',
          calls: vals.calls || prev.calls || '',
          save: vals.save || prev.save || '',
        };
      });
    });
    return merged;
  }, [supabaseRangeData, parsedBiBdh.byDate]);

  // Lista de operadores respetando EXACTAMENTE el orden, líneas en blanco y guiones (-)
  const rusiaOperatorLines = useMemo(() => {
    if (rusiaOperatorsText === '') return [];
    return rusiaOperatorsText.split(/\r?\n/);
  }, [rusiaOperatorsText]);

  const handleHoursFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setHoursNotice({ type: '', text: '' });
    try {
      const matrix = await readExcelRawMatrix(file);
      setHoursFileMatrix(matrix);
      setHoursFileName(file.name);
      setHoursPastedText('');
    } catch (err) {
      setHoursNotice({
        type: 'error',
        text: `Error al leer ${file.name}: ${err.message}`,
      });
    }
  };

  const handleSaveRussianHours = async () => {
    if (!supabase) {
      setHoursNotice({ type: 'error', text: 'Supabase no está configurado.' });
      return;
    }
    if (parsedBiBdh.supabaseRecords.length === 0) {
      setHoursNotice({
        type: 'error',
        text: 'No se detectaron registros válidos de horas para guardar.',
      });
      return;
    }

    setSavingHours(true);
    setHoursNotice({ type: '', text: '' });

    try {
      const batchSize = 500;
      let savedExtraCols = true;
      let extraColsError = null;

      for (let i = 0; i < parsedBiBdh.supabaseRecords.length; i += batchSize) {
        const chunk = parsedBiBdh.supabaseRecords.slice(i, i + batchSize);
        const { error } = await supabase
          .from('operator_hours')
          .upsert(chunk, { onConflict: 'operator_code,work_date' });

        if (error) {
          const msg = String(error.message || '').toLowerCase();
          const isMissingCol =
            error.code === '42703' ||
            error.code === 'PGRST204' ||
            msg.includes('calls') ||
            msg.includes('save_time');

          if (isMissingCol && parsedBiBdh.supabaseHoursOnlyRecords.length > 0) {
            savedExtraCols = false;
            extraColsError = error;
            break;
          }
          throw error;
        }
      }

      if (!savedExtraCols) {
        for (let i = 0; i < parsedBiBdh.supabaseHoursOnlyRecords.length; i += batchSize) {
          const chunk = parsedBiBdh.supabaseHoursOnlyRecords.slice(i, i + batchSize);
          const { error } = await supabase
            .from('operator_hours')
            .upsert(chunk, { onConflict: 'operator_code,work_date' });
          if (error) throw error;
        }
        setHoursNotice({
          type: 'error',
          text: `Solo se guardaron HOURS (${parsedBiBdh.supabaseHoursOnlyRecords.length} reg.) en public.operator_hours. Error exacto de Supabase al guardar calls/save_time: [${extraColsError?.code || 'ERROR'}] ${extraColsError?.message || 'Columnas faltantes'}`,
        });
      } else {
        setHoursNotice({
          type: 'success',
          text: `Se guardaron ${parsedBiBdh.supabaseRecords.length} registros (HOURS, CALL y SAVE) de ${parsedBiBdh.operatorsCount} operadores en Supabase.`,
        });
        setHoursPastedText('');
        setHoursFileMatrix([]);
        setHoursFileName('');
      }

      await Promise.all([
        fetchRusiaSupabaseRange(rangeStart, rangeEnd),
        fetchDailySupabaseData(workDate),
      ]);
    } catch (err) {
      console.error('Error guardando operator_hours:', err);
      setHoursNotice({
        type: 'error',
        text: err?.message || 'Error al guardar horas en Supabase.',
      });
    } finally {
      setSavingHours(false);
    }
  };

  const getRusiaCellValue = (rawLine, isoDate, metric) => {
    const trimmed = String(rawLine || '').trim();
    if (!trimmed || trimmed === '-') return '';
    const normCode = normalizeHoursOpCode(trimmed);
    const directKey = trimmed.toUpperCase().replace(/\s+/g, '');
    const dayBucket = combinedRusiaByDate[isoDate];
    if (!dayBucket) return '';
    const entry = dayBucket[normCode] || dayBucket[directKey];
    if (!entry) return '';
    return entry[metric] || '';
  };

  const handleCopyRusiaMetric = async (metric) => {
    const rows = rusiaOperatorLines.map((line) =>
      activeRangeDates.map((iso) => getRusiaCellValue(line, iso, metric)).join('\t')
    );
    try {
      await navigator.clipboard.writeText(rows.join('\n'));
      setCopiedMetricToast(metric);
      setTimeout(() => setCopiedMetricToast(''), 2000);
    } catch (err) {
      console.error(`Error copiando ${metric}:`, err);
    }
  };

  // Fuente unificada de historial: en vivo (planillaSheetData) o snapshot (snapshotRows)
  const unifiedHistoryRows = useMemo(() => {
    const rawList =
      selectedSnapshotMonth === 'live'
        ? planillaSheetData.map((r) => ({
          operatorCode: r.operatorCode,
          asesor: r.asesor,
          teamLeader: r.teamLeader,
          descanso: r.descanso,
          horario: r.horario,
          days: r.days || {},
        }))
        : snapshotRows.map((r) => ({
          operatorCode: r.operator_code,
          asesor: r.operator_name,
          teamLeader: r.team_leader,
          descanso: r.descanso,
          horario: r.horario,
          days: r.days_data || {},
        }));

    return rawList.map((item) => ({
      ...item,
      summary: summarizeDays(item.days),
    }));
  }, [selectedSnapshotMonth, planillaSheetData, snapshotRows]);

  const filteredHistoryRows = useMemo(() => {
    if (!isManager) {
      const ownCode = String(userOperatorCode || '').trim().toUpperCase();
      return unifiedHistoryRows.filter(
        (r) => String(r.operatorCode || '').trim().toUpperCase() === ownCode
      );
    }

    const q = histSearch.trim().toLowerCase();
    const tlTarget = normalizeText(histTL);

    return unifiedHistoryRows.filter((r) => {
      if (histTL !== 'Todos' && normalizeText(r.teamLeader) !== tlTarget) {
        return false;
      }
      if (q) {
        const matchName = String(r.asesor || '').toLowerCase().includes(q);
        const matchCode = String(r.operatorCode || '').toLowerCase().includes(q);
        if (!matchName && !matchCode) return false;
      }
      return true;
    });
  }, [isManager, unifiedHistoryRows, userOperatorCode, histTL, histSearch]);

  const individualRecord = useMemo(() => {
    if (!isManager) {
      return filteredHistoryRows[0] || null;
    }
    if (!inspectedOpCode) return null;
    return (
      unifiedHistoryRows.find(
        (r) =>
          String(r.operatorCode || '').trim().toUpperCase() ===
          String(inspectedOpCode).trim().toUpperCase()
      ) || null
    );
  }, [isManager, filteredHistoryRows, inspectedOpCode, unifiedHistoryRows]);

  // =========================================================================
  // RENDERIZADO COMPONENTE DE DETALLE INDIVIDUAL (OPERADOR O DRILL-DOWN)
  // =========================================================================
  const renderIndividualPlanilla = (record, showBack = false) => {
    const stats = record?.summary || {
      workedDays: 0,
      totalHours: 0,
      offDays: 0,
      absences: 0,
      permits: 0,
    };

    return (
      <>
        {showBack && (
          <button
            type="button"
            className="gtl-btn-secondary"
            onClick={() => setInspectedOpCode(null)}
            style={{
              marginBottom: '14px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              fontWeight: 700,
            }}
          >
            <ArrowLeft size={15} />
            <span>Volver al Resumen Mensual</span>
          </button>
        )}

        {!record ? (
          <div className="gtl-card" style={{ textAlign: 'center', padding: '28px', color: 'var(--text-secondary)' }}>
            No se encontraron registros de planilla para tu código ({userOperatorCode || 'SIN_CODIGO'}) en este período.
          </div>
        ) : (
          <>
            <div className="gtl-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                  <strong style={{ fontSize: '16px' }}>{record.asesor}</strong>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '3px' }}>
                    <span style={{ fontFamily: 'monospace', color: 'var(--accent-Warm)', fontWeight: 700 }}>
                      {record.operatorCode}
                    </span>
                    {' • '}TL: <strong>{record.teamLeader || '-'}</strong>
                    {' • '}Descanso: <strong>{record.descanso || '-'}</strong>
                    {' • '}Horario: <strong>{record.horario || '-'}</strong>
                  </div>
                </div>
                <span className="gtl-pill" style={{ fontSize: '12px' }}>
                  {selectedSnapshotMonth === 'live'
                    ? 'Mes Actual (En vivo)'
                    : `${selectedSnapshotMonth} (Respaldado)`}
                </span>
              </div>
            </div>

            {/* 5 KPIs */}
            <div className="gtl-kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
              <div className="gtl-kpi-card">
                <div className="gtl-kpi-label">Días Trabajados</div>
                <div className="gtl-kpi-value" style={{ color: 'var(--badge-green-text)' }}>
                  {stats.workedDays}
                </div>
                <div className="gtl-kpi-sub">Con horas registradas</div>
              </div>
              <div className="gtl-kpi-card">
                <div className="gtl-kpi-label">Total Horas</div>
                <div className="gtl-kpi-value" style={{ color: 'var(--accent-Warm)' }}>
                  {stats.totalHours}h
                </div>
                <div className="gtl-kpi-sub">Acumulado mensual</div>
              </div>
              <div className="gtl-kpi-card">
                <div className="gtl-kpi-label">Descansos (OFF)</div>
                <div className="gtl-kpi-value" style={{ color: 'var(--text-secondary)' }}>
                  {stats.offDays}
                </div>
                <div className="gtl-kpi-sub">Días libres</div>
              </div>
              <div className="gtl-kpi-card">
                <div className="gtl-kpi-label">Faltas (Fa)</div>
                <div
                  className="gtl-kpi-value"
                  style={{
                    color: stats.absences > 0 ? 'var(--badge-red-text)' : 'var(--badge-green-text)',
                  }}
                >
                  {stats.absences}
                </div>
                <div className="gtl-kpi-sub">Inasistencias</div>
              </div>
              <div className="gtl-kpi-card">
                <div className="gtl-kpi-label">Permisos</div>
                <div className="gtl-kpi-value" style={{ color: '#818CF8' }}>
                  {stats.permits}
                </div>
                <div className="gtl-kpi-sub">DM / VA / LM / Fe</div>
              </div>
            </div>

            {/* Grilla visual 01 al 31 */}
            <div className="gtl-card">
              <strong style={{ display: 'block', fontSize: '14px', textTransform: 'uppercase', marginBottom: '14px' }}>
                Detalle Diario (01 al 31)
              </strong>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(74px, 1fr))',
                  gap: '8px',
                }}
              >
                {DAYS_01_31.map((d) => {
                  const val = record.days?.[d] || '';
                  const st = getDayCellBadgeStyle(val);
                  return (
                    <div
                      key={d}
                      style={{
                        borderRadius: '10px',
                        padding: '8px 6px',
                        textAlign: 'center',
                        background: val ? st.bg : 'var(--bg-elevated)',
                        border: val ? st.border : '1px solid var(--border-color)',
                      }}
                    >
                      <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)' }}>
                        Día {d}
                      </div>
                      <div
                        style={{
                          fontSize: '15px',
                          fontWeight: 800,
                          marginTop: '4px',
                          color: val ? st.color : 'var(--text-muted)',
                        }}
                      >
                        {val || '-'}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </>
    );
  };

  // =========================================================================
  // VISTA EXCLUSIVA PARA OPERADOR: MI PLANILLA MENSUAL
  // =========================================================================
  if (!isManager) {
    return (
      <>
        <div className="gtl-card">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px',
            }}
          >
            <div>
              <strong
                style={{
                  fontSize: '16px',
                  textTransform: 'uppercase',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <CalendarDays size={18} color="var(--accent-Warm)" />
                <span>📅 Mi Planilla Mensual</span>
              </strong>
              <div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '3px' }}>
                Consulta tus días trabajados, descansos y asistencias del mes.
              </div>
            </div>

            <select
              className="gtl-select"
              style={{ width: 'auto', minWidth: '220px', fontWeight: 700 }}
              value={selectedSnapshotMonth}
              onChange={(e) => setSelectedSnapshotMonth(e.target.value)}
            >
              <option value="live">Mes Actual (En vivo - Excel)</option>
              {archivedMonths.map((m) => (
                <option key={m} value={m}>
                  {m} (Respaldado)
                </option>
              ))}
            </select>
          </div>
        </div>

        {loadingSnapshot ? (
          <div className="gtl-card" style={{ textAlign: 'center', padding: '28px', color: 'var(--text-secondary)' }}>
            Cargando planilla mensual...
          </div>
        ) : (
          renderIndividualPlanilla(individualRecord, false)
        )}
      </>
    );
  }

  // =========================================================================
  // VISTA ADMIN / TL: PESTAÑA 1 (LLENADO) + PESTAÑA 2 (HISTORIAL)
  // =========================================================================
  return (
    <>
      <div className="gtl-card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          <div>
            <strong
              style={{
                fontSize: '16px',
                textTransform: 'uppercase',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <CalendarCheck size={18} color="var(--accent-Warm)" />
              <span>Planilla y Resguardo RRHH</span>
            </strong>
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '3px' }}>
              Llenado diario directo al formulario de RRHH y consulta histórica mensual.
            </div>
          </div>

          <div style={{ display: 'inline-flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`gtl-btn-secondary ${activeTab === 'llenado' ? 'active' : ''}`}
              onClick={() => {
                setActiveTab('llenado');
                setInspectedOpCode(null);
              }}
              style={{ borderRadius: '999px', padding: '7px 14px' }}
            >
              📝 Llenado Diario (Envío RRHH)
            </button>
            <button
              type="button"
              className={`gtl-btn-secondary ${activeTab === 'horas' ? 'active' : ''}`}
              onClick={() => {
                setActiveTab('horas');
                setInspectedOpCode(null);
              }}
              style={{ borderRadius: '999px', padding: '7px 14px' }}
            >
              ⏱️ Carga de Horas (Rusia)
            </button>
            <button
              type="button"
              className={`gtl-btn-secondary ${activeTab === 'historial' ? 'active' : ''}`}
              onClick={() => setActiveTab('historial')}
              style={{ borderRadius: '999px', padding: '7px 14px' }}
            >
              📅 Historial / Resguardo Mensual
            </button>
          </div>
        </div>
      </div>

      {/* PESTAÑA 1: LLENADO DIARIO */}
      {activeTab === 'llenado' && (
        <>
          <div className="gtl-card" style={{ width: '100%' }}>
            {/* FILA 1: Fecha + Respaldo/Fuente + Team Leaders + Buscador flex: 1 */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                width: '100%',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', position: 'relative' }}>
                <input
                  ref={dateInputRef}
                  type="date"
                  value={workDate}
                  onChange={(e) => setWorkDate(e.target.value)}
                  style={{
                    position: 'absolute',
                    opacity: 0,
                    width: 0,
                    height: 0,
                    pointerEvents: 'none',
                  }}
                  tabIndex={-1}
                  aria-hidden="true"
                />
                <button
                  type="button"
                  className="gtl-btn-secondary planilla-date-btn"
                  onClick={() => {
                    if (dateInputRef.current?.showPicker) {
                      dateInputRef.current.showPicker();
                    } else {
                      dateInputRef.current?.focus();
                    }
                  }}
                  title="Seleccionar fecha en el calendario"
                >
                  <span aria-hidden="true">📅</span>
                  <span>{formatIsoToDisplayDate(workDate)}</span>
                </button>
                {hasLoadedHoursForDate ? (
                  <span
                    className="gtl-badge gtl-badge-green"
                    style={{ fontSize: '11px', padding: '4px 8px', whiteSpace: 'nowrap' }}
                    title="Horas base cargadas desde Carga de Horas (Rusia) para esta fecha"
                  >
                    Fuente: Horas Rusia
                  </span>
                ) : (
                  <button
                    type="button"
                    className="gtl-badge gtl-badge-amber"
                    onClick={() => setActiveTab('horas')}
                    style={{ fontSize: '11px', padding: '4px 8px', cursor: 'pointer', border: 'none', whiteSpace: 'nowrap' }}
                    title="Sin horas cargadas para esta fecha; usando BD3 como respaldo. Clic para cargar horas."
                  >
                    Respaldo: BD3 (Cargar horas →)
                  </button>
                )}
              </div>

              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Crown size={15} color="var(--accent-Warm)" />
                <select
                  className="gtl-select"
                  style={{ width: 'auto', minWidth: '190px', fontWeight: 700 }}
                  value={selectedTL}
                  onChange={(e) => {
                    userChangedTLRef.current = true;
                    setSelectedTL(e.target.value);
                  }}
                >
                  <option value="Todos">Todos los Team Leaders</option>
                  {teamLeadersList.map((tl) => (
                    <option key={tl} value={tl}>
                      {tl}
                    </option>
                  ))}
                </select>
              </div>

              <div className="gtl-input-icon-wrap" style={{ flex: 1, minWidth: '195px' }}>
                <Search size={14} className="gtl-input-icon" />
                <input
                  type="text"
                  className="gtl-input gtl-input-with-icon"
                  placeholder="Buscar asesor o código..."
                  value={dailySearch}
                  onChange={(e) => setDailySearch(e.target.value)}
                  style={{ width: '100%' }}
                />
              </div>
            </div>

            {/* FILA 2: Acciones de grupo (izquierda) | Selección y envío (derecha) */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '10px',
                width: '100%',
                marginTop: '10px',
              }}
            >
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                {dailyRows.length > 0 && (
                  <>
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        padding: '3px 6px',
                        borderRadius: '8px',
                        background: 'var(--bg-elevated)',
                        border: '1px solid var(--border-color)',
                      }}
                    >
                      <Globe size={13} color="var(--accent-Warm)" />
                      <select
                        className="gtl-select"
                        value={groupCampaign}
                        onChange={(e) => setGroupCampaign(e.target.value)}
                        style={{
                          width: 'auto',
                          padding: '3px 6px',
                          fontSize: '12px',
                          fontWeight: 700,
                        }}
                        title="Campaña para aplicar al grupo visible"
                      >
                        {VALID_CAMPAIGNS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="gtl-btn-secondary"
                        onClick={handleApplyGroupCampaign}
                        style={{ padding: '4px 9px', fontSize: '11px', fontWeight: 700 }}
                        title={`Asignar ${groupCampaign} a los ${dailyRows.length} operadores visibles`}
                      >
                        Aplicar Campaña
                      </button>
                    </div>

                    <button
                      type="button"
                      className="gtl-btn-secondary"
                      onClick={() => setShowGroupTimeModal(true)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        padding: '6px 10px',
                        fontSize: '12px',
                        fontWeight: 700,
                      }}
                      title="Sumar tiempo adicional a todos los operadores visibles"
                    >
                      <span>⏱️ + Tiempo al Grupo</span>
                    </button>
                  </>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginLeft: 'auto' }}>
                <button
                  type="button"
                  className={`gtl-btn-secondary ${allVisiblePendingSelected ? 'active' : ''}`}
                  onClick={handleTogglePendingVisible}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <CheckSquare size={15} />
                  <span>
                    {allVisiblePendingSelected
                      ? 'Deseleccionar visibles'
                      : 'Seleccionar pendientes'}
                  </span>
                </button>

                {hiddenSelectedCount > 0 && (
                  <button
                    type="button"
                    className="gtl-btn-secondary"
                    onClick={() => setSelectedCodes({})}
                    style={{
                      fontSize: '12px',
                      color: 'var(--badge-amber-text)',
                      borderColor: 'rgba(245, 158, 11, 0.35)',
                    }}
                    title="Limpiar selecciones de otros filtros"
                  >
                    Limpiar ocultos ({hiddenSelectedCount})
                  </button>
                )}

                <button
                  type="button"
                  className="gtl-btn-primary"
                  disabled={selectedDailyRows.length === 0 || Boolean(sendingProgress)}
                  onClick={handleBatchSubmit}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <Send size={15} />
                  <span>
                    {sendingProgress ||
                      `🚀 Enviar Planilla Seleccionada (${selectedDailyRows.length})`}
                  </span>
                  {!sendingProgress && (
                    <span style={{ fontSize: '10px', opacity: 0.8, fontWeight: 600 }}>
                      (Alt + Enter)
                    </span>
                  )}
                </button>
              </div>
            </div>

            {dailyNotice.text && (
              <div
                style={{
                  marginTop: '10px',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  background:
                    dailyNotice.type === 'error'
                      ? 'var(--badge-red-bg)'
                      : 'var(--badge-green-bg)',
                  color:
                    dailyNotice.type === 'error'
                      ? 'var(--badge-red-text)'
                      : 'var(--badge-green-text)',
                }}
              >
                {dailyNotice.type === 'error' ? (
                  <AlertCircle size={16} />
                ) : (
                  <CheckCircle2 size={16} />
                )}
                <span>{dailyNotice.text}</span>
              </div>
            )}
          </div>

          <div className="gtl-card">
            {/* TABLA COMPACTA (escritorio) / TARJETAS DE 2 FILAS (<= 1024px) */}
            <div className="planilla-daily-wrapper">
              <table className="gtl-table planilla-daily-table">
                <thead>
                  <tr>
                    <th className="pd-col-check">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={handleToggleAllVisible}
                        title={
                          allVisibleSelected
                            ? 'Deseleccionar todos los visibles'
                            : 'Seleccionar todos los visibles'
                        }
                        style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                      />
                    </th>
                    <th
                      className="pd-col-asesor"
                      onClick={() => handleSortDaily('operador')}
                      style={{ cursor: 'pointer', userSelect: 'none' }}
                    >
                      Asesor {sortConfig.key === 'operador' && (sortConfig.direction === 'asc' ? '▲' : '▼')}
                    </th>
                    <th
                      className="pd-col-campaign"
                      onClick={() => handleSortDaily('campaign')}
                      style={{ cursor: 'pointer', userSelect: 'none' }}
                    >
                      Campaña {sortConfig.key === 'campaign' && (sortConfig.direction === 'asc' ? '▲' : '▼')}
                    </th>
                    <th className="pd-col-turno">Turno / Off</th>
                    <th
                      className="pd-col-hr"
                      onClick={() => handleSortDaily('hr')}
                      style={{ cursor: 'pointer', userSelect: 'none' }}
                    >
                      HR {sortConfig.key === 'hr' && (sortConfig.direction === 'asc' ? '▲' : '▼')}
                    </th>
                    <th
                      className="pd-col-adic"
                      onClick={() => handleSortDaily('additionalMinutes')}
                      style={{ cursor: 'pointer', userSelect: 'none' }}
                    >
                      ADIC. (M) {sortConfig.key === 'additionalMinutes' && (sortConfig.direction === 'asc' ? '▲' : '▼')}
                    </th>
                    <th
                      className="pd-col-planilla"
                      onClick={() => handleSortDaily('hoursSent')}
                      style={{ cursor: 'pointer', userSelect: 'none' }}
                    >
                      Planilla {sortConfig.key === 'hoursSent' && (sortConfig.direction === 'asc' ? '▲' : '▼')}
                    </th>
                    <th
                      className="pd-col-he"
                      onClick={() => handleSortDaily('heHours')}
                      style={{ cursor: 'pointer', userSelect: 'none' }}
                    >
                      HE {sortConfig.key === 'heHours' && (sortConfig.direction === 'asc' ? '▲' : '▼')}
                    </th>
                    <th className="pd-col-obs">OBS</th>
                    <th
                      className="pd-col-status"
                      onClick={() => handleSortDaily('isSent')}
                      style={{ cursor: 'pointer', userSelect: 'none' }}
                    >
                      Estado / Link {sortConfig.key === 'isSent' && (sortConfig.direction === 'asc' ? '▲' : '▼')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {loadingDaily ? (
                    <tr>
                      <td className="pd-col-empty" colSpan={10} style={{ textAlign: 'center', padding: '26px', color: 'var(--text-secondary)' }}>
                        Cargando ajustes y envíos del {workDate}...
                      </td>
                    </tr>
                  ) : dailyRows.length === 0 ? (
                    <tr>
                      <td className="pd-col-empty" colSpan={10} style={{ textAlign: 'center', padding: '26px', color: 'var(--text-secondary)' }}>
                        No hay operadores para el filtro seleccionado.
                      </td>
                    </tr>
                  ) : (
                    dailyRows.map((row) => {
                      const numericId = extractOperatorNumericId(row.operatorCode);
                      const biUrl = numericId
                        ? `https://bi.2wcall.com/bi/aux-status-operator-activity?operator=${numericId}&timezone=America/Lima&date=${workDate}`
                        : '';
                      const hasObs = Boolean(String(row.observation || '').trim());

                      return (
                        <tr key={row.operatorCode}>
                          <td className="pd-col-check" style={{ textAlign: 'center' }}>
                            <div
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '5px',
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={Boolean(selectedCodes[row.operatorCode])}
                                onChange={(e) =>
                                  setSelectedCodes((prev) => ({
                                    ...prev,
                                    [row.operatorCode]: e.target.checked,
                                  }))
                                }
                                style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                              />
                              <button
                                type="button"
                                disabled={!biUrl}
                                onClick={() => {
                                  if (!biUrl) return;
                                  window.open(biUrl, '_blank', 'noopener,noreferrer');
                                }}
                                title={
                                  biUrl
                                    ? `Ver actividad en BI 2wcall (${numericId} • ${workDate})`
                                    : 'Sin ID numérico para abrir BI 2wcall'
                                }
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  width: '24px',
                                  height: '24px',
                                  padding: 0,
                                  borderRadius: '6px',
                                  border: '1px solid var(--border-color)',
                                  background: biUrl ? 'var(--accent-Warm-soft)' : 'transparent',
                                  color: biUrl ? 'var(--accent-Warm)' : 'var(--text-muted)',
                                  cursor: biUrl ? 'pointer' : 'not-allowed',
                                  opacity: biUrl ? 1 : 0.45,
                                }}
                              >
                                <Activity size={13} />
                              </button>
                            </div>
                          </td>

                          <td className="pd-col-asesor">
                            <div style={{ fontWeight: 700, fontSize: '12.5px', lineHeight: 1.25 }}>
                              {row.operador}
                            </div>
                            <div style={{ fontSize: '11px', fontFamily: 'monospace', color: 'var(--text-muted)' }}>
                              {row.operatorCode}
                              {selectedTL === 'Todos' && ` • ${row.teamLeader}`}
                            </div>
                          </td>

                          {/* CAMPAÑA EDITABLE */}
                          <td className="pd-col-campaign">
                            <span className="planilla-cell-label">Campaña</span>
                            <select
                              className="gtl-select"
                              value={row.campaign}
                              onChange={(e) =>
                                updateRowEdit(row.operatorCode, { campaign: e.target.value })
                              }
                              style={{
                                padding: '5px 6px',
                                fontSize: '12px',
                                fontWeight: 700,
                                width: '100%',
                                borderColor: !row.campaign ? 'rgba(244, 63, 94, 0.55)' : undefined,
                              }}
                              title="Campaña / País"
                            >
                              <option value="">-- Campaña --</option>
                              {row.campaign && !VALID_CAMPAIGNS.includes(row.campaign) && (
                                <option value={row.campaign}>{row.campaign}</option>
                              )}
                              {VALID_CAMPAIGNS.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          </td>

                          {/* TURNO / OFF EDITABLES */}
                          <td className="pd-col-turno">
                            <span className="planilla-cell-label">Turno / Off</span>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', width: '100%' }}>
                              <select
                                className="gtl-select"
                                value={row.horario}
                                onChange={(e) =>
                                  updateRowEdit(row.operatorCode, { horario: e.target.value })
                                }
                                style={{
                                  padding: '4px 5px',
                                  fontSize: '11.5px',
                                  fontWeight: 700,
                                  fontFamily: 'monospace',
                                  width: '100%',
                                  borderColor: !row.horario ? 'rgba(244, 63, 94, 0.55)' : undefined,
                                }}
                                title="Turno / Horario"
                              >
                                <option value="">-- Horario --</option>
                                {row.horario && !VALID_HORARIOS.includes(row.horario) && (
                                  <option value={row.horario}>{row.horario}</option>
                                )}
                                {VALID_HORARIOS.map((h) => (
                                  <option key={h} value={h}>
                                    {h}
                                  </option>
                                ))}
                              </select>
                              <select
                                className="gtl-select"
                                value={row.descanso}
                                onChange={(e) =>
                                  updateRowEdit(row.operatorCode, { descanso: e.target.value })
                                }
                                style={{ padding: '3px 5px', fontSize: '11px', width: '100%' }}
                                title="Día de descanso (referencia interna)"
                              >
                                <option value="">Off: --</option>
                                {WEEKDAYS_UPPER.map((d) => (
                                  <option key={d} value={d}>
                                    Off: {d}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </td>

                          <td className="pd-col-hr">
                            <span className="planilla-cell-label">HR</span>
                            <input
                              type="text"
                              className="gtl-input"
                              value={row.hrText}
                              onChange={(e) => handleHrChange(row, e.target.value)}
                              style={{
                                width: '100%',
                                padding: '5px 4px',
                                fontSize: '12px',
                                fontFamily: 'monospace',
                                textAlign: 'center',
                              }}
                              title="Horas base (HH:MM)"
                            />
                          </td>

                          <td className="pd-col-adic">
                            <span className="planilla-cell-label">ADIC. (M)</span>
                            <input
                              type="number"
                              min="0"
                              step="1"
                              className="gtl-input"
                              value={row.additionalMinutesInput}
                              onChange={(e) =>
                                handleAdditionalMinutesChange(row, e.target.value)
                              }
                              style={{
                                width: '100%',
                                padding: '5px 3px',
                                fontSize: '12px',
                                fontWeight: row.additionalMinutes > 0 ? 700 : 500,
                                textAlign: 'center',
                              }}
                              title={row.additionalReason || 'Tiempo adicional en minutos'}
                            />
                          </td>

                          <td className="pd-col-planilla">
                            <span className="planilla-cell-label">Planilla</span>
                            <select
                              className="gtl-select"
                              value={row.hoursSent}
                              onChange={(e) =>
                                updateRowEdit(row.operatorCode, { hoursSent: e.target.value })
                              }
                              style={{
                                padding: '5px 4px',
                                fontSize: '12px',
                                fontWeight: 800,
                                width: '100%',
                                textAlign: 'center',
                              }}
                            >
                              {PLANILLA_STATUS_OPTIONS.map((opt) => (
                                <option key={opt || 'empty'} value={opt}>
                                  {opt || '--'}
                                </option>
                              ))}
                            </select>
                          </td>

                          <td className="pd-col-he">
                            <span className="planilla-cell-label">HE</span>
                            <input
                              type="number"
                              min="0"
                              className="gtl-input"
                              value={row.heHours}
                              onChange={(e) =>
                                updateRowEdit(row.operatorCode, { heHours: e.target.value })
                              }
                              style={{ width: '100%', padding: '5px 3px', fontSize: '12px', textAlign: 'center' }}
                            />
                          </td>

                          <td className="pd-col-obs">
                            <span className="planilla-cell-label">OBS</span>
                            <button
                              type="button"
                              className={`planilla-obs-btn ${hasObs ? 'has-obs' : ''}`}
                              onClick={() =>
                                setObsModalRow({
                                  operatorCode: row.operatorCode,
                                  operador: row.operador,
                                })
                              }
                              title={hasObs ? row.observation : 'Agregar observación'}
                            >
                              📝
                            </button>
                          </td>

                          <td className="pd-col-status">
                            <div
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '6px',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {row.isSent ? (
                                <span className="gtl-badge gtl-badge-green" style={{ fontSize: '10.5px', padding: '3px 7px' }}>
                                  Enviado ✅
                                </span>
                              ) : (
                                <span className="gtl-badge gtl-badge-amber" style={{ fontSize: '10.5px', padding: '3px 7px' }}>
                                  Pendiente
                                </span>
                              )}
                              <button
                                type="button"
                                className="gtl-btn-primary"
                                disabled={Boolean(sendingProgress) || sendingRowCode === row.operatorCode}
                                onClick={() => handleSingleSubmit(row)}
                                title="Enviar automáticamente al Google Form de RRHH"
                                style={{
                                  padding: '4px 7px',
                                  fontSize: '11px',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '3px',
                                }}
                              >
                                <Send size={11} />
                                <span>{sendingRowCode === row.operatorCode ? '...' : 'Enviar'}</span>
                              </button>
                              <a
                                href={buildPrefilledFormUrl(row, workDate)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="gtl-btn-secondary"
                                title="Vista previa manual en Google Form"
                                style={{ padding: '4px 5px', display: 'inline-flex', alignItems: 'center' }}
                              >
                                <ExternalLink size={12} />
                              </a>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* TARJETAS EDITABLES EN PANTALLA ANGOSTA / DIVIDIDA (<= 1100px) */}
            <div className="gtl-mobile-planilla-cards">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '6px 10px',
                  borderRadius: '8px',
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-color)',
                  fontSize: '12px',
                  fontWeight: 700,
                }}
              >
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={handleToggleAllVisible}
                    style={{ width: '16px', height: '16px' }}
                  />
                  <span>Seleccionar todos los visibles ({dailyRows.length})</span>
                </label>
                <span style={{ color: 'var(--accent-Warm)' }}>
                  {selectedDailyRows.length} sel.
                </span>
              </div>

              {loadingDaily ? (
                <div style={{ textAlign: 'center', padding: '24px', color: 'var(--text-secondary)' }}>
                  Cargando ajustes y envíos del {workDate}...
                </div>
              ) : dailyRows.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '24px', color: 'var(--text-secondary)' }}>
                  No hay operadores para el filtro seleccionado.
                </div>
              ) : (
                dailyRows.map((row) => (
                  <div
                    key={`card_${row.operatorCode}`}
                    style={{
                      borderRadius: '12px',
                      border: selectedCodes[row.operatorCode]
                        ? '1px solid var(--accent-Warm)'
                        : '1px solid var(--border-color)',
                      background: 'var(--bg-elevated)',
                      padding: '12px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    {/* Fila superior: Checkbox + Asesor + Estado/Link */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                        <input
                          type="checkbox"
                          checked={Boolean(selectedCodes[row.operatorCode])}
                          onChange={(e) =>
                            setSelectedCodes((prev) => ({
                              ...prev,
                              [row.operatorCode]: e.target.checked,
                            }))
                          }
                          style={{ width: '17px', height: '17px', cursor: 'pointer', flexShrink: 0 }}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 800, fontSize: '14px' }}>{row.operador}</div>
                          <div style={{ fontSize: '11px', fontFamily: 'monospace', color: 'var(--text-muted)' }}>
                            {row.operatorCode} • {row.teamLeader}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        {row.isSent ? (
                          <span className="gtl-badge gtl-badge-green" style={{ fontSize: '11px', padding: '4px 8px' }}>
                            Enviado ✅
                          </span>
                        ) : (
                          <span className="gtl-badge gtl-badge-amber" style={{ fontSize: '11px', padding: '4px 8px' }}>
                            Pendiente
                          </span>
                        )}
                        <button
                          type="button"
                          className="gtl-btn-primary"
                          disabled={Boolean(sendingProgress) || sendingRowCode === row.operatorCode}
                          onClick={() => handleSingleSubmit(row)}
                          title="Enviar automáticamente al Google Form de RRHH"
                          style={{
                            padding: '4px 8px',
                            fontSize: '11px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          <Send size={12} />
                          <span>{sendingRowCode === row.operatorCode ? '...' : 'Enviar'}</span>
                        </button>
                        <a
                          href={buildPrefilledFormUrl(row, workDate)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="gtl-btn-secondary"
                          title="Vista previa manual en Google Form"
                          style={{ padding: '4px 7px', display: 'inline-flex', alignItems: 'center' }}
                        >
                          <ExternalLink size={13} />
                        </a>
                      </div>
                    </div>

                    {/* Fila inferior: Grid responsive de campos editables */}
                    <div
                      style={{
                        borderTop: '1px solid var(--border-color)',
                        paddingTop: '10px',
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(115px, 1fr))',
                        gap: '8px',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '3px' }}>
                          HR (HH:MM)
                        </div>
                        <input
                          type="text"
                          className="gtl-input"
                          value={row.hrText}
                          onChange={(e) => handleHrChange(row, e.target.value)}
                          style={{ width: '100%', maxWidth: '86px', padding: '5px 6px', fontSize: '12px', fontFamily: 'monospace', textAlign: 'center' }}
                        />
                      </div>

                      <div>
                        <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '3px' }}>
                          ADIC. (MIN)
                        </div>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            className="gtl-input"
                            value={row.additionalMinutesInput}
                            onChange={(e) =>
                              handleAdditionalMinutesChange(row, e.target.value)
                            }
                            style={{ width: '58px', padding: '5px 5px', fontSize: '12px', fontWeight: row.additionalMinutes > 0 ? 700 : 500, textAlign: 'center' }}
                          />
                          <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>
                            m
                          </span>
                        </div>
                      </div>

                      <div>
                        <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '3px' }}>
                          PLANILLA
                        </div>
                        <select
                          className="gtl-select"
                          value={row.hoursSent}
                          onChange={(e) =>
                            updateRowEdit(row.operatorCode, { hoursSent: e.target.value })
                          }
                          style={{ padding: '5px 6px', fontSize: '12px', fontWeight: 800 }}
                        >
                          {PLANILLA_STATUS_OPTIONS.map((opt) => (
                            <option key={opt || 'empty'} value={opt}>
                              {opt || '--'}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '3px' }}>
                          HE
                        </div>
                        <input
                          type="number"
                          min="0"
                          className="gtl-input"
                          value={row.heHours}
                          onChange={(e) =>
                            updateRowEdit(row.operatorCode, { heHours: e.target.value })
                          }
                          style={{ padding: '5px 6px', fontSize: '12px', textAlign: 'center' }}
                        />
                      </div>

                      <div>
                        <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '3px' }}>
                          CAMPAÑA
                        </div>
                        <select
                          className="gtl-select"
                          value={row.campaign}
                          onChange={(e) =>
                            updateRowEdit(row.operatorCode, { campaign: e.target.value })
                          }
                          style={{
                            padding: '5px 6px',
                            fontSize: '11px',
                            fontWeight: 700,
                            borderColor: !row.campaign ? 'rgba(244, 63, 94, 0.55)' : undefined,
                          }}
                        >
                          <option value="">-- Campaña --</option>
                          {row.campaign && !VALID_CAMPAIGNS.includes(row.campaign) && (
                            <option value={row.campaign}>{row.campaign}</option>
                          )}
                          {VALID_CAMPAIGNS.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '3px' }}>
                          TURNO / OFF
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          <select
                            className="gtl-select"
                            value={row.horario}
                            onChange={(e) =>
                              updateRowEdit(row.operatorCode, { horario: e.target.value })
                            }
                            style={{
                              padding: '4px 6px',
                              fontSize: '11px',
                              fontWeight: 700,
                              fontFamily: 'monospace',
                              borderColor: !row.horario ? 'rgba(244, 63, 94, 0.55)' : undefined,
                            }}
                          >
                            <option value="">-- Horario --</option>
                            {row.horario && !VALID_HORARIOS.includes(row.horario) && (
                              <option value={row.horario}>{row.horario}</option>
                            )}
                            {VALID_HORARIOS.map((h) => (
                              <option key={h} value={h}>
                                {h}
                              </option>
                            ))}
                          </select>
                          <select
                            className="gtl-select"
                            value={row.descanso}
                            onChange={(e) =>
                              updateRowEdit(row.operatorCode, { descanso: e.target.value })
                            }
                            style={{ padding: '3px 6px', fontSize: '11px' }}
                          >
                            <option value="">Off: --</option>
                            {WEEKDAYS_UPPER.map((d) => (
                              <option key={d} value={d}>
                                Off: {d}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div style={{ gridColumn: '1 / -1' }}>
                        <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '3px' }}>
                          OBSERVACIÓN
                        </div>
                        <input
                          type="text"
                          className="gtl-input"
                          placeholder="Observación opcional..."
                          value={row.observation}
                          onChange={(e) =>
                            updateRowEdit(row.operatorCode, { observation: e.target.value })
                          }
                          style={{ padding: '6px 8px', fontSize: '12px' }}
                        />
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {showGroupTimeModal && (
            <div
              className="gtl-modal-overlay"
              onClick={() => setShowGroupTimeModal(false)}
              style={{
                position: 'fixed',
                inset: 0,
                background: 'rgba(2, 6, 23, 0.65)',
                backdropFilter: 'blur(6px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 1200,
                padding: '16px',
              }}
            >
              <div
                className="gtl-card"
                onClick={(e) => e.stopPropagation()}
                style={{ width: '100%', maxWidth: '420px', marginBottom: 0 }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                  <strong style={{ fontSize: '15px', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <Clock size={16} color="var(--accent-Warm)" />
                    <span>+ Tiempo Adicional al Grupo</span>
                  </strong>
                  <button
                    type="button"
                    className="gtl-btn-secondary"
                    onClick={() => setShowGroupTimeModal(false)}
                    style={{ padding: '4px 6px' }}
                  >
                    <X size={15} />
                  </button>
                </div>

                <div
                  style={{
                    fontSize: '12px',
                    padding: '8px 10px',
                    borderRadius: '8px',
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-color)',
                    marginBottom: '12px',
                    color: 'var(--text-secondary)',
                  }}
                >
                  Se sumará a los <strong style={{ color: 'var(--accent-Warm)' }}>{dailyRows.length}</strong> operadores visibles en vista
                  {selectedTL !== 'Todos' ? ` (${selectedTL})` : ''}.
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                      MINUTOS A SUMAR
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="240"
                      className="gtl-input"
                      placeholder="Ej. 15"
                      value={groupTimeMinutes}
                      onChange={(e) => setGroupTimeMinutes(e.target.value)}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                      MOTIVO
                    </label>
                    <select
                      className="gtl-select"
                      value={groupTimeReason}
                      onChange={(e) => setGroupTimeReason(e.target.value)}
                    >
                      {GROUP_TIME_REASONS.map((reason) => (
                        <option key={reason} value={reason}>
                          {reason}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
                    <button
                      type="button"
                      className="gtl-btn-secondary"
                      onClick={() => setShowGroupTimeModal(false)}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      className="gtl-btn-primary"
                      disabled={!(parseInt(groupTimeMinutes, 10) > 0)}
                      onClick={handleApplyGroupTime}
                    >
                      Sumar +{parseInt(groupTimeMinutes, 10) || 0}m a {dailyRows.length} ops
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* PESTAÑA 3: CARGA DE HORAS (RUSIA / CC-PERU HOURS) — ADMIN / TL */}
      {activeTab === 'horas' && (
        <>
          {/* TARJETA SUPERIOR: ACCESOS DIRECTOS + RANGO DE FECHAS */}
          <div className="gtl-card" style={{ width: '100%' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '10px',
                marginBottom: '12px',
              }}
            >
              <div>
                <strong style={{ fontSize: '15px', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  <ClipboardPaste size={17} color="var(--accent-Warm)" />
                  <span>Carga de Horas (Rusia) — CC-Peru Hours</span>
                </strong>
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  Pega tu lista de operadores y la tabla del BI (1 o varios días) para copiar por separado <strong>HOURS</strong>, <strong>CALL</strong> y <strong>SAVE</strong> respetando cada fila exacta.
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <a
                  href={BI_2WCALL_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="gtl-btn-secondary"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', textDecoration: 'none', fontSize: '12px', padding: '6px 11px' }}
                >
                  <span>📊 Abrir BI (2wcall)</span>
                  <ExternalLink size={12} />
                </a>
                <a
                  href={CC_PERU_HOURS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="gtl-btn-secondary"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', textDecoration: 'none', fontSize: '12px', padding: '6px 11px' }}
                >
                  <span>📄 Abrir CC-Peru Hours</span>
                  <ExternalLink size={12} />
                </a>
              </div>
            </div>

            {/* BARRA DE RANGO DE FECHAS */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '10px',
                paddingTop: '10px',
                borderTop: '1px solid var(--border-color)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`gtl-btn-secondary ${rangeStart === getPeruIsoDate(0) && rangeEnd === getPeruIsoDate(0) ? 'active' : ''}`}
                  onClick={() => applyQuickRange('today')}
                  style={{ fontSize: '12px', padding: '6px 11px' }}
                >
                  Hoy
                </button>
                <button
                  type="button"
                  className={`gtl-btn-secondary ${rangeStart === getPeruIsoDate(-1) && rangeEnd === getPeruIsoDate(-1) ? 'active' : ''}`}
                  onClick={() => applyQuickRange('yesterday')}
                  style={{ fontSize: '12px', padding: '6px 11px' }}
                >
                  Ayer
                </button>
                <button
                  type="button"
                  className={`gtl-btn-secondary ${rangeStart === getPeruIsoDate(-3) && rangeEnd === getPeruIsoDate(-1) ? 'active' : ''}`}
                  onClick={() => applyQuickRange('last3')}
                  style={{ fontSize: '12px', padding: '6px 11px' }}
                >
                  Últimos 3 días
                </button>
                <button
                  type="button"
                  className={`gtl-btn-secondary ${rangeStart === getPeruIsoDate(-7) && rangeEnd === getPeruIsoDate(-1) ? 'active' : ''}`}
                  onClick={() => applyQuickRange('last7')}
                  style={{ fontSize: '12px', padding: '6px 11px' }}
                >
                  Últimos 7 días
                </button>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', position: 'relative' }}>
                  <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)' }}>Desde:</span>
                  <input
                    ref={rangeStartInputRef}
                    type="date"
                    value={rangeStart}
                    onChange={(e) => setRangeStart(e.target.value)}
                    style={{ position: 'absolute', opacity: 0, width: 0, height: 0, pointerEvents: 'none' }}
                    tabIndex={-1}
                    aria-hidden="true"
                  />
                  <button
                    type="button"
                    className="gtl-btn-secondary planilla-date-btn"
                    onClick={() => {
                      if (rangeStartInputRef.current?.showPicker) {
                        rangeStartInputRef.current.showPicker();
                      } else {
                        rangeStartInputRef.current?.focus();
                      }
                    }}
                  >
                    <span aria-hidden="true">📅</span>
                    <span>{formatIsoToDisplayDate(rangeStart)}</span>
                  </button>
                </div>

                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', position: 'relative' }}>
                  <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)' }}>Hasta:</span>
                  <input
                    ref={rangeEndInputRef}
                    type="date"
                    value={rangeEnd}
                    onChange={(e) => setRangeEnd(e.target.value)}
                    style={{ position: 'absolute', opacity: 0, width: 0, height: 0, pointerEvents: 'none' }}
                    tabIndex={-1}
                    aria-hidden="true"
                  />
                  <button
                    type="button"
                    className="gtl-btn-secondary planilla-date-btn"
                    onClick={() => {
                      if (rangeEndInputRef.current?.showPicker) {
                        rangeEndInputRef.current.showPicker();
                      } else {
                        rangeEndInputRef.current?.focus();
                      }
                    }}
                  >
                    <span aria-hidden="true">📅</span>
                    <span>{formatIsoToDisplayDate(rangeEnd)}</span>
                  </button>
                </div>

                <span
                  className="gtl-badge"
                  style={{
                    background: 'var(--accent-Warm-soft)',
                    color: 'var(--accent-Warm)',
                    fontSize: '11.5px',
                    fontWeight: 800,
                    padding: '5px 10px',
                  }}
                >
                  {activeRangeDates.length === 1
                    ? `1 día (${formatIsoShortDM(activeRangeDates[0])})`
                    : `${activeRangeDates.length} días (${formatIsoShortDM(activeRangeDates[0])} al ${formatIsoShortDM(activeRangeDates[activeRangeDates.length - 1])})`}
                </span>
              </div>
            </div>
          </div>

          {/* PANEL DE ENTRADA: LISTA DE OPERADORES (IZQ) + DATA BI (DER) */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
              gap: '16px',
              width: '100%',
            }}
          >
            {/* LISTA DE OPERADORES */}
            <div className="gtl-card" style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <div>
                  <strong style={{ fontSize: '13.5px' }}>
                    Lista de Operadores
                  </strong>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)' }}>
                    Pega la columna <code>ID Operator</code> de CC-Peru Hours (conserva orden, líneas en blanco y <code>-</code>).
                  </div>
                </div>
                {rusiaOperatorsText && (
                  <button
                    type="button"
                    className="gtl-btn-secondary"
                    onClick={() => setRusiaOperatorsText('')}
                    style={{ fontSize: '11.5px', padding: '5px 10px' }}
                  >
                    Limpiar
                  </button>
                )}
              </div>

              <textarea
                className="gtl-input"
                rows={7}
                placeholder={'PEROP1AM-11347\nPEROP1AM-29501\n\nCO-OPERATOR-29553\n-\nPERHR1AM-41999'}
                value={rusiaOperatorsText}
                onChange={(e) => setRusiaOperatorsText(e.target.value)}
                style={{ width: '100%', fontFamily: 'monospace', fontSize: '12px', resize: 'vertical', lineHeight: 1.45 }}
              />

              <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', fontWeight: 600 }}>
                {rusiaOperatorLines.length > 0 ? (
                  <>
                    <strong>{rusiaOperatorLines.length}</strong> filas en lista ({rusiaOperatorLines.filter((l) => !l.trim() || l.trim() === '-').length} vacías/guiones respetados) • Guardado automático en este navegador.
                  </>
                ) : (
                  'Pega tu lista de operadores para generar las filas exactas.'
                )}
              </div>
            </div>

            {/* DATA DEL BI (MULTI-FECHA) */}
            <div className="gtl-card" style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <div>
                  <strong style={{ fontSize: '13.5px' }}>
                    Datos del BI (2wcall)
                  </strong>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)' }}>
                    Pega 1 día o varios días con <code>YYYY-MM-DD</code>. Extrae <strong>HOURS</strong> (col +1), <strong>CALL</strong> (col +2) y <strong>SAVE</strong> (col +6).
                  </div>
                </div>
                <label
                  className="gtl-btn-secondary"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '11.5px', padding: '5px 10px' }}
                >
                  <Upload size={13} />
                  <span>{hoursFileName || 'Subir Excel/CSV'}</span>
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv,.txt"
                    hidden
                    onChange={handleHoursFileUpload}
                  />
                </label>
              </div>

              <textarea
                className="gtl-input"
                rows={7}
                placeholder="Pega aquí la tabla copiada desde https://bi.2wcall.com/l/66 (1 día o varios días seguidos con fila YYYY-MM-DD)..."
                value={hoursPastedText}
                onChange={(e) => {
                  setHoursPastedText(e.target.value);
                  if (e.target.value) {
                    setHoursFileMatrix([]);
                    setHoursFileName('');
                  }
                }}
                style={{ width: '100%', fontFamily: 'monospace', fontSize: '12px', resize: 'vertical', lineHeight: 1.45 }}
              />

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '8px',
                }}
              >
                <div style={{ fontSize: '11.5px', fontWeight: 700, color: parsedBiBdh.recordsCount > 0 ? 'var(--badge-green-text)' : 'var(--text-secondary)' }}>
                  {parsedBiBdh.recordsCount > 0 ? (
                    <>
                      ✅ {parsedBiBdh.dates.length} {parsedBiBdh.dates.length === 1 ? 'día cargado' : 'días cargados'} (
                      {parsedBiBdh.dates.length === 1
                        ? formatIsoShortDM(parsedBiBdh.dates[0])
                        : `${formatIsoShortDM(parsedBiBdh.dates[0])} al ${formatIsoShortDM(parsedBiBdh.dates[parsedBiBdh.dates.length - 1])}`}
                      ) • {parsedBiBdh.operatorsCount} operadores
                    </>
                  ) : (
                    'Esperando datos pegados del BI o archivo Excel/CSV.'
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  {(hoursPastedText || hoursFileName) && (
                    <button
                      type="button"
                      className="gtl-btn-secondary"
                      onClick={() => {
                        setHoursPastedText('');
                        setHoursFileMatrix([]);
                        setHoursFileName('');
                        setHoursNotice({ type: '', text: '' });
                      }}
                      style={{ fontSize: '11.5px', padding: '5px 10px' }}
                    >
                      Limpiar
                    </button>
                  )}
                  <button
                    type="button"
                    className="gtl-btn-secondary"
                    disabled={savingHours || parsedBiBdh.supabaseRecords.length === 0}
                    onClick={handleSaveRussianHours}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '11.5px', padding: '5px 10px' }}
                    title="Opcional: guardar HOURS en Supabase para Llenado Diario"
                  >
                    <Database size={13} />
                    <span>{savingHours ? 'Guardando...' : 'Guardar en Supabase'}</span>
                  </button>
                </div>
              </div>

              {hoursNotice.text && (
                <div
                  style={{
                    padding: '8px 12px',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '7px',
                    background:
                      hoursNotice.type === 'error'
                        ? 'var(--badge-red-bg)'
                        : 'var(--badge-green-bg)',
                    color:
                      hoursNotice.type === 'error'
                        ? 'var(--badge-red-text)'
                        : 'var(--badge-green-text)',
                  }}
                >
                  {hoursNotice.type === 'error' ? <AlertCircle size={14} /> : <CheckCircle2 size={14} />}
                  <span>{hoursNotice.text}</span>
                </div>
              )}
            </div>
          </div>

          {/* TRES BOTONES DE COPIADO + VISTA PREVIA POR PESTAÑA */}
          <div className="gtl-card" style={{ width: '100%' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px',
                marginBottom: '14px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="gtl-btn-primary"
                  disabled={rusiaOperatorLines.length === 0}
                  onClick={() => handleCopyRusiaMetric('hours')}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', padding: '9px 16px', fontSize: '13px', fontWeight: 800 }}
                >
                  {copiedMetricToast === 'hours' ? <Check size={15} /> : <Copy size={15} />}
                  <span>{copiedMetricToast === 'hours' ? '✅ ¡HOURS copiado!' : '⏱️ Copiar HOURS'}</span>
                </button>

                <button
                  type="button"
                  className="gtl-btn-primary"
                  disabled={rusiaOperatorLines.length === 0}
                  onClick={() => handleCopyRusiaMetric('calls')}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', padding: '9px 16px', fontSize: '13px', fontWeight: 800 }}
                >
                  {copiedMetricToast === 'calls' ? <Check size={15} /> : <Copy size={15} />}
                  <span>{copiedMetricToast === 'calls' ? '✅ ¡CALL copiado!' : '📞 Copiar CALL'}</span>
                </button>

                <button
                  type="button"
                  className="gtl-btn-primary"
                  disabled={rusiaOperatorLines.length === 0}
                  onClick={() => handleCopyRusiaMetric('save')}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', padding: '9px 16px', fontSize: '13px', fontWeight: 800 }}
                >
                  {copiedMetricToast === 'save' ? <Check size={15} /> : <Copy size={15} />}
                  <span>{copiedMetricToast === 'save' ? '✅ ¡SAVE copiado!' : '💾 Copiar SAVE'}</span>
                </button>
              </div>

              {/* SELECTOR DE VISTA PREVIA */}
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', marginRight: '2px' }}>
                  Vista previa:
                </span>
                {[
                  { id: 'hours', label: 'HOURS' },
                  { id: 'calls', label: 'CALL' },
                  { id: 'save', label: 'SAVE' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`gtl-btn-secondary ${previewMetric === m.id ? 'active' : ''}`}
                    onClick={() => setPreviewMetric(m.id)}
                    style={{ borderRadius: '999px', padding: '5px 12px', fontSize: '11.5px', fontWeight: 800 }}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* INDICADOR DE DATOS TRAÍDOS DESDE SUPABASE */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '8px',
                marginBottom: '10px',
                fontSize: '12px',
                fontWeight: 700,
              }}
            >
              <span
                style={{
                  color: supabaseRangeMeta.error
                    ? 'var(--badge-red-text)'
                    : supabaseRangeMeta.dates.length > 0
                      ? 'var(--accent-Warm)'
                      : 'var(--text-muted)',
                }}
              >
                {supabaseRangeMeta.loading ? (
                  '☁️ Cargando días guardados desde Supabase...'
                ) : supabaseRangeMeta.error ? (
                  `☁️ Error Supabase: ${supabaseRangeMeta.error}`
                ) : supabaseRangeMeta.dates.length > 0 ? (
                  <>
                    ☁️ {supabaseRangeMeta.dates.length}{' '}
                    {supabaseRangeMeta.dates.length === 1 ? 'día cargado' : 'días cargados'} desde Supabase (
                    {supabaseRangeMeta.dates.length === 1
                      ? formatIsoShortDM(supabaseRangeMeta.dates[0])
                      : `${formatIsoShortDM(supabaseRangeMeta.dates[0])} al ${formatIsoShortDM(
                          supabaseRangeMeta.dates[supabaseRangeMeta.dates.length - 1]
                        )}`}
                    ) • {supabaseRangeMeta.recordsCount} reg.
                  </>
                ) : (
                  '☁️ Sin registros guardados en Supabase para este rango'
                )}
              </span>

              {parsedBiBdh.recordsCount > 0 && (
                <span style={{ color: 'var(--badge-green-text)', fontSize: '11.5px' }}>
                  + Vista previa de texto pegado ({parsedBiBdh.recordsCount} reg. sin guardar)
                </span>
              )}
            </div>

            <div className="gtl-table-scroll-x">
              <table className="gtl-table" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th style={{ width: '44px', textAlign: 'center', color: 'var(--text-muted)' }}>#</th>
                    <th style={{ minWidth: '190px', textAlign: 'left' }}>OPERADOR</th>
                    {activeRangeDates.map((iso) => (
                      <th key={iso} style={{ textAlign: 'center', minWidth: '88px', whiteSpace: 'nowrap' }}>
                        {formatIsoShortDM(iso)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rusiaOperatorLines.length === 0 ? (
                    <tr>
                      <td
                        colSpan={2 + activeRangeDates.length}
                        style={{ textAlign: 'center', padding: '26px', color: 'var(--text-secondary)' }}
                      >
                        Pega la columna <strong>ID Operator</strong> en el panel izquierdo para ver la vista previa fila por fila.
                      </td>
                    </tr>
                  ) : (
                    rusiaOperatorLines.map((line, idx) => {
                      const trimmed = String(line || '').trim();
                      const isBlank = !trimmed || trimmed === '-';
                      return (
                        <tr
                          key={`rusia-row-${idx}`}
                          style={
                            isBlank
                              ? {
                                  background: 'rgba(148, 163, 184, 0.08)',
                                  opacity: 0.7,
                                }
                              : undefined
                          }
                        >
                          <td style={{ textAlign: 'center', fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                            {idx + 1}
                          </td>
                          <td
                            style={{
                              textAlign: 'left',
                              fontFamily: 'monospace',
                              fontSize: '12px',
                              fontWeight: isBlank ? 400 : 700,
                              fontStyle: isBlank ? 'italic' : 'normal',
                              color: isBlank ? 'var(--text-muted)' : 'var(--text-primary)',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {!trimmed ? '(fila en blanco)' : trimmed}
                          </td>
                          {activeRangeDates.map((iso) => {
                            const val = getRusiaCellValue(line, iso, previewMetric);
                            return (
                              <td
                                key={`${idx}-${iso}`}
                                style={{
                                  textAlign: 'center',
                                  fontFamily: 'monospace',
                                  fontSize: '12px',
                                  fontWeight: val ? 700 : 400,
                                  color: val ? 'var(--text-primary)' : 'var(--text-muted)',
                                }}
                              >
                                {val}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* PESTAÑA 2: HISTORIAL / RESGUARDO MENSUAL (ADMIN / TL) */}
      {activeTab === 'historial' && (
        <>
          <div className="gtl-card">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <select
                  className="gtl-select"
                  style={{ width: 'auto', minWidth: '220px', fontWeight: 700 }}
                  value={selectedSnapshotMonth}
                  onChange={(e) => {
                    setSelectedSnapshotMonth(e.target.value);
                    setInspectedOpCode(null);
                  }}
                >
                  <option value="live">Mes Actual (En vivo - Excel)</option>
                  {archivedMonths.map((m) => (
                    <option key={m} value={m}>
                      {m} (Respaldado)
                    </option>
                  ))}
                </select>

                {!inspectedOpCode && (
                  <>
                    <select
                      className="gtl-select"
                      style={{ width: 'auto', minWidth: '185px' }}
                      value={histTL}
                      onChange={(e) => setHistTL(e.target.value)}
                    >
                      <option value="Todos">Todos los Team Leaders</option>
                      {teamLeadersList.map((tl) => (
                        <option key={tl} value={tl}>
                          {tl}
                        </option>
                      ))}
                    </select>

                    <div className="gtl-input-icon-wrap" style={{ minWidth: '210px' }}>
                      <Search size={14} className="gtl-input-icon" />
                      <input
                        type="text"
                        className="gtl-input gtl-input-with-icon"
                        placeholder="Buscar asesor o PEROP1AM..."
                        value={histSearch}
                        onChange={(e) => setHistSearch(e.target.value)}
                      />
                    </div>
                  </>
                )}
              </div>

              {/* Botón de Resguardo en Supabase */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <input
                  type="month"
                  className="gtl-input"
                  style={{ width: 'auto', fontWeight: 700 }}
                  value={backupPeriod}
                  onChange={(e) => setBackupPeriod(e.target.value)}
                />
                <button
                  type="button"
                  className="gtl-btn-primary"
                  disabled={backingUp || planillaSheetData.length === 0}
                  onClick={handleBackupMonth}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <Save size={15} />
                  <span>{backingUp ? 'Respaldando...' : '💾 Respaldar Mes en Supabase'}</span>
                </button>
              </div>
            </div>

            {backupNotice.text && (
              <div
                style={{
                  marginTop: '12px',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  background:
                    backupNotice.type === 'error'
                      ? 'var(--badge-red-bg)'
                      : 'var(--badge-green-bg)',
                  color:
                    backupNotice.type === 'error'
                      ? 'var(--badge-red-text)'
                      : 'var(--badge-green-text)',
                }}
              >
                {backupNotice.type === 'error' ? (
                  <ShieldAlert size={16} />
                ) : (
                  <CheckCircle2 size={16} />
                )}
                <span>{backupNotice.text}</span>
              </div>
            )}
          </div>

          {inspectedOpCode ? (
            renderIndividualPlanilla(individualRecord, true)
          ) : (
            <div className="gtl-card">
              <div className="gtl-table-scroll-20">
                <table className="gtl-table gtl-ventas-mes-table">
                  <thead>
                    <tr>
                      <th
                        className="gtl-sticky-col"
                        style={{ left: 0, minWidth: '210px', width: '210px', textAlign: 'left', zIndex: 8 }}
                      >
                        Asesor
                      </th>
                      <th
                        className="gtl-sticky-col"
                        style={{ left: '210px', minWidth: '130px', width: '130px', textAlign: 'center', zIndex: 8 }}
                      >
                        PEROP1AM
                      </th>
                      <th
                        className="gtl-sticky-col"
                        style={{ left: '340px', minWidth: '78px', width: '78px', textAlign: 'center', zIndex: 8 }}
                      >
                        Horas
                      </th>
                      <th
                        className="gtl-sticky-col gtl-sticky-edge"
                        style={{ left: '418px', minWidth: '68px', width: '68px', textAlign: 'center', zIndex: 8 }}
                      >
                        Faltas
                      </th>
                      {DAYS_01_31.map((d) => (
                        <th key={d} style={{ textAlign: 'center', minWidth: '46px', padding: '8px 4px' }}>
                          {d}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {loadingSnapshot ? (
                      <tr>
                        <td colSpan={35} style={{ textAlign: 'center', padding: '26px', color: 'var(--text-secondary)' }}>
                          Cargando respaldo mensual...
                        </td>
                      </tr>
                    ) : filteredHistoryRows.length === 0 ? (
                      <tr>
                        <td colSpan={35} style={{ textAlign: 'center', padding: '26px', color: 'var(--text-secondary)' }}>
                          No hay datos de planilla disponibles para este período.
                        </td>
                      </tr>
                    ) : (
                      filteredHistoryRows.map((row) => (
                        <tr
                          key={row.operatorCode || row.asesor}
                          className="clickable-row"
                          onClick={() => setInspectedOpCode(row.operatorCode)}
                          title={`Ver detalle de ${row.asesor}`}
                        >
                          <td
                            className="gtl-sticky-col"
                            style={{ left: 0, minWidth: '210px', width: '210px', textAlign: 'left', whiteSpace: 'nowrap', fontWeight: 700 }}
                          >
                            <div style={{ textDecoration: 'underline', textDecorationColor: 'var(--accent-Warm)', textUnderlineOffset: '3px' }}>
                              {row.asesor}
                            </div>
                            {histTL === 'Todos' && (
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>
                                {row.teamLeader}
                              </div>
                            )}
                          </td>
                          <td
                            className="gtl-sticky-col"
                            style={{ left: '210px', minWidth: '130px', width: '130px', textAlign: 'center', fontFamily: 'monospace', fontSize: '12px' }}
                          >
                            {row.operatorCode}
                          </td>
                          <td
                            className="gtl-sticky-col"
                            style={{ left: '340px', minWidth: '78px', width: '78px', textAlign: 'center', fontWeight: 800, color: 'var(--accent-Warm)' }}
                          >
                            {row.summary.totalHours}h
                          </td>
                          <td
                            className="gtl-sticky-col gtl-sticky-edge"
                            style={{ left: '418px', minWidth: '68px', width: '68px', textAlign: 'center' }}
                          >
                            <span className={`gtl-badge ${row.summary.absences > 0 ? 'gtl-badge-red' : 'gtl-badge-green'}`}>
                              {row.summary.absences}
                            </span>
                          </td>
                          {DAYS_01_31.map((d) => {
                            const val = row.days?.[d] || '';
                            const st = getDayCellBadgeStyle(val);
                            return (
                              <td
                                key={d}
                                style={{
                                  textAlign: 'center',
                                  padding: '8px 4px',
                                  fontWeight: 700,
                                  fontSize: '12px',
                                  background: st.bg,
                                  color: st.color,
                                }}
                              >
                                {val}
                              </td>
                            );
                          })}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* MINI MODAL FLOTANTE PARA EDITAR OBSERVACIÓN */}
      {obsModalRow && (() => {
        const activeRow = dailyRows.find((r) => r.operatorCode === obsModalRow.operatorCode);
        const obsValue = activeRow ? activeRow.observation : '';
        return (
          <div
            onClick={() => setObsModalRow(null)}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 1500,
              background: 'rgba(2, 6, 23, 0.55)',
              backdropFilter: 'blur(4px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px',
            }}
          >
            <div
              className="gtl-card"
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: '400px',
                marginBottom: 0,
                padding: '16px 18px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-primary)' }}>
                    📝 Observación
                  </div>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', fontWeight: 600 }}>
                    {obsModalRow.operador} • {obsModalRow.operatorCode}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setObsModalRow(null)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--text-muted)',
                    cursor: 'pointer',
                    padding: '4px',
                    display: 'inline-flex',
                  }}
                  title="Cerrar"
                >
                  <X size={16} />
                </button>
              </div>

              <textarea
                className="gtl-input"
                rows={4}
                autoFocus
                placeholder="Escribe una observación para RRHH..."
                value={obsValue}
                onChange={(e) =>
                  updateRowEdit(obsModalRow.operatorCode, { observation: e.target.value })
                }
                style={{ width: '100%', resize: 'vertical', fontSize: '13px', lineHeight: 1.45 }}
              />

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button
                  type="button"
                  className="gtl-btn-primary"
                  onClick={() => setObsModalRow(null)}
                  style={{ padding: '6px 14px', fontSize: '12px' }}
                >
                  Listo
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </>
  );
}
