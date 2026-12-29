import { useEffect, useMemo, useRef, useState } from 'react';
import html2canvas from 'html2canvas';
import {
  Camera,
  ExternalLink,
  RotateCcw,
  RefreshCw,
  Clock,
} from 'lucide-react';
import { supabase } from '../utils/supabaseClient';
import { usePersistedState } from '../hooks/usePersistedState';

const COUNTRY_FLAG_URLS = {
  CHILE: 'https://flagcdn.com/w40/cl.png',
  COLOMBIA: 'https://flagcdn.com/w40/co.png',
  'COSTA RICA': 'https://flagcdn.com/w40/cr.png',
  ECUADOR: 'https://flagcdn.com/w40/ec.png',
  MEXICO: 'https://flagcdn.com/w40/mx.png',
  PARAGUAY: 'https://flagcdn.com/w40/py.png',
  PERU: 'https://flagcdn.com/w40/pe.png',
  URUGUAY: 'https://flagcdn.com/w40/uy.png',
};

function FlagImg({ country }) {
  const url = COUNTRY_FLAG_URLS[String(country || '').trim().toUpperCase()];
  if (!url) return null;
  return (
    <img
      src={url}
      alt={country}
      crossOrigin="anonymous"
      style={{
        width: '22px',
        height: '15px',
        objectFit: 'cover',
        borderRadius: '3px',
        boxShadow: '0 1px 2px rgba(0,0,0,0.15)',
        verticalAlign: 'middle',
        marginRight: '8px',
        flexShrink: 0,
        display: 'inline-block',
      }}
    />
  );
}

const CAMPAIGN_COUNTRIES = [
  'CHILE',
  'COLOMBIA',
  'COSTA RICA',
  'ECUADOR',
  'MEXICO',
  'PARAGUAY',
  'PERU',
  'URUGUAY',
];

const BI_CHECK_URL = 'https://bi.2wcall.com/l/1F';
const DRAFT_STORAGE_KEY = 'gtl_reporte_campanas_draft';
const ORDENES_QUEUES_STORAGE_KEY = 'gestiontl_oc_queues';
const ORDERS_PER_OP_HOUR = 30;
const QUEUE_PRIORITY_LEVELS = ['2-2', '3-3', '4-4', '5-2'];

function formatCountryTitle(country) {
  return String(country || '')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function detectQueueLevel(queueName) {
  const n = norm(queueName);
  if (/\b1-1\b/.test(n)) return '1-1';
  if (/\b2-2\b/.test(n)) return '2-2';
  if (/\b3-3\b/.test(n)) return '3-3';
  if (/\b4-4\b/.test(n)) return '4-4';
  if (/\b5-2\b/.test(n)) return '5-2';
  return '';
}

const HOUR_SLOTS = Array.from({ length: 18 }, (_, i) => i + 6); // 6 am .. 11 pm

const getOperationalHourOrder = (hourSlot) => {
  const hour = parseInt(String(hourSlot ?? '0').split(':')[0], 10);
  if (!Number.isFinite(hour)) return 99;
  // El día operativo arranca a las 19:00 (7 PM):
  // 19:00 -> 0, 20:00 -> 1, 21:00 -> 2, 22:00 -> 3, 23:00 -> 4
  // 00:00 -> 5 ... 07:00 -> 12 ... 13:00 -> 18 ... 18:00 -> 23
  return hour >= 19 ? hour - 19 : hour + 5;
};

function formatHourLabel(hour24) {
  const h = Number(hour24);
  if (!Number.isFinite(h)) return '';
  const normalized = ((Math.floor(h) % 24) + 24) % 24;
  if (normalized === 0) return '12 am';
  if (normalized < 12) return `${normalized} am`;
  if (normalized === 12) return '12 pm';
  return `${normalized - 12} pm`;
}

function getCountrySnapshotObj(countriesData, countryName) {
  if (!countriesData || typeof countriesData !== 'object') return null;
  const upper = String(countryName || '').toUpperCase();
  const lower = upper.toLowerCase();
  return countriesData[upper] || countriesData[lower] || null;
}

function readDraftFromStorage() {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function renderDelta(current, previous, { decimals = 0, suffix = '', invertGood = false } = {}) {
  if (previous === null || previous === undefined || !Number.isFinite(previous)) return null;
  const diff = current - previous;
  if (Math.abs(diff) < (decimals > 0 ? 0.05 : 1)) return null;
  const isUp = diff > 0;
  const isGood = invertGood ? !isUp : isUp;
  const absText = decimals > 0 ? Math.abs(diff).toFixed(decimals) : String(Math.round(Math.abs(diff)));
  return (
    <span
      style={{
        display: 'inline-block',
        marginLeft: '4px',
        fontSize: '10px',
        fontWeight: 800,
        color: isGood ? 'var(--badge-green-text)' : 'var(--badge-red-text)',
        whiteSpace: 'nowrap',
      }}
    >
      {isUp ? `▲+${absText}${suffix}` : `▼-${absText}${suffix}`}
    </span>
  );
}

function build2wcallQueueUrl(isoDate) {
  const [y = '2026', m = '01', d = '01'] = String(isoDate || '').split('-');
  const range = `${y}%2F${m}%2F${d}+-+${y}%2F${m}%2F${d}`;
  return `https://panel.2wcall.com/stats/queue/index?QueueSearch%5Bcountries%5D%5B%5D=26&QueueSearch%5Bcountries%5D%5B%5D=28&QueueSearch%5Bcountries%5D%5B%5D=67&QueueSearch%5Bcountries%5D%5B%5D=88&QueueSearch%5Bcountries%5D%5B%5D=3&QueueSearch%5Bcountries%5D%5B%5D=84&QueueSearch%5Bcountries%5D%5B%5D=39&QueueSearch%5Bcountries%5D%5B%5D=96&QueueSearch%5Bdate_type%5D=partner_created_at&QueueSearch%5Bdate_range%5D=${range}&QueueSearch%5Bpartner_id%5D=`;
}

function getLimaDateInfo(offsetDays = 0) {
  const base = new Date();
  const target = new Date(base.getTime() + offsetDays * 86400000);
  try {
    const isoDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Lima',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(target);
    const displayDate = new Intl.DateTimeFormat('es-PE', {
      timeZone: 'America/Lima',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(target);
    const displayTime = new Intl.DateTimeFormat('es-PE', {
      timeZone: 'America/Lima',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(base);
    const hour24 = parseInt(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'America/Lima',
        hour: '2-digit',
        hour12: false,
      }).format(base),
      10
    );
    const minute = parseInt(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'America/Lima',
        minute: '2-digit',
      }).format(base),
      10
    );
    return { isoDate, displayDate, displayTime, hour24, minute };
  } catch {
    const y = target.getFullYear();
    const m = String(target.getMonth() + 1).padStart(2, '0');
    const d = String(target.getDate()).padStart(2, '0');
    return {
      isoDate: `${y}-${m}-${d}`,
      displayDate: `${d}/${m}/${y}`,
      displayTime: base.toLocaleTimeString('es-PE'),
      hour24: base.getHours(),
      minute: base.getMinutes(),
    };
  }
}

function formatIsoToDisplay(iso) {
  const match = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return String(iso || '');
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function detectCurrentShift(hour24, minute) {
  const totalMin = hour24 * 60 + minute;
  if (totalMin >= 7 * 60 && totalMin <= 12 * 60 + 59) {
    return 'Turno Mañana (7-16)';
  }
  if (totalMin >= 13 * 60 && totalMin <= 16 * 60) {
    return 'Traslape 13:00–16:00 (7-16 + 13-22)';
  }
  if (totalMin >= 16 * 60 + 1 && totalMin <= 22 * 60) {
    return 'Turno Tarde (13-22)';
  }
  return 'Cierre / Post-7PM';
}

function norm(val) {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

function isExcludedPostSaleQueue(name) {
  const lower = String(name || '').toLowerCase();
  return (
    lower.includes('ps-auto') ||
    lower.includes('ps auto') ||
    lower.includes('post sale') ||
    lower.includes('postsale') ||
    lower.includes('-ps-')
  );
}

function isPriorityCallQueue(name) {
  return String(name || '').toLowerCase().includes('priority call');
}

function matchCountry(rawText) {
  const clean = norm(rawText);
  if (!clean) return '';
  if (clean.includes('COSTA RICA') || clean.includes('COSTARICA') || clean.startsWith('CR ')) {
    return 'COSTA RICA';
  }
  for (const country of CAMPAIGN_COUNTRIES) {
    if (clean.includes(country)) return country;
  }
  if (clean.includes('PSMEX')) return 'MEXICO';
  return '';
}

function parseIntSafe(val) {
  const clean = String(val ?? '').replace(/[^\d-]/g, '');
  if (!clean) return 0;
  const n = parseInt(clean, 10);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Parser exacto de panel.2wcall.com/stats/queue/index (soporta 1, 2 o 3 páginas pegadas juntas):
 * # | Name | Primary queue | Country | Total | New | Recall | No answer | Approved | Reject | Trash | Duplicate order | System trash | Technical attempt
 */
function parse2wcallQueuesText(rawText) {
  const byCountry = {};
  CAMPAIGN_COUNTRIES.forEach((c) => {
    byCountry[c] = {
      leads: 0,
      newCount: 0,
      recall: 0,
      noAnswer: 0,
      approved: 0,
      reject: 0,
      trash: 0,
      pendingOrders: 0,
      activeFila: '',
      queuePendings: { '1-1': 0, '2-2': 0, '3-3': 0, '4-4': 0, '5-2': 0 },
      queueNames: {},
    };
  });

  if (!rawText || !rawText.trim()) {
    return { byCountry, includedCount: 0, excludedPsCount: 0 };
  }

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => (l.includes('\t') ? l.split('\t') : l.trim().split(/\s{2,}/)).map((c) => c.trim()))
    .filter((row) => row.some((c) => c !== ''));

  // Mapa de columnas por defecto para el formato exacto de 2wcall
  const defaultCols = {
    name: 1,
    country: 3,
    total: 4,
    newCount: 5,
    recall: 6,
    noAnswer: 7,
    approved: 8,
    reject: 9,
    trash: 10,
  };

  let activeCols = { ...defaultCols };
  let includedCount = 0;
  let excludedPsCount = 0;

  for (let r = 0; r < lines.length; r++) {
    const row = lines[r];
    if (row.length < 4) continue;

    const joinedNorm = norm(row.join(' '));
    // Detectar encabezados repetidos (cuando se pegan páginas 1, 2 y 3 juntas)
    if (
      joinedNorm.includes('PRIMARY QUEUE') ||
      (joinedNorm.includes('NAME') && joinedNorm.includes('COUNTRY') && joinedNorm.includes('TOTAL')) ||
      (joinedNorm.includes('APPROVED') && joinedNorm.includes('REJECT') && joinedNorm.includes('TRASH'))
    ) {
      const detected = {};
      row.forEach((cell, idx) => {
        const hn = norm(cell);
        if (hn === 'NAME' || hn === 'NOMBRE') detected.name = idx;
        else if (hn === 'COUNTRY' || hn === 'PAIS') detected.country = idx;
        else if (hn === 'TOTAL' || hn === 'LEADS') detected.total = idx;
        else if (hn === 'NEW') detected.newCount = idx;
        else if (hn === 'RECALL') detected.recall = idx;
        else if (hn.includes('NO ANSWER') || hn.includes('NO ANS')) detected.noAnswer = idx;
        else if (hn.includes('APPROV')) detected.approved = idx;
        else if (hn.includes('REJECT')) detected.reject = idx;
        else if (hn === 'TRASH') detected.trash = idx;
      });
      if (Object.keys(detected).length >= 5) {
        activeCols = { ...defaultCols, ...detected };
      }
      continue;
    }

    // Saltar filas de totales o paginación
    const firstNorm = norm(row[0]);
    if (firstNorm === 'TOTAL' || firstNorm.startsWith('TOTAL ') || firstNorm.startsWith('SHOWING ')) {
      continue;
    }

    // Determinar columna de Name y Country
    const hasRowNumber = /^\d+$/.test(String(row[0] || '').trim());
    const nameCol = hasRowNumber ? activeCols.name : 0;
    const colOffset = hasRowNumber ? 0 : -1;

    const queueName = String(row[nameCol] || '').trim();
    if (!queueName) continue;

    // REGLA ESTRICTA: excluir siempre PS-Auto / Post Sale / -PS-
    if (isExcludedPostSaleQueue(queueName)) {
      excludedPsCount += 1;
      continue;
    }

    const countryCell = row[activeCols.country + colOffset] || '';
    const country = matchCountry(countryCell) || matchCountry(queueName);
    if (!country || !byCountry[country]) continue;

    const total = parseIntSafe(row[activeCols.total + colOffset]);
    const newCount = parseIntSafe(row[activeCols.newCount + colOffset]);
    const recall = parseIntSafe(row[activeCols.recall + colOffset]);
    const noAnswer = parseIntSafe(row[activeCols.noAnswer + colOffset]);
    const approved = parseIntSafe(row[activeCols.approved + colOffset]);
    const reject = parseIntSafe(row[activeCols.reject + colOffset]);
    const trash = parseIntSafe(row[activeCols.trash + colOffset]);
    const rowPending = newCount + recall + noAnswer;

    const bucket = byCountry[country];
    bucket.leads += total;
    bucket.newCount += newCount;
    bucket.recall += recall;
    bucket.noAnswer += noAnswer;
    bucket.approved += approved;
    bucket.reject += reject;
    bucket.trash += trash;
    bucket.pendingOrders += rowPending;
    includedCount += 1;

    // Acumular órdenes pendientes por nivel de fila (excluyendo siempre PS-Auto)
    const lvl = detectQueueLevel(queueName);
    if (lvl) {
      bucket.queuePendings[lvl] = (bucket.queuePendings[lvl] || 0) + rowPending;
      if (!isPriorityCallQueue(queueName) && !bucket.queueNames[lvl]) {
        bucket.queueNames[lvl] = queueName;
      }
    }
  }

  // Resolver FILA activa por país con regla prioritaria de NEW / 1-1 -> 2-2 -> 3-3 -> 4-4 -> 5-2
  CAMPAIGN_COUNTRIES.forEach((country) => {
    const bucket = byCountry[country];
    const title = formatCountryTitle(country);
    if (bucket.newCount > 0 || (bucket.queuePendings['1-1'] || 0) > 0) {
      bucket.activeFila = `${title} 1-1`;
      return;
    }
    const nextLvl = QUEUE_PRIORITY_LEVELS.find((lvl) => (bucket.queuePendings[lvl] || 0) > 0);
    if (nextLvl) {
      bucket.activeFila = bucket.queueNames[nextLvl] || `${title} ${nextLvl}`;
      return;
    }
    bucket.activeFila = '';
  });

  return { byCountry, includedCount, excludedPsCount };
}

const parseBiUsd = (cell) => {
  const cleaned = String(cell || '')
    .replace(/\$/g, '')
    .replace(/\s+/g, '')
    .replace(',', '.')
    .trim();
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? num : null;
};

function parseBiCheckText(rawText) {
  const map = {};
  if (!rawText || !rawText.trim()) return map;

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => (l.includes('\t') ? l.split('\t') : l.trim().split(/\s{2,}/)).map((c) => c.trim()))
    .filter((row) => row.some((c) => c !== ''));

  for (let r = 0; r < lines.length; r++) {
    const row = lines[r];
    if (row.length < 2) continue;

    // Identificar el país desde la primera columna
    const country = matchCountry(row[0]);
    if (!country) continue;

    // Buscar la primera celda de la fila que empiece con '$' (Avg Price USD)
    const usdCell = row.find((c) => /^\s*\$/.test(String(c || '')));
    if (usdCell === undefined) continue;

    const parsed = parseBiUsd(usdCell);
    if (parsed !== null) {
      map[country] = parsed;
    }
  }

  return map;
}

const OFFICIAL_QUEUE_SUFFIXES = [
  '1-1 PRIORITY CALL',
  '1-1',
  '2-2',
  '3-3',
  '4-4',
  '5-2',
];

function isOfficialCountryQueue(queueName, country) {
  const qNorm = norm(queueName);
  const cNorm = norm(country);
  if (!qNorm || !cNorm) return false;
  return OFFICIAL_QUEUE_SUFFIXES.some((suffix) => qNorm === `${cNorm} ${suffix}`);
}

function summarizeControlColasNoPs(queuesArray = []) {
  const byCountry = {};
  CAMPAIGN_COUNTRIES.forEach((c) => {
    byCountry[c] = {
      orders: 0,
      fila: '',
      opsReales: 0,
      queuePendings: { '1-1': 0, '2-2': 0, '3-3': 0, '4-4': 0, '5-2': 0 },
      queueNames: {},
      validOpGe: [],
    };
  });

  (Array.isArray(queuesArray) ? queuesArray : []).forEach((q) => {
    const qName = String(q?.name || q?.queue || q?.cola || '').trim();
    if (!qName || isExcludedPostSaleQueue(qName)) return;

    const country = matchCountry(q?.country || q?.pais || qName);
    if (!country || !byCountry[country]) return;

    // Considerar únicamente las 6 colas oficiales de operación del país
    if (!isOfficialCountryQueue(qName, country)) return;

    const orders = parseIntSafe(
      q?.orders ?? q?.pending ?? q?.remaining ?? q?.ordersRemaining ?? q?.ordenes ?? q?.orLi ?? q?.total ?? 0
    );
    const bucket = byCountry[country];
    bucket.orders += orders;

    const lvl = detectQueueLevel(qName);
    if (lvl) {
      bucket.queuePendings[lvl] = (bucket.queuePendings[lvl] || 0) + orders;
      if (!isPriorityCallQueue(qName) && !bucket.queueNames[lvl]) {
        bucket.queueNames[lvl] = qName;
      }
    }

    const rawOpGe = q?.opGe;
    if (rawOpGe !== null && rawOpGe !== undefined && rawOpGe !== '') {
      const numOpGe = Number(rawOpGe);
      if (Number.isFinite(numOpGe) && numOpGe > 0) {
        bucket.validOpGe.push(numOpGe);
      }
    }
  });

  CAMPAIGN_COUNTRIES.forEach((country) => {
    const bucket = byCountry[country];
    const title = formatCountryTitle(country);

    // Promedio redondeado de OP GE (> 0) únicamente sobre las 6 colas oficiales
    bucket.opsReales =
      bucket.validOpGe.length > 0
        ? Math.round(bucket.validOpGe.reduce((a, b) => a + b, 0) / bucket.validOpGe.length)
        : 0;

    // FILA fallback desde Control de Colas: 1-1 -> 2-2 -> 3-3 -> 4-4 -> 5-2
    if ((bucket.queuePendings['1-1'] || 0) > 0) {
      bucket.fila = `${title} 1-1`;
    } else {
      const nextLvl = QUEUE_PRIORITY_LEVELS.find((lvl) => (bucket.queuePendings[lvl] || 0) > 0);
      bucket.fila = nextLvl ? bucket.queueNames[nextLvl] || `${title} ${nextLvl}` : '';
    }
  });

  return byCountry;
}

export default function ReporteCampanas({
  currentOperatorCode = '',
  userRole = 'tl',
  displayUserName = '',
}) {
  const reportRef = useRef(null);
  const matrixRef = useRef(null);
  const dateInputRef = useRef(null);

  const [subTab, setSubTab] = usePersistedState('gtl_campanas_subtab', 'principal'); // 'principal' | 'seguimiento'
  const [matrixMetric, setMatrixMetric] = useState('approvePct'); // 'approvePct' | 'checkUsd' | 'leads' | 'noAnsPct'
  const [selectedHourSlot, setSelectedHourSlot] = useState(() => {
    const h = getLimaDateInfo(0).hour24;
    return h >= 6 && h <= 23 ? h : 17;
  });
  const [hourlyUpdates, setHourlyUpdates] = useState([]);
  const [loadingHourly, setLoadingHourly] = useState(false);
  const [savingHourly, setSavingHourly] = useState(false);
  const [hourlyNotice, setHourlyNotice] = useState({ type: '', text: '' });
  const [sharedMeta, setSharedMeta] = useState(null);
  const prevDateRef = useRef(null);

  const [mode, setMode] = useState(() => {
    const draft = readDraftFromStorage();
    if (draft?.mode === 'post7pm') return 'post7pm';
    return 'horario';
  });
  const [selectedDate, setSelectedDate] = useState(() => {
    const draft = readDraftFromStorage();
    return draft?.selectedDate || getLimaDateInfo(0).isoDate;
  });
  const [queuesRawText, setQueuesRawText] = useState(() => {
    const draft = readDraftFromStorage();
    return typeof draft?.raw2wcall === 'string' ? draft.raw2wcall : '';
  });
  const [biRawText, setBiRawText] = useState(() => {
    const draft = readDraftFromStorage();
    return typeof draft?.rawBi === 'string' ? draft.rawBi : '';
  });
  const [wfmOverrides, setWfmOverrides] = useState(() => {
    const draft = readDraftFromStorage();
    return draft?.manualOverrides && typeof draft.manualOverrides === 'object'
      ? draft.manualOverrides
      : {};
  });
  const [compareHourSlot, setCompareHourSlot] = useState('');

  // Persistencia automática del borrador de trabajo
  useEffect(() => {
    try {
      localStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({
          mode: mode === 'post7pm' ? 'post7pm' : 'hourly',
          selectedDate,
          raw2wcall: queuesRawText,
          rawBi: biRawText,
          manualOverrides: wfmOverrides,
        })
      );
    } catch {
      // Silencioso
    }
  }, [mode, selectedDate, queuesRawText, biRawText, wfmOverrides]);

  const activeCompareSnapshot = useMemo(() => {
    if (!compareHourSlot) return null;
    const match = hourlyUpdates.find((u) => String(u.hour_slot) === String(compareHourSlot));
    if (!match) return null;
    return {
      countries: match.countries_data || {},
      totals: match.totals_data || {},
      label: match.hour_label || formatHourLabel(match.hour_slot),
    };
  }, [hourlyUpdates, compareHourSlot]);
  const [sharedQueues, setSharedQueues] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(ORDENES_QUEUES_STORAGE_KEY) || '[]');
    } catch {
      return [];
    }
  });
  const [loadingShared, setLoadingShared] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [imgStatus, setImgStatus] = useState('');
  const [imgMsg, setImgMsg] = useState('');
  const [clock, setClock] = useState(() => getLimaDateInfo(0));

  useEffect(() => {
    const id = setInterval(() => {
      setClock(getLimaDateInfo(0));
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const loadSharedQueues = async () => {
    setLoadingShared(true);
    try {
      if (supabase) {
        const { data, error } = await supabase
          .from('ordenes_campanas_state')
          .select('control_colas')
          .eq('id', 'global')
          .maybeSingle();
        if (!error && data && Array.isArray(data.control_colas)) {
          setSharedQueues(data.control_colas);
          try {
            localStorage.setItem(ORDENES_QUEUES_STORAGE_KEY, JSON.stringify(data.control_colas));
          } catch {
            // Silencioso
          }
          return;
        }
      }
      // Fallback a localStorage si Supabase no devolvió datos
      try {
        const cached = JSON.parse(localStorage.getItem(ORDENES_QUEUES_STORAGE_KEY) || '[]');
        if (Array.isArray(cached)) setSharedQueues(cached);
      } catch {
        // Silencioso
      }
    } catch (err) {
      console.error('Error cargando ordenes_campanas_state:', err);
    } finally {
      setLoadingShared(false);
    }
  };

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    supabase
      .from('ordenes_campanas_state')
      .select('control_colas')
      .eq('id', 'global')
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (!error && data && Array.isArray(data.control_colas)) {
          setSharedQueues(data.control_colas);
          try {
            localStorage.setItem(ORDENES_QUEUES_STORAGE_KEY, JSON.stringify(data.control_colas));
          } catch {
            // Silencioso
          }
        }
      })
      .catch(() => { });
    return () => {
      cancelled = true;
    };
  }, []);

  const fetchHourlyUpdates = async (
    targetDate = selectedDate,
    { applyLatest = true, clearIfEmpty = false } = {}
  ) => {
    if (!supabase || !targetDate) return;
    setLoadingHourly(true);
    try {
      const { data, error } = await supabase
        .from('campaign_hourly_updates')
        .select('*')
        .eq('report_date', targetDate)
        .order('hour_slot', { ascending: true });

      if (error) throw error;
      const list = (Array.isArray(data) ? data : []).sort(
        (a, b) => getOperationalHourOrder(a.hour_slot) - getOperationalHourOrder(b.hour_slot)
      );
      setHourlyUpdates(list);

      if (list.length > 0) {
        // Tomar el corte compartido más reciente por updated_at (o último en orden operativo)
        const latest = [...list].sort((a, b) => {
          const tA = a.updated_at ? new Date(a.updated_at).getTime() : 0;
          const tB = b.updated_at ? new Date(b.updated_at).getTime() : 0;
          if (tB !== tA) return tB - tA;
          return getOperationalHourOrder(b.hour_slot) - getOperationalHourOrder(a.hour_slot);
        })[0];

        setSharedMeta({
          updatedBy: latest.updated_by || 'TL',
          updatedAt: latest.updated_at || '',
          hourLabel: latest.hour_label || formatHourLabel(latest.hour_slot),
        });

        if (applyLatest) {
          if (latest.mode === 'post7pm' || latest.mode === 'horario') {
            setMode(latest.mode);
          }
          if (typeof latest.raw_2wcall === 'string') {
            setQueuesRawText(latest.raw_2wcall);
          }
          if (typeof latest.raw_bi === 'string') {
            setBiRawText(latest.raw_bi);
          }
          if (latest.manual_overrides && typeof latest.manual_overrides === 'object') {
            setWfmOverrides(latest.manual_overrides);
          }
        }
      } else {
        setSharedMeta(null);
        if (clearIfEmpty) {
          setQueuesRawText('');
          setBiRawText('');
          setWfmOverrides({});
        }
        setCompareHourSlot('');
      }
    } catch (err) {
      console.error('Error cargando campaign_hourly_updates:', err);
    } finally {
      setLoadingHourly(false);
    }
  };

  useEffect(() => {
    const dateChanged = prevDateRef.current !== null && prevDateRef.current !== selectedDate;
    prevDateRef.current = selectedDate;
    fetchHourlyUpdates(selectedDate, { applyLatest: true, clearIfEmpty: dateChanged });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate]);

  const handleSelectMode = (nextMode) => {
    setMode(nextMode);
    if (nextMode === 'post7pm') {
      setSelectedDate(getLimaDateInfo(1).isoDate);
    } else {
      setSelectedDate(getLimaDateInfo(0).isoDate);
    }
  };

  const queue2wcallUrl = useMemo(
    () => build2wcallQueueUrl(selectedDate),
    [selectedDate]
  );
  const shiftLabel = useMemo(
    () => detectCurrentShift(clock.hour24, clock.minute),
    [clock.hour24, clock.minute]
  );
  const parsed2wcall = useMemo(
    () => parse2wcallQueuesText(queuesRawText),
    [queuesRawText]
  );
  const parsedBiChecks = useMemo(
    () => (mode === 'horario' ? parseBiCheckText(biRawText) : {}),
    [mode, biRawText]
  );
  const ordenesFallback = useMemo(
    () => summarizeControlColasNoPs(sharedQueues),
    [sharedQueues]
  );

  const rows = useMemo(() => {
    const hasPastedQueues = parsed2wcall.includedCount > 0;
    return CAMPAIGN_COUNTRIES.map((country) => {
      const q = parsed2wcall.byCountry[country];
      const fb = ordenesFallback[country] || { orders: 0, fila: '', opsReales: 0 };
      const ov = wfmOverrides[country] || {};

      // Órdenes pendientes = New + Recall + No answer (sin PS-Auto) cuando hay pegado 2wcall
      const defaultOrders = hasPastedQueues ? q.pendingOrders : fb.orders;
      const defaultFila = hasPastedQueues ? q.activeFila : fb.fila || '';
      const defaultOps = fb.opsReales || 0;

      const orders = ov.orders !== undefined ? parseIntSafe(ov.orders) : defaultOrders;
      const fila = ov.fila !== undefined ? ov.fila : defaultFila;
      const opsOnline =
        ov.opsOnline !== undefined ? parseIntSafe(ov.opsOnline) : defaultOps;

      const recallPct = q.leads > 0 ? (q.recall / q.leads) * 100 : 0;
      const noAnsPct = q.leads > 0 ? (q.noAnswer / q.leads) * 100 : 0;
      const approvePct = q.leads > 0 ? (q.approved / q.leads) * 100 : 0;
      const rejectPct = q.leads > 0 ? (q.reject / q.leads) * 100 : 0;
      const trashPct = q.leads > 0 ? (q.trash / q.leads) * 100 : 0;
      const checkUsd =
        parsedBiChecks[country] !== undefined ? parsedBiChecks[country] : null;
      const falta30 = Math.round((0.3 * q.leads - q.approved) * 10) / 10;

      const opsRequeridos = orders > 0 ? Math.ceil(orders / ORDERS_PER_OP_HOUR) : 0;
      const opsDiff = opsOnline - opsRequeridos;

      return {
        country,
        leads: q.leads,
        newCount: q.newCount,
        recall: q.recall,
        noAnswer: q.noAnswer,
        approved: q.approved,
        reject: q.reject,
        trash: q.trash,
        recallPct,
        noAnsPct,
        approvePct,
        rejectPct,
        trashPct,
        checkUsd,
        falta30,
        orders,
        fila,
        opsOnline,
        opsDiff,
      };
    });
  }, [parsed2wcall, parsedBiChecks, ordenesFallback, wfmOverrides]);

  const totals = useMemo(() => {
    let leads = 0;
    let newCount = 0;
    let recall = 0;
    let noAnswer = 0;
    let approved = 0;
    let reject = 0;
    let trash = 0;
    let orders = 0;
    let opsOnline = 0;
    let checkSum = 0;
    let checkCount = 0;
    let weightedCheckNum = 0;
    let weightedCheckDen = 0;

    rows.forEach((r) => {
      leads += r.leads;
      newCount += r.newCount;
      recall += r.recall;
      noAnswer += r.noAnswer;
      approved += r.approved;
      reject += r.reject;
      trash += r.trash;
      orders += r.orders;
      opsOnline += r.opsOnline;
      if (r.checkUsd !== null && r.checkUsd > 0) {
        checkSum += r.checkUsd;
        checkCount += 1;
        if (r.approved > 0) {
          weightedCheckNum += r.approved * r.checkUsd;
          weightedCheckDen += r.approved;
        }
      }
    });

    const avgCheck =
      weightedCheckDen > 0
        ? weightedCheckNum / weightedCheckDen
        : checkCount > 0
          ? checkSum / checkCount
          : 0;

    return {
      leads,
      newCount,
      recall,
      recallPct: leads > 0 ? (recall / leads) * 100 : 0,
      noAnswer,
      noAnsPct: leads > 0 ? (noAnswer / leads) * 100 : 0,
      approved,
      approvePct: leads > 0 ? (approved / leads) * 100 : 0,
      rejectPct: leads > 0 ? (reject / leads) * 100 : 0,
      trashPct: leads > 0 ? (trash / leads) * 100 : 0,
      avgCheck,
      falta30: Math.round((0.3 * leads - approved) * 10) / 10,
      orders,
      opsOnline,
    };
  }, [rows]);

  const updateWfmOverride = (country, field, value) => {
    setWfmOverrides((prev) => ({
      ...prev,
      [country]: { ...(prev[country] || {}), [field]: value },
    }));
  };

  const captureCanvas = async () => {
    if (!reportRef.current) return null;
    setIsCapturing(true);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    try {
      return await html2canvas(reportRef.current, {
        scale: 2,
        useCORS: true,
        logging: false,
      });
    } finally {
      setIsCapturing(false);
    }
  };

  const handleCopyPng = async () => {
    setImgStatus('');
    setImgMsg('');
    try {
      const canvas = await captureCanvas();
      if (!canvas) return;
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('No se pudo generar el PNG.');
      if (navigator.clipboard && typeof window.ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
        setImgStatus('copied');
        setImgMsg('Imagen PNG copiada al portapapeles.');
      } else {
        throw new Error('Tu navegador bloquea el copiado de imágenes.');
      }
    } catch (err) {
      setImgStatus('error');
      setImgMsg(err?.message || 'Error al copiar imagen.');
    } finally {
      setTimeout(() => {
        setImgStatus('');
        setImgMsg('');
      }, 3000);
    }
  };

  const handleClear = () => {
    setQueuesRawText('');
    setBiRawText('');
    setWfmOverrides({});
  };

  const handleUploadHourlyUpdate = async () => {
    if (!supabase) return;
    setSavingHourly(true);
    setHourlyNotice({ type: '', text: '' });

    const hourSlotNum = Number(selectedHourSlot);
    const hourLabel = formatHourLabel(hourSlotNum);

    const countriesData = {};
    rows.forEach((r) => {
      countriesData[r.country] = {
        leads: r.leads,
        newCount: r.newCount,
        recall: r.recall,
        recallPct: Number(r.recallPct.toFixed(2)),
        noAnswer: r.noAnswer,
        noAnsPct: Number(r.noAnsPct.toFixed(2)),
        approved: r.approved,
        approve: r.approved,
        approvePct: Number(r.approvePct.toFixed(2)),
        rejectPct: Number(r.rejectPct.toFixed(2)),
        trashPct: Number(r.trashPct.toFixed(2)),
        checkUsd: r.checkUsd !== null ? Number(r.checkUsd.toFixed(2)) : null,
        falta30: r.falta30,
        orders: r.orders,
        ordersRemaining: r.orders,
        fila: r.fila,
        opsOnline: r.opsOnline,
        opsDiff: r.opsDiff,
      };
    });

    const totalsData = {
      leads: totals.leads,
      newCount: totals.newCount,
      recall: totals.recall,
      recallPct: Number(totals.recallPct.toFixed(2)),
      noAnswer: totals.noAnswer,
      noAnsPct: Number(totals.noAnsPct.toFixed(2)),
      approved: totals.approved,
      approve: totals.approved,
      approvePct: Number(totals.approvePct.toFixed(2)),
      rejectPct: Number(totals.rejectPct.toFixed(2)),
      trashPct: Number(totals.trashPct.toFixed(2)),
      avgCheck: totals.avgCheck > 0 ? Number(totals.avgCheck.toFixed(2)) : 0,
      checkUsd: totals.avgCheck > 0 ? Number(totals.avgCheck.toFixed(2)) : 0,
      falta30: totals.falta30,
      orders: totals.orders,
      ordersRemaining: totals.orders,
      opsOnline: totals.opsOnline,
    };

    try {
      const payload = {
        report_date: selectedDate,
        hour_slot: hourSlotNum,
        hour_label: hourLabel,
        mode: mode === 'post7pm' ? 'post7pm' : 'horario',
        raw_2wcall: queuesRawText,
        raw_bi: biRawText,
        manual_overrides: wfmOverrides,
        countries_data: countriesData,
        totals_data: totalsData,
        updated_by: displayUserName || currentOperatorCode || userRole || 'TL',
        updated_at: new Date().toISOString(),
      };

      const { error } = await supabase
        .from('campaign_hourly_updates')
        .upsert(payload, { onConflict: 'report_date,hour_slot' });

      if (error) throw error;

      await fetchHourlyUpdates(selectedDate, { applyLatest: false });
      setHourlyNotice({
        type: 'ok',
        text: `✅ Actualización de las ${hourLabel} guardada para todos`,
      });
    } catch (err) {
      console.error('Error guardando actualización horaria:', err);
      setHourlyNotice({
        type: 'err',
        text: `Error al guardar: ${err?.message || 'revisa permisos de campaign_hourly_updates'}`,
      });
    } finally {
      setSavingHourly(false);
      setTimeout(() => {
        setHourlyNotice({ type: '', text: '' });
      }, 4500);
    }
  };

  const handleCopyMatrixPng = async () => {
    if (!matrixRef.current) return;
    setImgStatus('');
    setImgMsg('');
    setIsCapturing(true);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    try {
      const canvas = await html2canvas(matrixRef.current, {
        scale: 2,
        useCORS: true,
        logging: false,
      });
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('No se pudo generar el PNG.');
      if (navigator.clipboard && typeof window.ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
        setImgStatus('copied');
        setImgMsg('Matriz horaria PNG copiada al portapapeles.');
      } else {
        throw new Error('Tu navegador bloquea el copiado de imágenes.');
      }
    } catch (err) {
      setImgStatus('error');
      setImgMsg(err?.message || 'Error al copiar imagen.');
    } finally {
      setIsCapturing(false);
      setTimeout(() => {
        setImgStatus('');
        setImgMsg('');
      }, 3000);
    }
  };

  const getApproveBadgeStyle = (pct) => {
    if (pct >= 30) {
      return { bg: 'var(--badge-green-bg)', color: 'var(--badge-green-text)' };
    }
    if (pct >= 20) {
      return { bg: 'var(--badge-amber-bg)', color: 'var(--badge-amber-text)' };
    }
    return { bg: 'var(--badge-red-bg)', color: 'var(--badge-red-text)' };
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', width: '100%' }}>
      {/* BARRA SUPERIOR DE CONTROLES (FUERA DE LA CAPTURA PNG) */}
      <div className="gtl-card" data-html2canvas-ignore="true" style={{ marginBottom: 0 }}>
        {/* Selector de sub-vistas + Info compartida + Actualizar vista */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px',
            paddingBottom: '10px',
            marginBottom: '12px',
            borderBottom: '1px solid var(--border-color)',
          }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`gtl-btn-secondary ${subTab === 'principal' ? 'active' : ''}`}
              onClick={() => setSubTab('principal')}
              style={{ borderRadius: '999px', padding: '7px 14px', fontSize: '12.5px', fontWeight: 700 }}
            >
              📊 Reporte Principal
            </button>
            <button
              type="button"
              className={`gtl-btn-secondary ${subTab === 'seguimiento' ? 'active' : ''}`}
              onClick={() => setSubTab('seguimiento')}
              style={{ borderRadius: '999px', padding: '7px 14px', fontSize: '12.5px', fontWeight: 700 }}
            >
              📈 Seguimiento por Hora
              {hourlyUpdates.length > 0 && (
                <span
                  style={{
                    marginLeft: '6px',
                    padding: '1px 6px',
                    borderRadius: '999px',
                    fontSize: '11px',
                    background: 'rgba(6, 182, 212, 0.18)',
                    color: 'var(--accent-Warm)',
                    fontWeight: 800,
                  }}
                >
                  {hourlyUpdates.length}
                </span>
              )}
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {sharedMeta && (
              <span
                style={{
                  fontSize: '11.5px',
                  fontWeight: 700,
                  color: 'var(--text-muted)',
                  padding: '5px 10px',
                  borderRadius: '999px',
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-elevated)',
                }}
              >
                🕒 Último corte: {sharedMeta.hourLabel} ({sharedMeta.updatedBy})
              </span>
            )}

            <button
              type="button"
              className="gtl-btn-secondary"
              onClick={() => {
                fetchHourlyUpdates(selectedDate, { applyLatest: true, clearIfEmpty: false });
                loadSharedQueues();
              }}
              disabled={loadingHourly || loadingShared}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', padding: '7px 12px', fontWeight: 700 }}
              title="Recargar los últimos datos guardados por cualquier TL o Admin"
            >
              <RefreshCw size={13} className={loadingHourly ? 'spin' : ''} />
              <span>{loadingHourly ? 'Actualizando...' : '🔄 Actualizar vista'}</span>
            </button>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px',
            marginBottom: subTab === 'principal' ? '12px' : 0,
          }}
        >
          {/* Selector de modo */}
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`gtl-btn-secondary ${mode === 'horario' ? 'active' : ''}`}
              onClick={() => handleSelectMode('horario')}
              style={{ borderRadius: '999px', padding: '7px 14px', fontSize: '12.5px', fontWeight: 700 }}
            >
              ⏱️ Corte Horario (Hoy)
            </button>
            <button
              type="button"
              className={`gtl-btn-secondary ${mode === 'post7pm' ? 'active' : ''}`}
              onClick={() => handleSelectMode('post7pm')}
              style={{ borderRadius: '999px', padding: '7px 14px', fontSize: '12.5px', fontWeight: 700 }}
            >
              🌙 Post-7PM (Día Rusia +1)
            </button>
          </div>

          {/* Calendario separado + Links dinámicos */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', display: 'inline-flex' }}>
              <input
                ref={dateInputRef}
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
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
                title="Elegir fecha para el link de 2wcall"
              >
                <span aria-hidden="true">📅</span>
                <span>{formatIsoToDisplay(selectedDate)}</span>
              </button>
            </div>

            <a
              href={queue2wcallUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="gtl-btn-secondary"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', textDecoration: 'none', fontSize: '12px', padding: '7px 12px' }}
            >
              <span>Abrir 2wcall</span>
              <ExternalLink size={12} />
            </a>

            {mode === 'horario' && (
              <a
                href={BI_CHECK_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="gtl-btn-secondary"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', textDecoration: 'none', fontSize: '12px', padding: '7px 12px' }}
              >
                <span>📊 Abrir BI (2wcall)</span>
                <ExternalLink size={12} />
              </a>
            )}

            <button
              type="button"
              className="gtl-btn-secondary"
              onClick={loadSharedQueues}
              disabled={loadingShared}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '12px', padding: '7px 10px' }}
              title="Actualizar órdenes y filas desde Órdenes Campañas"
            >
              <RefreshCw size={13} />
              <span>{loadingShared ? '...' : 'Sync Órdenes'}</span>
            </button>
          </div>
        </div>

        {/* Botones de exportación y carga horaria compartida (solo en Reporte Principal) */}
        {subTab === 'principal' && (
          <>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '8px',
                paddingTop: '10px',
                borderTop: '1px solid var(--border-color)',
                marginBottom: '12px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="gtl-btn-primary"
                  onClick={handleCopyPng}
                  disabled={isCapturing}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12.5px' }}
                >
                  <Camera size={14} />
                  <span>{imgStatus === 'copied' ? '✅ Copiado' : '📸 Copiar Reporte'}</span>
                </button>

                {/* Selector de hora + Cargar actualización de la hora (Supabase) */}
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '3px 6px',
                    borderRadius: '10px',
                    border: '1px solid rgba(6, 182, 212, 0.38)',
                    background: 'rgba(6, 182, 212, 0.08)',
                  }}
                >
                  <select
                    className="gtl-select"
                    value={selectedHourSlot}
                    onChange={(e) => setSelectedHourSlot(Number(e.target.value))}
                    style={{ width: 'auto', fontSize: '12px', padding: '4px 8px', fontWeight: 700 }}
                    title="Hora del corte"
                  >
                    {HOUR_SLOTS.map((h) => (
                      <option key={h} value={h}>
                        {formatHourLabel(h)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="gtl-btn-primary"
                    onClick={handleUploadHourlyUpdate}
                    disabled={savingHourly || totals.leads === 0}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      fontSize: '12px',
                      padding: '6px 12px',
                      fontWeight: 800,
                    }}
                    title="Guardar y compartir esta actualización horaria con todos los TLs y Admin"
                  >
                    <Clock size={13} />
                    <span>{savingHourly ? 'Guardando...' : '⏱️ Cargar actualización de la hora'}</span>
                  </button>
                </div>

                <button
                  type="button"
                  className="gtl-btn-secondary"
                  onClick={handleClear}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '12px', color: 'var(--text-muted)' }}
                >
                  <RotateCcw size={13} />
                  <span>Limpiar</span>
                </button>
                {hourlyUpdates.length > 0 && (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginLeft: '4px' }}>
                    <span style={{ fontSize: '11.5px', color: 'var(--text-muted)', fontWeight: 700 }}>
                      Comparar con:
                    </span>
                    <select
                      className="gtl-select"
                      value={compareHourSlot}
                      onChange={(e) => setCompareHourSlot(e.target.value)}
                      style={{ width: 'auto', fontSize: '11.5px', padding: '5px 8px', fontWeight: 700 }}
                    >
                      <option value="">Sin comparar</option>
                      {hourlyUpdates.map((u) => (
                        <option key={u.id || u.hour_slot} value={String(u.hour_slot)}>
                          {u.hour_label || formatHourLabel(u.hour_slot)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {(hourlyNotice.text || imgMsg) && (
                <span
                  style={{
                    fontSize: '12px',
                    fontWeight: 700,
                    color:
                      hourlyNotice.type === 'err' || imgStatus === 'error'
                        ? 'var(--badge-red-text)'
                        : 'var(--badge-green-text)',
                  }}
                >
                  {hourlyNotice.text || imgMsg}
                </span>
              )}
            </div>

            {/* Cuadros de pegado */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: mode === 'horario' ? 'repeat(auto-fit, minmax(280px, 1fr))' : '1fr',
                gap: '12px',
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px', gap: '8px', flexWrap: 'wrap' }}>
                  <label style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)' }}>
                    Datos 2wcall (Colas — {formatIsoToDisplay(selectedDate)})
                  </label>
                  {(parsed2wcall.includedCount > 0 || parsed2wcall.excludedPsCount > 0) && (
                    <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--badge-green-text)' }}>
                      {parsed2wcall.includedCount} colas válidas
                      {parsed2wcall.excludedPsCount > 0 && (
                        <span style={{ color: 'var(--text-muted)' }}>
                          {' '}• {parsed2wcall.excludedPsCount} PS-Auto excluidas
                        </span>
                      )}
                    </span>
                  )}
                </div>
                <textarea
                  className="gtl-input"
                  rows={4}
                  value={queuesRawText}
                  onChange={(e) => setQueuesRawText(e.target.value)}
                  placeholder="Pega aquí las páginas 1, 2 y 3 de panel.2wcall.com/stats/queue/index (se excluye PS-Auto / Post Sale automáticamente)..."
                  style={{ width: '100%', fontFamily: 'monospace', fontSize: '11.5px', resize: 'vertical' }}
                />
              </div>

              {mode === 'horario' && (
                <div>
                  <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '5px' }}>
                    Datos BI (Check $$)
                  </label>
                  <textarea
                    className="gtl-input"
                    rows={4}
                    value={biRawText}
                    onChange={(e) => setBiRawText(e.target.value)}
                    placeholder="Pega aquí la tabla del BI (https://bi.2wcall.com/l/1F) para extraer Check $$ por país..."
                    style={{ width: '100%', fontFamily: 'monospace', fontSize: '11.5px', resize: 'vertical' }}
                  />
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {subTab === 'principal' ? (
        <>
          {/* CUADRO EJECUTIVO CAPTURABLE PNG — GESTION TL */}
          <div className="gtl-card" style={{ marginBottom: 0, overflowX: 'auto', padding: '14px' }}>
            <div
              ref={reportRef}
              style={{
                background: 'var(--bg-card)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-color)',
                borderRadius: '12px',
                overflow: 'hidden',
                minWidth: mode === 'horario' ? '1080px' : '990px',
                padding: '16px 20px 12px',
              }}
            >
              {/* Cabecera limpia con acento lateral cian */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  paddingLeft: '12px',
                  paddingBottom: '12px',
                  marginBottom: '12px',
                  borderLeft: '4px solid #06b6d4',
                  borderBottom: '1px solid var(--border-color)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span
                    style={{
                      background: '#06b6d4',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '13px',
                      letterSpacing: '0.06em',
                      padding: '6px 10px',
                      borderRadius: '7px',
                    }}
                  >
                    GTL
                  </span>
                  <div>
                    <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 900, letterSpacing: '0.03em' }}>
                      REPORTE DE CAMPAÑAS • CC PERÚ
                    </h2>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', fontWeight: 600, marginTop: '1px' }}>
                      {formatIsoToDisplay(selectedDate)} • {clock.displayTime} • {shiftLabel}
                      {mode === 'post7pm' ? ' • Post-7PM Día Rusia' : ''}
                    </div>
                  </div>
                </div>
              </div>

              {/* Tabla compacta y de alto contraste */}
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: '13px',
                  fontVariantNumeric: 'tabular-nums',
                  color: 'var(--text-primary)',
                }}
              >
                <thead>
                  <tr
                    style={{
                      fontSize: '11px',
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.03em',
                      color: 'var(--text-muted)',
                      borderBottom: '2px solid var(--border-strong)',
                    }}
                  >
                    <th style={{ textAlign: 'left', padding: '10px 8px', minWidth: '132px' }}>PAÍS</th>
                    <th style={{ textAlign: 'right', padding: '10px 8px' }}>LEADS</th>
                    <th style={{ textAlign: 'right', padding: '10px 8px' }}>NEW</th>
                    <th style={{ textAlign: 'center', padding: '10px 8px' }}>RECALL</th>
                    <th style={{ textAlign: 'center', padding: '10px 8px' }}>NO ANS.</th>
                    <th style={{ textAlign: 'right', padding: '10px 8px' }}>APPROVE</th>
                    <th style={{ textAlign: 'center', padding: '10px 8px', minWidth: '82px' }}>%</th>
                    <th style={{ textAlign: 'right', padding: '10px 8px' }}>REJECT</th>
                    <th style={{ textAlign: 'right', padding: '10px 8px' }}>TRASH</th>
                    {mode === 'horario' && (
                      <th style={{ textAlign: 'right', padding: '10px 8px' }}>CHECK $$</th>
                    )}
                    <th className="gtl-camp-divider-col" style={{ textAlign: 'right', padding: '10px 8px' }}>FALTA 30%</th>
                    <th style={{ textAlign: 'right', padding: '10px 8px 10px 12px' }}>ÓRDENES</th>
                    <th style={{ textAlign: 'center', padding: '10px 8px', minWidth: '122px' }}>FILA</th>
                    <th style={{ textAlign: 'center', padding: '10px 8px' }}>OPS</th>
                    <th style={{ textAlign: 'center', padding: '10px 8px' }}>OPS +/-</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const appStyle = getApproveBadgeStyle(row.approvePct);
                    const faltaOk = row.falta30 <= 0;
                    const prevRow = getCountrySnapshotObj(activeCompareSnapshot?.countries, row.country);
                    return (
                      <tr
                        key={row.country}
                        style={{ borderBottom: '1px solid var(--border-color)' }}
                      >
                        <td style={{ padding: '9px 8px', fontWeight: 700, whiteSpace: 'nowrap' }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                            <FlagImg country={row.country} />
                            <span>{row.country}</span>
                          </span>
                        </td>
                        <td style={{ textAlign: 'right', padding: '9px 8px', fontWeight: 700, whiteSpace: 'nowrap' }}>
                          {row.leads}
                          {renderDelta(row.leads, prevRow?.leads)}
                        </td>
                        <td style={{ textAlign: 'right', padding: '9px 8px' }}>
                          {row.newCount}
                        </td>
                        <td style={{ textAlign: 'center', padding: '9px 8px', whiteSpace: 'nowrap', color: 'var(--text-secondary)', fontWeight: 600 }}>
                          {row.recallPct.toFixed(1)}%
                        </td>
                        <td
                          style={{
                            textAlign: 'center',
                            padding: '9px 8px',
                            whiteSpace: 'nowrap',
                            color: row.leads > 0 && row.noAnsPct >= 30 ? 'var(--badge-red-text)' : 'var(--text-secondary)',
                            fontWeight: row.leads > 0 && row.noAnsPct >= 30 ? 800 : 600,
                          }}
                        >
                          {row.noAnsPct.toFixed(1)}%
                        </td>
                        <td style={{ textAlign: 'right', padding: '9px 8px', fontWeight: 800, whiteSpace: 'nowrap' }}>
                          {row.approved}
                          {renderDelta(row.approved, prevRow?.approve ?? prevRow?.approved)}
                        </td>
                        <td style={{ textAlign: 'center', padding: '9px 8px', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
                            <span
                              style={{
                                display: 'inline-block',
                                padding: '2px 7px',
                                borderRadius: '999px',
                                fontSize: '11.5px',
                                fontWeight: 800,
                                background: appStyle.bg,
                                color: appStyle.color,
                              }}
                            >
                              {row.approvePct.toFixed(1)}%
                            </span>
                            {renderDelta(row.approvePct, prevRow?.approvePct, { decimals: 1, suffix: ' pts' })}
                          </div>
                        </td>
                        <td style={{ textAlign: 'right', padding: '9px 8px', color: 'var(--text-secondary)' }}>
                          {row.rejectPct.toFixed(1)}%
                        </td>
                        <td style={{ textAlign: 'right', padding: '9px 8px', color: 'var(--text-muted)' }}>
                          {row.trashPct.toFixed(1)}%
                        </td>
                        {mode === 'horario' && (
                          <td style={{ textAlign: 'right', padding: '9px 8px', fontWeight: 700, color: 'var(--accent-Warm)', whiteSpace: 'nowrap' }}>
                            {row.checkUsd !== null ? `$${row.checkUsd.toFixed(2)}` : '-'}
                            {row.checkUsd !== null && prevRow?.checkUsd !== null
                              ? renderDelta(row.checkUsd, prevRow?.checkUsd, { decimals: 2 })
                              : null}
                          </td>
                        )}
                        <td
                          className="gtl-camp-divider-col"
                          style={{
                            textAlign: 'right',
                            padding: '9px 8px',
                            fontWeight: 800,
                            color: row.leads > 0 ? (faltaOk ? 'var(--badge-green-text)' : 'var(--badge-red-text)') : 'var(--text-muted)',
                          }}
                        >
                          {row.leads > 0 ? (faltaOk ? 'OK' : row.falta30.toFixed(1)) : '-'}
                        </td>
                        <td style={{ textAlign: 'right', padding: '9px 8px 9px 12px', fontWeight: 700 }}>
                          {isCapturing ? (
                            row.orders
                          ) : (
                            <input
                              type="number"
                              min="0"
                              className="gtl-input"
                              value={row.orders}
                              onChange={(e) => updateWfmOverride(row.country, 'orders', e.target.value)}
                              style={{ width: '58px', padding: '2px 4px', fontSize: '12px', fontWeight: 700, textAlign: 'right' }}
                            />
                          )}
                        </td>
                        <td style={{ textAlign: 'center', padding: '9px 8px', fontSize: '11.5px', fontWeight: 600 }}>
                          {isCapturing ? (
                            <span style={{ color: 'var(--text-secondary)' }}>{row.fila || '-'}</span>
                          ) : (
                            <input
                              type="text"
                              className="gtl-input"
                              value={row.fila}
                              onChange={(e) => updateWfmOverride(row.country, 'fila', e.target.value)}
                              placeholder="-"
                              style={{ width: '116px', padding: '2px 5px', fontSize: '11.5px', textAlign: 'center' }}
                            />
                          )}
                        </td>
                        <td style={{ textAlign: 'center', padding: '9px 8px', fontWeight: 700 }}>
                          {isCapturing ? (
                            row.opsOnline
                          ) : (
                            <input
                              type="number"
                              min="0"
                              className="gtl-input"
                              value={row.opsOnline}
                              onChange={(e) => updateWfmOverride(row.country, 'opsOnline', e.target.value)}
                              style={{ width: '50px', padding: '2px 4px', fontSize: '12px', fontWeight: 700, textAlign: 'center' }}
                            />
                          )}
                        </td>
                        <td style={{ textAlign: 'center', padding: '9px 8px' }}>
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '2px 8px',
                              borderRadius: '999px',
                              fontSize: '11.5px',
                              fontWeight: 800,
                              background: row.opsDiff >= 0 ? 'var(--badge-green-bg)' : 'var(--badge-red-bg)',
                              color: row.opsDiff >= 0 ? 'var(--badge-green-text)' : 'var(--badge-red-text)',
                            }}
                          >
                            {row.opsDiff > 0 ? `+${row.opsDiff}` : row.opsDiff}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr
                    style={{
                      background: 'var(--bg-elevated)',
                      fontWeight: 800,
                      fontSize: '13px',
                      borderTop: '2px solid var(--border-strong)',
                    }}
                  >
                    <td style={{ padding: '10px 8px' }}>TOTAL GLOBAL</td>
                    <td style={{ textAlign: 'right', padding: '10px 8px', whiteSpace: 'nowrap' }}>
                      {totals.leads}
                      {renderDelta(totals.leads, activeCompareSnapshot?.totals?.leads)}
                    </td>
                    <td style={{ textAlign: 'right', padding: '10px 8px' }}>{totals.newCount}</td>
                    <td style={{ textAlign: 'center', padding: '10px 8px', whiteSpace: 'nowrap' }}>
                      {totals.recallPct.toFixed(1)}%
                    </td>
                    <td
                      style={{
                        textAlign: 'center',
                        padding: '10px 8px',
                        whiteSpace: 'nowrap',
                        color: totals.leads > 0 && totals.noAnsPct >= 30 ? 'var(--badge-red-text)' : undefined,
                      }}
                    >
                      {totals.noAnsPct.toFixed(1)}%
                    </td>
                    <td style={{ textAlign: 'right', padding: '10px 8px', whiteSpace: 'nowrap' }}>
                      {totals.approved}
                      {renderDelta(totals.approved, activeCompareSnapshot?.totals?.approve ?? activeCompareSnapshot?.totals?.approved)}
                    </td>
                    <td style={{ textAlign: 'center', padding: '10px 8px', whiteSpace: 'nowrap', color: getApproveBadgeStyle(totals.approvePct).color }}>
                      {totals.approvePct.toFixed(1)}%
                      {renderDelta(totals.approvePct, activeCompareSnapshot?.totals?.approvePct, { decimals: 1, suffix: ' pts' })}
                    </td>
                    <td style={{ textAlign: 'right', padding: '10px 8px' }}>{totals.rejectPct.toFixed(1)}%</td>
                    <td style={{ textAlign: 'right', padding: '10px 8px' }}>{totals.trashPct.toFixed(1)}%</td>
                    {mode === 'horario' && (
                      <td style={{ textAlign: 'right', padding: '10px 8px', color: 'var(--accent-Warm)', whiteSpace: 'nowrap' }}>
                        {totals.avgCheck > 0 ? `$${totals.avgCheck.toFixed(2)}` : '-'}
                        {totals.avgCheck > 0 && activeCompareSnapshot?.totals?.checkUsd > 0
                          ? renderDelta(totals.avgCheck, activeCompareSnapshot.totals.checkUsd, { decimals: 2 })
                          : null}
                      </td>
                    )}
                    <td className="gtl-camp-divider-col" style={{ textAlign: 'right', padding: '10px 8px' }}>
                      {totals.leads > 0 ? (totals.falta30 <= 0 ? 'OK' : totals.falta30.toFixed(1)) : '-'}
                    </td>
                    <td style={{ textAlign: 'right', padding: '10px 8px 10px 12px', whiteSpace: 'nowrap' }}>
                      {totals.orders}
                      {renderDelta(totals.orders, activeCompareSnapshot?.totals?.ordersRemaining, { invertGood: true })}
                    </td>
                    <td style={{ padding: '10px 8px' }} />
                    <td style={{ textAlign: 'center', padding: '10px 8px', whiteSpace: 'nowrap' }}>
                      {totals.opsOnline}
                      {renderDelta(totals.opsOnline, activeCompareSnapshot?.totals?.opsOnline)}
                    </td>
                    <td style={{ padding: '10px 8px' }} />
                  </tr>
                </tfoot>
              </table>

              {/* Firma discreta */}
              <div
                style={{
                  marginTop: '8px',
                  textAlign: 'right',
                  fontSize: '10.5px',
                  fontWeight: 700,
                  color: 'var(--text-muted)',
                  letterSpacing: '0.03em',
                }}
              >
                GestionTL
              </div>
            </div>
          </div>
        </>
      ) : (
        /* SUB-VISTA 2: SEGUIMIENTO POR HORA */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div
            className="gtl-card"
            data-html2canvas-ignore="true"
            style={{
              marginBottom: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '10px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', marginRight: '4px' }}>
                Métrica:
              </span>
              {[
                { key: 'approvePct', label: 'Approve %' },
                { key: 'checkUsd', label: 'Check $$' },
                { key: 'leads', label: 'Leads' },
                { key: 'noAnsPct', label: 'No Answer %' },
              ].map((m) => (
                <button
                  key={m.key}
                  type="button"
                  className={`gtl-btn-secondary ${matrixMetric === m.key ? 'active' : ''}`}
                  onClick={() => setMatrixMetric(m.key)}
                  style={{ borderRadius: '999px', padding: '6px 12px', fontSize: '12px', fontWeight: 700 }}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="gtl-btn-primary"
                onClick={handleCopyMatrixPng}
                disabled={isCapturing || hourlyUpdates.length === 0}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12.5px' }}
              >
                <Camera size={14} />
                <span>{imgStatus === 'copied' ? '✅ Copiado' : '📸 Copiar Reporte'}</span>
              </button>
              {imgMsg && (
                <span
                  style={{
                    fontSize: '12px',
                    fontWeight: 700,
                    color: imgStatus === 'error' ? 'var(--badge-red-text)' : 'var(--badge-green-text)',
                  }}
                >
                  {imgMsg}
                </span>
              )}
            </div>
          </div>

          <div className="gtl-card" style={{ marginBottom: 0, overflowX: 'auto', padding: '14px' }}>
            {hourlyUpdates.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '36px 16px', color: 'var(--text-muted)' }}>
                <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '6px' }}>
                  Sin cortes horarios cargados para {formatIsoToDisplay(selectedDate)}
                </div>
                <div style={{ fontSize: '13px' }}>
                  Ve a <strong>📊 Reporte Principal</strong>, pega los datos y presiona{' '}
                  <strong>⏱️ Cargar actualización de la hora</strong>.
                </div>
              </div>
            ) : (
              <div
                ref={matrixRef}
                style={{
                  background: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-color)',
                  borderRadius: '12px',
                  overflow: 'hidden',
                  minWidth: `${Math.max(680, 220 + hourlyUpdates.length * 115)}px`,
                  padding: '16px 20px 12px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    paddingLeft: '12px',
                    paddingBottom: '12px',
                    marginBottom: '12px',
                    borderLeft: '4px solid #06b6d4',
                    borderBottom: '1px solid var(--border-color)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span
                      style={{
                        background: '#06b6d4',
                        color: '#ffffff',
                        fontWeight: 900,
                        fontSize: '13px',
                        letterSpacing: '0.06em',
                        padding: '6px 10px',
                        borderRadius: '7px',
                      }}
                    >
                      GTL
                    </span>
                    <div>
                      <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 900, letterSpacing: '0.03em' }}>
                        SEGUIMIENTO POR HORA •{' '}
                        {matrixMetric === 'approvePct'
                          ? 'APPROVE %'
                          : matrixMetric === 'checkUsd'
                            ? 'CHECK $$'
                            : matrixMetric === 'leads'
                              ? 'LEADS'
                              : 'NO ANSWER %'}
                      </h2>
                      <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', fontWeight: 600, marginTop: '1px' }}>
                        {formatIsoToDisplay(selectedDate)} • {hourlyUpdates.length} cortes horarios registrados
                      </div>
                    </div>
                  </div>
                </div>

                <table
                  style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    fontSize: '13px',
                    fontVariantNumeric: 'tabular-nums',
                    color: 'var(--text-primary)',
                  }}
                >
                  <thead>
                    <tr
                      style={{
                        fontSize: '11px',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        letterSpacing: '0.03em',
                        color: 'var(--text-muted)',
                        borderBottom: '2px solid var(--border-strong)',
                      }}
                    >
                      <th style={{ textAlign: 'left', padding: '10px 8px', minWidth: '140px' }}>PAÍS</th>
                      {hourlyUpdates.map((u) => (
                        <th key={u.id || u.hour_slot} style={{ textAlign: 'center', padding: '10px 8px' }}>
                          {u.hour_label || formatHourLabel(u.hour_slot)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {CAMPAIGN_COUNTRIES.map((country) => (
                      <tr key={country} style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <td style={{ padding: '9px 8px', fontWeight: 700, whiteSpace: 'nowrap' }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                            <FlagImg country={country} />
                            <span>{country}</span>
                          </span>
                        </td>
                        {hourlyUpdates.map((u, idx) => {
                          const curObj = getCountrySnapshotObj(u.countries_data, country);
                          const prevObj =
                            idx > 0
                              ? getCountrySnapshotObj(hourlyUpdates[idx - 1].countries_data, country)
                              : null;

                          const getVal = (obj) => {
                            if (!obj) return null;
                            if (matrixMetric === 'approvePct') {
                              if (obj.approvePct !== undefined && obj.approvePct !== null) return Number(obj.approvePct);
                              const l = Number(obj.leads || 0);
                              const a = Number(obj.approved ?? obj.approve ?? 0);
                              return l > 0 ? (a / l) * 100 : 0;
                            }
                            if (matrixMetric === 'checkUsd') {
                              return obj.checkUsd !== undefined && obj.checkUsd !== null
                                ? Number(obj.checkUsd)
                                : null;
                            }
                            if (matrixMetric === 'leads') {
                              return obj.leads !== undefined && obj.leads !== null ? Number(obj.leads) : null;
                            }
                            if (matrixMetric === 'noAnsPct') {
                              if (obj.noAnsPct !== undefined && obj.noAnsPct !== null) return Number(obj.noAnsPct);
                              const l = Number(obj.leads || 0);
                              const na = Number(obj.noAnswer || 0);
                              return l > 0 ? (na / l) * 100 : 0;
                            }
                            return null;
                          };

                          const curVal = getVal(curObj);
                          const prevVal = getVal(prevObj);
                          const diff =
                            curVal !== null && prevVal !== null ? curVal - prevVal : null;
                          const threshold = matrixMetric === 'leads' ? 1 : 0.005;
                          const showArrow = diff !== null && Math.abs(diff) >= threshold;
                          const isUp = diff !== null && diff > 0;
                          const isGood = matrixMetric === 'noAnsPct' ? !isUp : isUp;

                          let displayText = '-';
                          if (curVal !== null && Number.isFinite(curVal)) {
                            if (matrixMetric === 'approvePct' || matrixMetric === 'noAnsPct') {
                              displayText = `${curVal.toFixed(2)}%`;
                            } else if (matrixMetric === 'checkUsd') {
                              displayText = curVal > 0 ? `$${curVal.toFixed(2)}` : '-';
                            } else {
                              displayText = String(Math.round(curVal));
                            }
                          }

                          return (
                            <td
                              key={`${country}_${u.hour_slot}`}
                              style={{
                                textAlign: 'center',
                                padding: '9px 8px',
                                fontWeight: 700,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              <span>{displayText}</span>
                              {showArrow && displayText !== '-' && (
                                <span
                                  style={{
                                    marginLeft: '4px',
                                    fontSize: '10px',
                                    fontWeight: 800,
                                    color: isGood ? 'var(--badge-green-text)' : 'var(--badge-red-text)',
                                  }}
                                >
                                  {isUp ? '▲' : '▼'}
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr
                      style={{
                        background: 'var(--bg-elevated)',
                        fontWeight: 800,
                        fontSize: '13px',
                        borderTop: '2px solid var(--border-strong)',
                      }}
                    >
                      <td style={{ padding: '10px 8px' }}>TOTAL GLOBAL</td>
                      {hourlyUpdates.map((u, idx) => {
                        const curT = u.totals_data || null;
                        const prevT = idx > 0 ? hourlyUpdates[idx - 1].totals_data || null : null;

                        const getTotVal = (t) => {
                          if (!t) return null;
                          if (matrixMetric === 'approvePct') {
                            if (t.approvePct !== undefined && t.approvePct !== null) return Number(t.approvePct);
                            const l = Number(t.leads || 0);
                            const a = Number(t.approved ?? t.approve ?? 0);
                            return l > 0 ? (a / l) * 100 : 0;
                          }
                          if (matrixMetric === 'checkUsd') {
                            const c = t.avgCheck ?? t.checkUsd;
                            return c !== undefined && c !== null ? Number(c) : null;
                          }
                          if (matrixMetric === 'leads') {
                            return t.leads !== undefined && t.leads !== null ? Number(t.leads) : null;
                          }
                          if (matrixMetric === 'noAnsPct') {
                            if (t.noAnsPct !== undefined && t.noAnsPct !== null) return Number(t.noAnsPct);
                            const l = Number(t.leads || 0);
                            const na = Number(t.noAnswer || 0);
                            return l > 0 ? (na / l) * 100 : 0;
                          }
                          return null;
                        };

                        const curVal = getTotVal(curT);
                        const prevVal = getTotVal(prevT);
                        const diff = curVal !== null && prevVal !== null ? curVal - prevVal : null;
                        const threshold = matrixMetric === 'leads' ? 1 : 0.005;
                        const showArrow = diff !== null && Math.abs(diff) >= threshold;
                        const isUp = diff !== null && diff > 0;
                        const isGood = matrixMetric === 'noAnsPct' ? !isUp : isUp;

                        let displayText = '-';
                        if (curVal !== null && Number.isFinite(curVal)) {
                          if (matrixMetric === 'approvePct' || matrixMetric === 'noAnsPct') {
                            displayText = `${curVal.toFixed(2)}%`;
                          } else if (matrixMetric === 'checkUsd') {
                            displayText = curVal > 0 ? `$${curVal.toFixed(2)}` : '-';
                          } else {
                            displayText = String(Math.round(curVal));
                          }
                        }

                        return (
                          <td
                            key={`tot_${u.hour_slot}`}
                            style={{
                              textAlign: 'center',
                              padding: '10px 8px',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            <span>{displayText}</span>
                            {showArrow && displayText !== '-' && (
                              <span
                                style={{
                                  marginLeft: '4px',
                                  fontSize: '10px',
                                  fontWeight: 800,
                                  color: isGood ? 'var(--badge-green-text)' : 'var(--badge-red-text)',
                                }}
                              >
                                {isUp ? '▲' : '▼'}
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  </tfoot>
                </table>

                <div
                  style={{
                    marginTop: '8px',
                    textAlign: 'right',
                    fontSize: '10.5px',
                    fontWeight: 700,
                    color: 'var(--text-muted)',
                    letterSpacing: '0.03em',
                  }}
                >
                  GestionTL
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
