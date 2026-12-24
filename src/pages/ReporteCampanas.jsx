import { useEffect, useMemo, useRef, useState } from 'react';
import html2canvas from 'html2canvas';
import {
  Camera,
  Download,
  ExternalLink,
  RotateCcw,
  RefreshCw,
} from 'lucide-react';
import { supabase } from '../utils/supabaseClient';
import { getFlag } from './Operators';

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

function readSnapshotsFromStorage(isoDate) {
  try {
    const raw = localStorage.getItem(`gtl_campanas_snapshots_${isoDate}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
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

function parseTimeToSeconds(timeVal) {
  const str = String(timeVal ?? '').trim();
  if (!str || str === '-' || str === '0') return 0;
  const parts = str.split(':').map((p) => parseInt(p, 10));
  if (parts.length < 2 || parts.some((n) => isNaN(n))) return 0;
  return (parts[0] || 0) * 3600 + (parts[1] || 0) * 60 + (parts[2] || 0);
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
      bestPendingNormal: -1,
      bestPendingAny: -1,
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

    // Determinar FILA activa (excluyendo siempre PS-Auto; priorizando colas normales sobre Priority Call)
    if (!isPriorityCallQueue(queueName)) {
      if (rowPending > bucket.bestPendingNormal || (bucket.bestPendingNormal < 0 && total > 0)) {
        bucket.bestPendingNormal = rowPending;
        bucket.activeFila = queueName;
      }
    } else if (bucket.bestPendingNormal < 0 && rowPending > bucket.bestPendingAny) {
      bucket.bestPendingAny = rowPending;
      bucket.activeFila = queueName;
    }
  }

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

function summarizeControlColasNoPs(queuesArray = []) {
  const byCountry = {};
  CAMPAIGN_COUNTRIES.forEach((c) => {
    byCountry[c] = { orders: 0, fila: '', bestOrders: -1 };
  });

  (Array.isArray(queuesArray) ? queuesArray : []).forEach((q) => {
    const qName = String(q?.name || q?.queue || q?.cola || '').trim();
    if (!qName || isExcludedPostSaleQueue(qName)) return;

    const country = matchCountry(q?.country || q?.pais || qName);
    if (!country || !byCountry[country]) return;

    const orders = parseIntSafe(
      q?.orders ?? q?.pending ?? q?.remaining ?? q?.ordersRemaining ?? q?.ordenes ?? q?.total ?? 0
    );
    const bucket = byCountry[country];
    bucket.orders += orders;

    if (!isPriorityCallQueue(qName) && orders >= bucket.bestOrders) {
      bucket.bestOrders = orders;
      bucket.fila = qName;
    } else if (!bucket.fila) {
      bucket.fila = qName;
    }
  });

  return byCountry;
}

export default function ReporteCampanas({
  bd3Results = [],
  operatorDirectoryList = [],
}) {
  const reportRef = useRef(null);
  const dateInputRef = useRef(null);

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
  const [snapshotsByDate, setSnapshotsByDate] = useState(() => {
    const draft = readDraftFromStorage();
    const initialDate = draft?.selectedDate || getLimaDateInfo(0).isoDate;
    return { [initialDate]: readSnapshotsFromStorage(initialDate) };
  });
  const [compareSnapshotId, setCompareSnapshotId] = useState(() => {
    const draft = readDraftFromStorage();
    const initialDate = draft?.selectedDate || getLimaDateInfo(0).isoDate;
    const list = readSnapshotsFromStorage(initialDate);
    return list.length > 0 ? list[list.length - 1].id : '';
  });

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

  const snapshots = useMemo(() => {
    return snapshotsByDate[selectedDate] !== undefined
      ? snapshotsByDate[selectedDate]
      : readSnapshotsFromStorage(selectedDate);
  }, [snapshotsByDate, selectedDate]);

  const activeCompareSnapshot = useMemo(() => {
    if (!compareSnapshotId) return null;
    return snapshots.find((s) => s.id === compareSnapshotId) || null;
  }, [snapshots, compareSnapshotId]);
  const [sharedQueues, setSharedQueues] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('gtl_ordenes_queues_v1') || '[]');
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
    if (!supabase) return;
    setLoadingShared(true);
    try {
      const { data, error } = await supabase
        .from('ordenes_campanas_state')
        .select('control_colas')
        .eq('id', 'global')
        .maybeSingle();
      if (!error && data && Array.isArray(data.control_colas)) {
        setSharedQueues(data.control_colas);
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
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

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

  // Operadores conectados por país desde BD3 + BD2
  const opsOnlineByCountry = useMemo(() => {
    const campByCode = new Map();
    operatorDirectoryList.forEach((op) => {
      const code = String(op.usuario || '').trim().toUpperCase();
      const c = matchCountry(op.campaign || op.campana || '');
      if (code && c) campByCode.set(code, c);
    });

    const counts = {};
    CAMPAIGN_COUNTRIES.forEach((c) => {
      counts[c] = 0;
    });

    bd3Results.forEach((row) => {
      const code = String(row.usuario || '').trim().toUpperCase();
      if (!code || parseTimeToSeconds(row.time) <= 0) return;
      const country = matchCountry(row.campana || '') || campByCode.get(code) || '';
      if (country && counts[country] !== undefined) {
        counts[country] += 1;
      }
    });

    return counts;
  }, [bd3Results, operatorDirectoryList]);

  const rows = useMemo(() => {
    const hasPastedQueues = parsed2wcall.includedCount > 0;
    return CAMPAIGN_COUNTRIES.map((country) => {
      const q = parsed2wcall.byCountry[country];
      const fb = ordenesFallback[country] || { orders: 0, fila: '' };
      const ov = wfmOverrides[country] || {};

      // Órdenes pendientes = New + Recall + No answer (sin PS-Auto) cuando hay pegado 2wcall
      const defaultOrders = hasPastedQueues ? q.pendingOrders : fb.orders;
      const defaultFila = q.activeFila || fb.fila || '';

      const orders = ov.orders !== undefined ? parseIntSafe(ov.orders) : defaultOrders;
      const fila = ov.fila !== undefined ? ov.fila : defaultFila;
      const opsOnline =
        ov.opsOnline !== undefined ? parseIntSafe(ov.opsOnline) : opsOnlineByCountry[country] || 0;

      const recallPct = q.leads > 0 ? (q.recall / q.leads) * 100 : 0;
      const noAnsPct = q.leads > 0 ? (q.noAnswer / q.leads) * 100 : 0;
      const approvePct = q.leads > 0 ? (q.approved / q.leads) * 100 : 0;
      const rejectPct = q.leads > 0 ? (q.reject / q.leads) * 100 : 0;
      const trashPct = q.leads > 0 ? (q.trash / q.leads) * 100 : 0;
      const checkUsd =
        parsedBiChecks[country] !== undefined ? parsedBiChecks[country] : null;
      const falta30 = Math.round((0.3 * q.leads - q.approved) * 10) / 10;

      const requiredOps = orders > 0 ? Math.ceil(orders / 12) : 0;
      const opsDiff = opsOnline - requiredOps;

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
  }, [parsed2wcall, parsedBiChecks, ordenesFallback, opsOnlineByCountry, wfmOverrides]);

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
        throw new Error('Tu navegador bloquea el copiado de imágenes. Usa Descargar PNG.');
      }
    } catch (err) {
      setImgStatus('error');
      setImgMsg(err?.message || 'Error al copiar imagen. Usa Descargar PNG.');
    } finally {
      setTimeout(() => {
        setImgStatus('');
        setImgMsg('');
      }, 3000);
    }
  };

  const handleDownloadPng = async () => {
    setImgStatus('');
    setImgMsg('');
    try {
      const canvas = await captureCanvas();
      if (!canvas) return;
      const link = document.createElement('a');
      link.download = `reporte-campanas-${mode}-${selectedDate}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      setImgStatus('downloaded');
      setImgMsg('PNG descargado correctamente.');
    } catch (err) {
      setImgStatus('error');
      setImgMsg(err?.message || 'No se pudo descargar el PNG.');
    } finally {
      setTimeout(() => {
        setImgStatus('');
        setImgMsg('');
      }, 2800);
    }
  };

  const handleClear = () => {
    setQueuesRawText('');
    setBiRawText('');
    setWfmOverrides({});
  };

  const handleSaveSnapshot = () => {
    const info = getLimaDateInfo(0);
    const countriesObj = {};
    rows.forEach((r) => {
      countriesObj[r.country.toLowerCase()] = {
        leads: r.leads,
        approve: r.approved,
        approvePct: Number(r.approvePct.toFixed(1)),
        checkUsd: r.checkUsd !== null ? Number(r.checkUsd.toFixed(2)) : null,
        ordersRemaining: r.orders,
        opsOnline: r.opsOnline,
      };
    });

    const newSnap = {
      id: `snap_${Date.now()}`,
      timeLabel: info.displayTime,
      timestamp: Date.now(),
      mode: mode === 'post7pm' ? 'post7pm' : 'hourly',
      countries: countriesObj,
      totals: {
        leads: totals.leads,
        approve: totals.approved,
        approvePct: Number(totals.approvePct.toFixed(1)),
        checkUsd: totals.avgCheck > 0 ? Number(totals.avgCheck.toFixed(2)) : 0,
        ordersRemaining: totals.orders,
        opsOnline: totals.opsOnline,
      },
    };

    const nextList = [...snapshots, newSnap];
    setSnapshotsByDate((prev) => ({ ...prev, [selectedDate]: nextList }));
    setCompareSnapshotId(newSnap.id);
    try {
      localStorage.setItem(`gtl_campanas_snapshots_${selectedDate}`, JSON.stringify(nextList));
    } catch {
      // Silencioso
    }
    setImgStatus('copied');
    setImgMsg(`Corte guardado (${info.displayTime}).`);
    setTimeout(() => {
      setImgStatus('');
      setImgMsg('');
    }, 2600);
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
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px',
            marginBottom: '12px',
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

        {/* Botones de exportación */}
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
              <span>{imgStatus === 'copied' ? '✅ Imagen copiada' : '📸 Copiar Imagen PNG'}</span>
            </button>
            <button
              type="button"
              className="gtl-btn-secondary"
              onClick={handleDownloadPng}
              disabled={isCapturing}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12.5px' }}
            >
              <Download size={14} />
              <span>⬇️ Descargar PNG</span>
            </button>
            <button
              type="button"
              className="gtl-btn-secondary"
              onClick={handleSaveSnapshot}
              disabled={totals.leads === 0}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '12px', fontWeight: 700 }}
              title="Guardar corte horario actual en el navegador para comparar después"
            >
              <span>📌 Guardar Corte</span>
            </button>
            <button
              type="button"
              className="gtl-btn-secondary"
              onClick={handleClear}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '12px', color: 'var(--text-muted)' }}
            >
              <RotateCcw size={13} />
              <span>Limpiar</span>
            </button>
            {snapshots.length > 0 && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginLeft: '4px' }}>
                <span style={{ fontSize: '11.5px', color: 'var(--text-muted)', fontWeight: 700 }}>
                  Comparar con:
                </span>
                <select
                  className="gtl-select"
                  value={compareSnapshotId}
                  onChange={(e) => setCompareSnapshotId(e.target.value)}
                  style={{ width: 'auto', fontSize: '11.5px', padding: '5px 8px', fontWeight: 700 }}
                >
                  <option value="">Sin comparar</option>
                  {snapshots.map((s, idx) => (
                    <option key={s.id} value={s.id}>
                      Corte #{idx + 1} • {s.timeLabel}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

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
      </div>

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
                <th style={{ textAlign: 'center', padding: '10px 8px' }}>APPROVE</th>
                <th style={{ textAlign: 'right', padding: '10px 8px' }}>REJECT</th>
                <th style={{ textAlign: 'right', padding: '10px 8px' }}>TRASH</th>
                {mode === 'horario' && (
                  <th style={{ textAlign: 'right', padding: '10px 8px' }}>CHECK $$</th>
                )}
                <th style={{ textAlign: 'right', padding: '10px 8px' }}>FALTA 30%</th>
                <th style={{ textAlign: 'right', padding: '10px 8px' }}>ÓRDENES</th>
                <th style={{ textAlign: 'center', padding: '10px 8px', minWidth: '122px' }}>FILA</th>
                <th style={{ textAlign: 'center', padding: '10px 8px' }}>OPS</th>
                <th style={{ textAlign: 'center', padding: '10px 8px' }}>OPS +/-</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const appStyle = getApproveBadgeStyle(row.approvePct);
                const faltaOk = row.falta30 <= 0;
                const prevRow = activeCompareSnapshot?.countries?.[row.country.toLowerCase()] || null;
                return (
                  <tr
                    key={row.country}
                    style={{ borderBottom: '1px solid var(--border-color)' }}
                  >
                    <td style={{ padding: '9px 8px', fontWeight: 700, whiteSpace: 'nowrap' }}>
                      <span style={{ marginRight: '6px' }}>{getFlag(row.country)}</span>
                      <span>{row.country}</span>
                    </td>
                    <td style={{ textAlign: 'right', padding: '9px 8px', fontWeight: 700, whiteSpace: 'nowrap' }}>
                      {row.leads}
                      {renderDelta(row.leads, prevRow?.leads)}
                    </td>
                    <td style={{ textAlign: 'right', padding: '9px 8px' }}>
                      {row.newCount}
                    </td>
                    <td style={{ textAlign: 'center', padding: '9px 8px', whiteSpace: 'nowrap' }}>
                      <span style={{ fontWeight: 600 }}>{row.recall}</span>{' '}
                      <span style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
                        {row.recallPct.toFixed(1)}%
                      </span>
                    </td>
                    <td style={{ textAlign: 'center', padding: '9px 8px', whiteSpace: 'nowrap' }}>
                      <span style={{ fontWeight: 600 }}>{row.noAnswer}</span>{' '}
                      <span
                        style={{
                          fontSize: '10.5px',
                          color: row.leads > 0 && row.noAnsPct > 30 ? 'var(--badge-amber-text)' : 'var(--text-muted)',
                          fontWeight: row.leads > 0 && row.noAnsPct > 30 ? 700 : 500,
                        }}
                      >
                        {row.noAnsPct.toFixed(1)}%
                      </span>
                    </td>
                    <td style={{ textAlign: 'center', padding: '9px 8px', whiteSpace: 'nowrap' }}>
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '2px 8px',
                          borderRadius: '999px',
                          fontSize: '11.5px',
                          fontWeight: 800,
                          background: appStyle.bg,
                          color: appStyle.color,
                        }}
                      >
                        {row.approved} ({row.approvePct.toFixed(1)}%)
                      </span>
                      {renderDelta(row.approved, prevRow?.approve)}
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
                      style={{
                        textAlign: 'right',
                        padding: '9px 8px',
                        fontWeight: 800,
                        color: row.leads > 0 ? (faltaOk ? 'var(--badge-green-text)' : 'var(--badge-red-text)') : 'var(--text-muted)',
                      }}
                    >
                      {row.leads > 0 ? (faltaOk ? 'OK' : row.falta30.toFixed(1)) : '-'}
                    </td>
                    <td style={{ textAlign: 'right', padding: '9px 8px', fontWeight: 700 }}>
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
                  {totals.recall}{' '}
                  <span style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
                    {totals.recallPct.toFixed(1)}%
                  </span>
                </td>
                <td style={{ textAlign: 'center', padding: '10px 8px', whiteSpace: 'nowrap' }}>
                  {totals.noAnswer}{' '}
                  <span style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
                    {totals.noAnsPct.toFixed(1)}%
                  </span>
                </td>
                <td style={{ textAlign: 'center', padding: '10px 8px', whiteSpace: 'nowrap', color: getApproveBadgeStyle(totals.approvePct).color }}>
                  {totals.approved} ({totals.approvePct.toFixed(1)}%)
                  {renderDelta(totals.approved, activeCompareSnapshot?.totals?.approve)}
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
                <td style={{ textAlign: 'right', padding: '10px 8px' }}>
                  {totals.leads > 0 ? (totals.falta30 <= 0 ? 'OK' : totals.falta30.toFixed(1)) : '-'}
                </td>
                <td style={{ textAlign: 'right', padding: '10px 8px', whiteSpace: 'nowrap' }}>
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
    </div>
  );
}
