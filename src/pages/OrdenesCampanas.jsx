import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Layers,
  Upload,
  ExternalLink,
  AlertTriangle,
  Search,
  Copy,
  Check,
  Rocket,
  ChevronDown,
  ChevronUp,
  Users,
  Calendar,
  RefreshCw,
  Clock,
} from 'lucide-react';
import { supabase } from '../utils/supabaseClient';

const STUCK_COUNTRIES = [
  { label: 'CHILE', id: 26 },
  { label: 'COLOMBIA', id: 28 },
  { label: 'COSTA RICA', id: 67 },
  { label: 'ECUADOR', id: 88 },
  { label: 'MEXICO', id: 3 },
  { label: 'PARAGUAY', id: 84 },
  { label: 'PERU', id: 39 },
  { label: 'URUGUAY', id: 96 },
  { label: 'VENEZUELA', id: 103 },
];

const COUNTRY_IDS = {
  PERU: 39,
  CHILE: 26,
  ECUADOR: 88,
  URUGUAY: 96,
  'COSTA RICA': 67,
  PARAGUAY: 84,
  COLOMBIA: 28,
  MEXICO: 3,
  BOLIVIA: 66,
  HONDURAS: 104,
  VENEZUELA: 103,
};

// Modifica esto para ordenarlo segun pais en la vista

const MAIN_COUNTRIES = [
  'PERU',
  'MEXICO',
  'ECUADOR',
  'URUGUAY',
  'PARAGUAY',
  'CHILE',
  'COLOMBIA',
  'COSTA RICA',
];

const QUEUE_LEVELS = ['1-1 Priority Call', '1-1', '2-2', '3-3', '4-4', '5-2'];

const POST_SALE_QUEUES = [
  'Ecuador-PS-Auto',
  'Chile-PS-Auto',
  'Mexico-PS-Auto',
  'Peru-PS-Auto',
  'Colombia-PS-Auto',
  'Costa Rica-PS-Auto',
  'Uruguay-PS-Auto',
];

const isPostSaleText = (text) => {
  const norm = String(text || '').toUpperCase().trim();
  // Detecta PS al inicio (PSMEXICO, PSPERU), separado (-PS-, PS-Auto, PS ), o la palabra POST SALE / POSTSALE
  return (
    /(^|[\s\-_/])PS([A-Z]*|[\s\-_/]|$)/.test(norm) ||
    norm.includes('POST SALE') ||
    norm.includes('POSTSALE')
  );
};

const TARGET_CAMPAIGN_OPTIONS = [...Object.keys(COUNTRY_IDS), 'POST SALE'];

const HORARIO_OPTIONS = ['07:00-16:00', '13:00-22:00', '22:00-07:00'];

const STATUS_OPTIONS = ['A', 'OFF', 'Fa', 'LM', 'SP', 'LS', 'B'];

const URL_USUARIOS_COLAS =
  'https://panel.2wcall.com/queue/user/index?QueueUserSearch%5Buser_id%5D=&QueueUserSearch%5Bqueue_id%5D=&QueueUserSearch%5Bcall_center_id%5D%5B0%5D=5&per-page=500';

const URL_CONTROL_COLAS =
  'https://panel.2wcall.com/queue/control/index?QueueSearch%5Bid%5D=&QueueSearch%5Bname%5D=&QueueSearch%5Bpartner_id%5D=&QueueSearch%5Bcountry_id%5D%5B0%5D=26&QueueSearch%5Bcountry_id%5D%5B1%5D=28&QueueSearch%5Bcountry_id%5D%5B2%5D=67&QueueSearch%5Bcountry_id%5D%5B3%5D=88&QueueSearch%5Bcountry_id%5D%5B4%5D=3&QueueSearch%5Bcountry_id%5D%5B5%5D=84&QueueSearch%5Bcountry_id%5D%5B6%5D=39&QueueSearch%5Bcountry_id%5D%5B7%5D=96&QueueSearch%5Bcountry_id%5D%5B8%5D=103&QueueSearch%5Bpriorities%5D=&QueueSearch%5Btype_primary%5D=&QueueSearch%5Bis_primary%5D=0&per-page=500';

const STORAGE_KEYS = {
  queues: 'gestiontl_oc_queues',
  usersQueues: 'gestiontl_oc_users_queues',
};

const extractUserId = (code) =>
  String(code || '')
    .trim()
    .match(/(\d+)$/)?.[1] || '';

function normalizeText(val) {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

function toTitleCase(str) {
  const clean = String(str || '').trim().toLowerCase();
  if (!clean) return '';
  return clean.replace(/\b\w/g, (c) => c.toUpperCase());
}

function getPeruIsoDate() {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Lima',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function formatIsoToPeruHHMM(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('es-PE', {
      timeZone: 'America/Lima',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);
  } catch {
    return '';
  }
}

function getPositiveMinMax(values) {
  let min = Infinity;
  let max = 0;
  values.forEach((v) => {
    if (v !== null && v !== undefined && !Number.isNaN(v) && v > 0) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
  });
  return {
    min: min === Infinity ? 0 : min,
    max,
  };
}

function getPastelBlueStyle(value, minVal, maxVal, isDark) {
  const border = isDark
    ? '1px solid rgba(255, 255, 255, 0.08)'
    : '1px solid rgba(255, 255, 255, 0.6)';

  if (value === null || value === undefined || Number.isNaN(value)) {
    return { border };
  }

  if (value <= 0 || maxVal <= 0) {
    return {
      background: isDark ? 'rgba(125, 211, 252, 0.06)' : '#f4f9fd',
      border,
      fontWeight: 500,
    };
  }

  const intensity =
    minVal === maxVal ? 0.45 : Math.min(1, Math.pow(value / maxVal, 0.7));

  const background = isDark
    ? `rgba(125, 211, 252, ${(0.1 + intensity * 0.24).toFixed(2)})`
    : `hsl(206, 72%, ${Math.round(95 - intensity * 23)}%)`;

  const color = isDark ? '#e0f2fe' : '#0c4a6e';
  const fontWeight = intensity >= 0.7 ? 700 : 600;

  return {
    background,
    color,
    fontWeight,
    border,
  };
}

function getPeruTimeHHMM() {
  try {
    return new Intl.DateTimeFormat('es-PE', {
      timeZone: 'America/Lima',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());
  } catch {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
}

function parseTimeToSeconds(timeVal) {
  const str = String(timeVal ?? '').trim();
  if (!str || str === '-' || str === '0') return 0;
  const parts = str.split(':').map((p) => parseInt(p, 10));
  if (parts.length < 2 || parts.some((n) => isNaN(n))) return 0;
  return (parts[0] || 0) * 3600 + (parts[1] || 0) * 60 + (parts[2] || 0);
}

function normalizeQueueName(val) {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function parseControlColasText(rawText) {
  if (!rawText || !rawText.trim()) return [];
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.split('\t').map((c) => c.replace(/\s+/g, ' ').trim()))
    .filter((cols) => cols.some((c) => c !== ''));

  const parsed = [];

  for (let i = 0; i < lines.length; i++) {
    const cols = lines[i];

    // 1. Detectar Capacity (X -> Y)
    const capIdx = cols.findIndex((c) => /^(\d+)\s*(?:->|→)\s*(\d+)$/.test(c));
    if (capIdx === -1) continue;
    const capMatch = cols[capIdx].match(/^(\d+)\s*(?:->|→)\s*(\d+)$/);
    const orLi = Number(capMatch[1]);
    const orBl = Number(capMatch[2]);

    // 2. Detectar Number of operators (A | B) estrictamente ANTES de capIdx
    let opsIdx = -1;
    let opAs = null;
    let opGe = null;
    for (let c = 0; c < capIdx; c++) {
      const opsMatch = cols[c].match(/^(\d+)\s*\|\s*(\d+)$/);
      if (opsMatch) {
        opsIdx = c;
        opAs = Number(opsMatch[1]);
        opGe = Number(opsMatch[2]);
        break;
      }
    }

    // 3. Detectar Country (ej. "39. Peru") y Name antes de capIdx
    let countryIdx = -1;
    let country = '';
    for (let c = 0; c < capIdx; c++) {
      const cMatch = cols[c].match(/^\d+\.\s*(.+)$/);
      if (cMatch) {
        countryIdx = c;
        country = cMatch[1].trim();
        break;
      }
    }

    let name = '';
    if (countryIdx !== -1 && countryIdx + 1 < capIdx) {
      const candidate = cols[countryIdx + 1];
      if (candidate && !/^\d+$/.test(candidate) && !/^\d+\s*\|\s*\d+$/.test(candidate)) {
        name = candidate;
      }
    }

    if (!name) {
      for (let c = 0; c < capIdx; c++) {
        if (c === countryIdx || c === opsIdx) continue;
        const cell = cols[c];
        if (!cell) continue;
        if (/^\d+$/.test(cell)) continue;
        if (/^\d+\.\s*/.test(cell)) continue;
        if (/^\d+\s*\|\s*\d+$/.test(cell)) continue;
        if (/^(Primary|Auto|Manual|Yes|No)$/i.test(cell)) continue;
        name = cell;
        break;
      }
    }

    if (!name || normalizeText(name) === 'NAME') continue;

    parsed.push({
      name: name.trim(),
      nameNorm: normalizeQueueName(name),
      country,
      orLi,
      orBl,
      opAs,
      opGe,
    });
  }

  return parsed;
}

function parseUsersQueuesText(rawText) {
  if (!rawText || !rawText.trim()) return {};
  const lines = rawText.split(/\r?\n/);
  const result = {};
  let currentUser = '';

  const userCodeRegex = /\b(?:PEROP|COLOP|VE-OPERATOR|CO-OPERATOR|PERHR|PERQL)[A-Z0-9-]*-\d+\b/i;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    if (!rawLine.trim()) continue;
    const cols = rawLine.split('\t').map((c) => c.trim());

    if (cols.some((c) => normalizeText(c) === 'USER') && cols.some((c) => normalizeText(c) === 'QUEUES')) {
      continue;
    }

    let foundCode = '';
    let codeColIdx = -1;
    for (let c = 0; c < Math.min(cols.length, 4); c++) {
      const m = cols[c].match(userCodeRegex);
      if (m) {
        foundCode = m[0].toUpperCase();
        codeColIdx = c;
        break;
      }
    }

    if (foundCode) {
      currentUser = foundCode;
      const queuesCell = (cols[codeColIdx + 1] || '').replace(/\s+/g, ' ').trim();
      result[currentUser] = queuesCell;
    } else if (currentUser && cols.length === 1) {
      // Continuación multilínea dentro de la celda de Queues
      const extra = cols[0].replace(/\s+/g, ' ').trim();
      if (extra && !/^CC-/i.test(extra)) {
        result[currentUser] = result[currentUser]
          ? `${result[currentUser]} ${extra}`
          : extra;
      }
    }
  }

  return result;
}

export default function OrdenesCampanas({
  operatorDirectoryList = [],
  bd3Results = [],
  userRole = 'tl',
  profile = null,
}) {
  const isManager = userRole === 'admin' || userRole === 'tl';

  const [activeTab, setActiveTab] = useState('tablero'); // 'tablero' | 'cambios' | 'cargar'
  const [stuckOrdersDate, setStuckOrdersDate] = useState(() => getPeruIsoDate());
  const [stuckCountryId, setStuckCountryId] = useState(39);
  const stuckDateInputRef = useRef(null);
  const [isDark, setIsDark] = useState(
    () => typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark'
  );

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const target = document.documentElement;
    const observer = new MutationObserver(() => {
      setIsDark(target.getAttribute('data-theme') === 'dark');
    });
    observer.observe(target, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  // Estado compartido en Supabase (public.ordenes_campanas_state, id='global')
  const [queuesData, setQueuesData] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.queues) || '[]');
    } catch {
      return [];
    }
  });
  const [usersQueuesObj, setUsersQueuesObj] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.usersQueues) || '{}');
    } catch {
      return {};
    }
  });
  const [sharedUpdatedAt, setSharedUpdatedAt] = useState('');
  const [sharedUpdatedBy, setSharedUpdatedBy] = useState('');
  const [loadingSharedState, setLoadingSharedState] = useState(false);

  const fetchSharedState = async () => {
    if (!supabase || !isManager) return;
    setLoadingSharedState(true);
    try {
      const { data, error } = await supabase
        .from('ordenes_campanas_state')
        .select('*')
        .eq('id', 'global')
        .maybeSingle();

      if (error) {
        console.error('Error cargando ordenes_campanas_state:', error);
        return;
      }

      if (data) {
        const nextQueues = Array.isArray(data.control_colas) ? data.control_colas : [];
        const nextUsers =
          data.usuarios_colas && typeof data.usuarios_colas === 'object'
            ? data.usuarios_colas
            : {};
        setQueuesData(nextQueues);
        setUsersQueuesObj(nextUsers);
        setSharedUpdatedAt(data.updated_at || '');
        setSharedUpdatedBy(data.updated_by || '');
        localStorage.setItem(STORAGE_KEYS.queues, JSON.stringify(nextQueues));
        localStorage.setItem(STORAGE_KEYS.usersQueues, JSON.stringify(nextUsers));
      }
    } catch (err) {
      console.error('Error de red en ordenes_campanas_state:', err);
    } finally {
      setLoadingSharedState(false);
    }
  };

  useEffect(() => {
    if (isManager) {
      fetchSharedState();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isManager]);

  const [rawControlText, setRawControlText] = useState('');
  const [rawUsersText, setRawUsersText] = useState('');
  const [showAllQueuesPreview, setShowAllQueuesPreview] = useState(false);
  const [loadFeedback, setLoadFeedback] = useState({ type: '', text: '' });

  // Filtros y estado local del Panel Operativo
  const [onlyConnectedToday, setOnlyConnectedToday] = useState(true);
  const [filterTL, setFilterTL] = useState('Todos');
  const [filterTurno, setFilterTurno] = useState('Todos');
  const [filterStatus, setFilterStatus] = useState('A');
  const [filterCampaign, setFilterCampaign] = useState('Todas');
  const [filterQueue2wcall, setFilterQueue2wcall] = useState('ALL');
  const [searchOp, setSearchOp] = useState('');

  const [statusOverrides, setStatusOverrides] = useState({});
  const [targetCampaigns, setTargetCampaigns] = useState({});
  const [copiedTeams, setCopiedTeams] = useState(false);
  const [sortConfig, setSortConfig] = useState({ key: 'operador', direction: 'asc' });

  const handleSort = (key) => {
    setSortConfig((prev) =>
      prev.key === key
        ? { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' }
        : { key, direction: 'asc' }
    );
  };

  const queuesMap = useMemo(() => {
    const map = new Map();
    queuesData.forEach((q) => {
      const key = normalizeQueueName(q.name || q.nameNorm);
      if (key) map.set(key, q);
    });
    return map;
  }, [queuesData]);

  const usersQueuesMap = useMemo(() => {
    const map = new Map();
    Object.entries(usersQueuesObj || {}).forEach(([k, v]) => {
      map.set(String(k).trim().toUpperCase(), String(v || ''));
    });
    return map;
  }, [usersQueuesObj]);

  const bd3ConnectedSet = useMemo(() => {
    const set = new Set();
    bd3Results.forEach((row) => {
      const code = String(row.usuario || '').trim().toUpperCase();
      if (code && parseTimeToSeconds(row.time) > 0) {
        set.add(code);
      }
    });
    return set;
  }, [bd3Results]);

  const operatorRows = useMemo(() => {
    return operatorDirectoryList
      .map((op) => {
        const code = String(op.usuario || '').trim().toUpperCase();
        const isConnected = bd3ConnectedSet.has(code);
        const defaultStatus = isConnected ? 'A' : 'OFF';
        const status = statusOverrides[code] || defaultStatus;
        const originCampaign = String(op.campaign || '').trim().toUpperCase();
        const turno = String(op.horario || op.turno || '-').trim();
        const currentQueues = usersQueuesMap.get(code) || '';
        const targetCampaign = targetCampaigns[code] || '';

        return {
          code,
          userId: extractUserId(code),
          operador: op.operador || code,
          teamLeader: op.teamLeader || 'Sin asignar',
          turno,
          isConnected,
          status,
          originCampaign,
          currentQueues,
          targetCampaign,
        };
      })
      .sort((a, b) => a.operador.localeCompare(b.operador));
  }, [operatorDirectoryList, bd3ConnectedSet, statusOverrides, usersQueuesMap, targetCampaigns]);

  const tlOptions = useMemo(() => {
    const set = new Set(operatorRows.map((r) => r.teamLeader).filter(Boolean));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [operatorRows]);

  const campaignOptions = useMemo(() => {
    let hasPostSale = false;
    const set = new Set();
    operatorRows.forEach((r) => {
      if (!r.originCampaign) return;
      if (isPostSaleText(r.originCampaign)) {
        hasPostSale = true;
      } else {
        set.add(r.originCampaign);
      }
    });
    const list = Array.from(set).sort((a, b) => a.localeCompare(b));
    if (hasPostSale) list.push('POST SALE');
    return list;
  }, [operatorRows]);

  const filteredOperators = useMemo(() => {
    const searchTokens = searchOp
      .trim()
      .toUpperCase()
      .split(/[\s,;|\n\r\t]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    const isMultiPaste = searchTokens.length > 1;
    const q = normalizeText(searchOp);

    return operatorRows.filter((row) => {
      if (isMultiPaste) {
        return searchTokens.some(
          (tok) => row.code === tok || row.userId === tok || row.code.includes(tok)
        );
      }

      if (onlyConnectedToday && !row.isConnected) return false;
      if (filterTL !== 'Todos' && normalizeText(row.teamLeader) !== normalizeText(filterTL)) {
        return false;
      }
      if (filterTurno !== 'Todos' && row.turno !== filterTurno) return false;
      if (filterStatus !== 'Todos' && row.status !== filterStatus) return false;
      if (filterCampaign !== 'Todas') {
        if (filterCampaign === 'POST SALE') {
          if (!isPostSaleText(row.originCampaign)) return false;
        } else if (row.originCampaign !== filterCampaign) {
          return false;
        }
      }

      if (filterQueue2wcall !== 'ALL') {
        const colasNorm = normalizeText(row.currentQueues || '');
        if (filterQueue2wcall === 'SIN_FILAS') {
          if (colasNorm !== '' && colasNorm !== '-') return false;
        } else if (filterQueue2wcall === 'PS-AUTO') {
          if (!isPostSaleText(row.currentQueues)) return false;
        } else if (!colasNorm.includes(normalizeText(filterQueue2wcall))) {
          return false;
        }
      }

      if (q) {
        const mName = normalizeText(row.operador).includes(q);
        const mCode = normalizeText(row.code).includes(q);
        if (!mName && !mCode) return false;
      }
      return true;
    });
  }, [
    operatorRows,
    onlyConnectedToday,
    filterTL,
    filterTurno,
    filterStatus,
    filterCampaign,
    filterQueue2wcall,
    searchOp,
  ]);

  const sortedOperators = useMemo(() => {
    const dir = sortConfig.direction === 'asc' ? 1 : -1;
    const list = [...filteredOperators];
    list.sort((a, b) => {
      const valA = String(a[sortConfig.key] || '');
      const valB = String(b[sortConfig.key] || '');
      return valA.localeCompare(valB, 'es', { sensitivity: 'base' }) * dir;
    });
    return list;
  }, [filteredOperators, sortConfig]);

  const visibleSelectedReassignments = useMemo(
    () => sortedOperators.filter((r) => Boolean(r.targetCampaign)),
    [sortedOperators]
  );

  const saveSharedState = async (nextControlColas, nextUsuariosColas) => {
    const nowIso = new Date().toISOString();
    const updater =
      profile?.operator_code || profile?.username || profile?.role || 'TL';

    setQueuesData(nextControlColas);
    setUsersQueuesObj(nextUsuariosColas);
    setSharedUpdatedAt(nowIso);
    setSharedUpdatedBy(updater);
    localStorage.setItem(STORAGE_KEYS.queues, JSON.stringify(nextControlColas));
    localStorage.setItem(STORAGE_KEYS.usersQueues, JSON.stringify(nextUsuariosColas));

    if (!supabase) return;

    const { error } = await supabase.from('ordenes_campanas_state').upsert(
      {
        id: 'global',
        control_colas: nextControlColas,
        usuarios_colas: nextUsuariosColas,
        updated_at: nowIso,
        updated_by: updater,
      },
      { onConflict: 'id' }
    );
    if (error) throw error;
  };

  // Handlers de carga Copy & Paste
  const handleProcessControlColas = async () => {
    const parsed = parseControlColasText(rawControlText);
    if (parsed.length === 0) {
      setLoadFeedback({
        type: 'error',
        text: 'No se detectaron colas válidas. Asegúrate de copiar toda la tabla desde 2wcall Control de Colas.',
      });
      return;
    }
    try {
      await saveSharedState(parsed, usersQueuesObj);
      setRawControlText('');
      setLoadFeedback({
        type: 'success',
        text: `Se procesaron y compartieron ${parsed.length} colas de 2wcall en Supabase (${getPeruTimeHHMM()} hrs).`,
      });
    } catch (err) {
      console.error('Error guardando Control de Colas en Supabase:', err);
      setLoadFeedback({
        type: 'error',
        text: err?.message || 'Se guardó localmente, pero hubo un error al sincronizar con Supabase.',
      });
    }
  };

  const handleProcessUsersQueues = async () => {
    const parsedObj = parseUsersQueuesText(rawUsersText);
    const count = Object.keys(parsedObj).length;
    if (count === 0) {
      setLoadFeedback({
        type: 'error',
        text: 'No se detectaron códigos de usuario válidos en el texto pegado.',
      });
      return;
    }
    try {
      await saveSharedState(queuesData, parsedObj);
      setRawUsersText('');
      setLoadFeedback({
        type: 'success',
        text: `Se procesaron y compartieron las colas de ${count} usuarios en Supabase (${getPeruTimeHHMM()} hrs).`,
      });
    } catch (err) {
      console.error('Error guardando Usuarios y Colas en Supabase:', err);
      setLoadFeedback({
        type: 'error',
        text: err?.message || 'Se guardó localmente, pero hubo un error al sincronizar con Supabase.',
      });
    }
  };

  const buildEditQueueUrl = (row) => {
    if (!row.userId || !row.targetCampaign) return '';
    const targetCountryId =
      row.targetCampaign === 'POST SALE'
        ? COUNTRY_IDS[row.originCampaign] || 39
        : COUNTRY_IDS[row.targetCampaign];
    if (!targetCountryId) return '';
    return `https://panel.2wcall.com/queue/user/edit?user_id=${row.userId}&country_id=${targetCountryId}`;
  };

  const handleOpenAllIn2wcall = () => {
    if (visibleSelectedReassignments.length === 0) return;
    for (let i = 0; i < visibleSelectedReassignments.length; i++) {
      const url = buildEditQueueUrl(visibleSelectedReassignments[i]);
      if (!url) continue;
      const win = window.open(url, '_blank');
      if (win) {
        try {
          win.opener = null;
        } catch {
          // Ignorar cross-origin
        }
      }
    }
  };

  const handleCopyTeamsSummary = async () => {
    if (visibleSelectedReassignments.length === 0) return;
    const hora = getPeruTimeHHMM();
    const groups = new Map();

    visibleSelectedReassignments.forEach((row) => {
      const originLabel = row.originCampaign ? toTitleCase(row.originCampaign) : 'Sin Campaña';
      const destLabel =
        row.targetCampaign === 'POST SALE' ? 'Post Sale' : toTitleCase(row.targetCampaign);
      const key = `${originLabel} a ${destLabel}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row.code);
    });

    const lines = Array.from(groups.entries()).map(([movement, codes]) => {
      const count = codes.length;
      const opWord = count === 1 ? 'Operador' : 'Operadores';
      return `${hora} / ${count} ${opWord} / ${movement} / ${codes.join(', ')}`;
    });

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedTeams(true);
      setTimeout(() => setCopiedTeams(false), 1800);
    } catch (err) {
      console.error('Error copiando resumen Teams:', err);
    }
  };

  if (!isManager) return null;

  return (
    <>
      {/* BARRA SUPERIOR: PESTAÑAS + ACCESOS DIRECTOS 2WCALL */}
      <div className="gtl-card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
            marginBottom: '12px',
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
              <Layers size={18} color="var(--accent-Warm)" />
              <span>Gestión de las ordenes de las campañas</span>
            </strong>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
              Monitoreo de colas por país, reasignación masiva en 2wcall y reporte directo para Teams.
            </div>
          </div>

          <div style={{ display: 'inline-flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`gtl-btn-secondary ${activeTab === 'tablero' ? 'active' : ''}`}
              onClick={() => setActiveTab('tablero')}
              style={{ borderRadius: '999px', padding: '7px 14px' }}
            >
              📊 Tablero de Órdenes
            </button>
            <button
              type="button"
              className={`gtl-btn-secondary ${activeTab === 'cambios' ? 'active' : ''}`}
              onClick={() => setActiveTab('cambios')}
              style={{ borderRadius: '999px', padding: '7px 14px' }}
            >
              🔄 Cambios de Operadores
            </button>
            <button
              type="button"
              className={`gtl-btn-secondary ${activeTab === 'cargar' ? 'active' : ''}`}
              onClick={() => setActiveTab('cargar')}
              style={{ borderRadius: '999px', padding: '7px 14px' }}
            >
              📥 Cargar Datos 2wcall
            </button>
          </div>
        </div>

        {/* Accesos directos a 2wcall */}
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="gtl-btn-secondary"
              onClick={() => window.open(URL_USUARIOS_COLAS, '_blank')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}
            >
              <Users size={14} />
              <span>Filas de los operadores</span>
              <ExternalLink size={12} />
            </button>

            <button
              type="button"
              className="gtl-btn-secondary"
              onClick={() => window.open(URL_CONTROL_COLAS, '_blank')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}
            >
              <Layers size={14} />
              <span>Ordenes de los países</span>
              <ExternalLink size={12} />
            </button>
          </div>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <select
              className="gtl-select"
              value={stuckCountryId}
              onChange={(e) => setStuckCountryId(Number(e.target.value))}
              style={{ width: 'auto', minWidth: '130px', padding: '5px 8px', fontSize: '12px', fontWeight: 700 }}
              title="País para buscar órdenes atoradas"
            >
              {STUCK_COUNTRIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>

            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', position: 'relative' }}>
              <button
                type="button"
                className="gtl-btn-secondary"
                onClick={() => {
                  if (stuckDateInputRef.current?.showPicker) {
                    stuckDateInputRef.current.showPicker();
                  } else {
                    stuckDateInputRef.current?.focus();
                    stuckDateInputRef.current?.click();
                  }
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '6px 10px',
                  fontSize: '12px',
                  fontWeight: 700,
                }}
                title="Elegir fecha de creación de órdenes"
              >
                <Calendar size={14} color="var(--badge-red-text)" />
                <span>
                  {(() => {
                    const [y, m, d] = String(stuckOrdersDate || getPeruIsoDate()).split('-');
                    return `${d}/${m}/${y}`;
                  })()}
                </span>
              </button>

              {stuckOrdersDate !== getPeruIsoDate() && (
                <button
                  type="button"
                  className="gtl-btn-secondary"
                  onClick={() => setStuckOrdersDate(getPeruIsoDate())}
                  style={{ padding: '6px 9px', fontSize: '11px', fontWeight: 700 }}
                  title="Volver a la fecha de hoy"
                >
                  Hoy
                </button>
              )}

              <input
                ref={stuckDateInputRef}
                type="date"
                value={stuckOrdersDate}
                onChange={(e) => {
                  if (e.target.value) setStuckOrdersDate(e.target.value);
                }}
                style={{ position: 'absolute', opacity: 0, width: 0, height: 0, pointerEvents: 'none' }}
                tabIndex={-1}
              />
            </div>
            <button
              type="button"
              className="gtl-btn-primary"
              onClick={() => {
                const [yyyy, mm, dd] = String(stuckOrdersDate || getPeruIsoDate()).split('-');
                const dateRange = `${dd}/${mm}/${yyyy} 0:00 - ${dd}/${mm}/${yyyy} 23:59`;
                const params = new URLSearchParams({
                  'OrderSearchReplicate[countries][]': String(stuckCountryId),
                  'OrderSearchReplicate[address_type]': '',
                  'OrderSearchReplicate[partner_id]': '1',
                  'OrderSearchReplicate[type_id]': '1',
                  'OrderSearchReplicate[type_date]': 'created_at',
                  'OrderSearchReplicate[date_range]': dateRange,
                  'OrderSearchReplicate[order_status]': '1',
                  'OrderSearchReplicate[intersectionUnionSwitcher]': '3',
                });
                window.open(`https://panel.2wcall.com/order/index/index?${params.toString()}`, '_blank');
              }}
              style={{
                background: '#F43F5E',
                borderColor: '#F43F5E',
                color: '#FFFFFF',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '12px',
                padding: '7px 13px',
              }}
            >
              <AlertTriangle size={14} />
              <span>🚨 ASIGNAR ÓRDENES ATORADAS</span>
            </button>
          </div>
        </div>
      </div>

      {/* PESTAÑA 1: TABLERO Y REASIGNACIÓN */}
      {activeTab === 'tablero' && (
        <>
          {/* TABLERO RESUMEN DE CAPACIDAD POR PAÍS */}
          <div className="gtl-card">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '8px',
                marginBottom: '12px',
              }}
            >
              <strong style={{ fontSize: '14px', textTransform: 'uppercase' }}>
                Filas de cada campaña:
              </strong>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span
                  className="gtl-badge"
                  style={{
                    background: 'var(--accent-Warm-soft)',
                    color: 'var(--accent-Warm)',
                    fontSize: '12px',
                    padding: '5px 10px',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <Clock size={13} />
                  <span>
                    Actualizado: {formatIsoToPeruHHMM(sharedUpdatedAt) || '--:--'} hrs
                    {sharedUpdatedBy ? ` • por ${sharedUpdatedBy}` : ''}
                  </span>
                </span>
                <button
                  type="button"
                  className="gtl-btn-secondary"
                  onClick={fetchSharedState}
                  disabled={loadingSharedState}
                  style={{
                    padding: '5px 10px',
                    fontSize: '12px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                  title="Recargar datos compartidos desde Supabase"
                >
                  <RefreshCw size={13} />
                  <span>{loadingSharedState ? 'Cargando...' : 'Actualizar'}</span>
                </button>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
                gap: '12px',
              }}
            >
              {MAIN_COUNTRIES.map((countryName) => {
                const countryDisplay = toTitleCase(countryName);
                let totalOrLi = 0;
                let totalOrBl = 0;

                const levelRows = QUEUE_LEVELS.reduce((acc, lvl) => {
                  const expectedName = `${countryDisplay} ${lvl}`;
                  const found = queuesMap.get(normalizeQueueName(expectedName));
                  if (lvl === '5-2' && !found) {
                    return acc;
                  }
                  if (found) {
                    totalOrLi += found.orLi;
                    totalOrBl += found.orBl;
                  }
                  acc.push({
                    label: expectedName,
                    found,
                  });
                  return acc;
                }, []);

                const grandTotal = totalOrLi + totalOrBl;

                const orLiRange = getPositiveMinMax(levelRows.map((lr) => lr.found?.orLi));
                const orBlRange = getPositiveMinMax(levelRows.map((lr) => lr.found?.orBl));
                const opAsRange = getPositiveMinMax(levelRows.map((lr) => lr.found?.opAs));
                const opGeRange = getPositiveMinMax(levelRows.map((lr) => lr.found?.opGe));

                return (
                  <div
                    key={countryName}
                    style={{
                      borderRadius: '10px',
                      border: '1px solid var(--border-color)',
                      background: 'var(--bg-elevated)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        padding: '8px 10px',
                        fontWeight: 800,
                        fontSize: '12px',
                        background: 'rgba(6, 182, 212, 0.12)',
                        borderBottom: '1px solid var(--border-color)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <span>{countryName}</span>
                      <span style={{ color: 'var(--accent-Warm)', fontFamily: 'monospace' }}>
                        Total: {grandTotal}
                      </span>
                    </div>

                    <table
                      style={{
                        width: '100%',
                        borderCollapse: 'collapse',
                        tableLayout: 'auto',
                        minWidth: 0,
                        fontSize: '12px',
                      }}
                    >
                      <thead>
                        <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                          <th style={{ width: '34%', textAlign: 'left', padding: '5px 6px', whiteSpace: 'nowrap', color: 'var(--text-muted)', fontSize: '11px', fontWeight: 800 }}>
                            COLA
                          </th>
                          <th
                            style={{ width: '16.5%', textAlign: 'center', padding: '5px 6px', whiteSpace: 'nowrap', color: 'var(--text-muted)', fontSize: '11px', fontWeight: 800 }}
                            title="Órdenes listas para ser gestionadas"
                          >
                            OR LI
                          </th>
                          <th
                            style={{ width: '16.5%', textAlign: 'center', padding: '5px 6px', whiteSpace: 'nowrap', color: 'var(--text-muted)', fontSize: '11px', fontWeight: 800 }}
                            title="Órdenes bloqueadas que se liberarán con el tiempo"
                          >
                            OR BL
                          </th>
                          <th
                            style={{ width: '16.5%', textAlign: 'center', padding: '5px 6px', whiteSpace: 'nowrap', color: 'var(--text-muted)', fontSize: '11px', fontWeight: 800 }}
                            title="Operadores asignados"
                          >
                            OP AS
                          </th>
                          <th
                            style={{ width: '16.5%', textAlign: 'center', padding: '5px 6px', whiteSpace: 'nowrap', color: 'var(--text-muted)', fontSize: '11px', fontWeight: 800 }}
                            title="Operadores gestionando"
                          >
                            OP GE
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {levelRows.map((lr) => {
                          const f = lr.found;
                          const noOps = !f || f.opAs === null || f.opAs === 0;
                          return (
                            <tr key={lr.label} style={{ borderBottom: '1px solid var(--border-color)' }}>
                              <td style={{ padding: '5px 6px', whiteSpace: 'nowrap', fontWeight: 600 }}>
                                {lr.label}
                              </td>
                              <td
                                style={{
                                  textAlign: 'center',
                                  padding: '5px 6px',
                                  whiteSpace: 'nowrap',
                                  ...getPastelBlueStyle(f ? f.orLi : null, orLiRange.min, orLiRange.max, isDark),
                                }}
                              >
                                {f ? f.orLi : '-'}
                              </td>
                              <td
                                style={{
                                  textAlign: 'center',
                                  padding: '5px 6px',
                                  whiteSpace: 'nowrap',
                                  ...getPastelBlueStyle(f ? f.orBl : null, orBlRange.min, orBlRange.max, isDark),
                                }}
                              >
                                {f ? f.orBl : '-'}
                              </td>
                              <td
                                style={{
                                  textAlign: 'center',
                                  padding: '5px 6px',
                                  whiteSpace: 'nowrap',
                                  ...getPastelBlueStyle(f ? f.opAs : null, opAsRange.min, opAsRange.max, isDark),
                                }}
                              >
                                {noOps ? (
                                  <span
                                    className="gtl-badge gtl-badge-red"
                                    style={{ fontSize: '10px', padding: '1px 5px', whiteSpace: 'nowrap' }}
                                  >
                                    Sin ops
                                  </span>
                                ) : (
                                  f.opAs
                                )}
                              </td>
                              <td
                                style={{
                                  textAlign: 'center',
                                  padding: '5px 6px',
                                  whiteSpace: 'nowrap',
                                  ...getPastelBlueStyle(f ? f.opGe : null, opGeRange.min, opGeRange.max, isDark),
                                }}
                              >
                                {f && f.opGe !== null ? f.opGe : '-'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr style={{ borderTop: '1px solid var(--border-strong)', background: 'rgba(148, 163, 184, 0.08)' }}>
                          <td style={{ padding: '5px 6px', whiteSpace: 'nowrap', fontWeight: 800 }}>TOTAL</td>
                          <td style={{ textAlign: 'center', padding: '5px 6px', whiteSpace: 'nowrap', fontWeight: 800 }}>
                            {totalOrLi}
                          </td>
                          <td style={{ textAlign: 'center', padding: '5px 6px', whiteSpace: 'nowrap', fontWeight: 800 }}>
                            {totalOrBl}
                          </td>
                          <td
                            colSpan={2}
                            style={{
                              textAlign: 'center',
                              padding: '5px 4px',
                              fontWeight: 800,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            <span
                              className="gtl-badge"
                              style={{
                                background: 'var(--accent-Warm-soft)',
                                color: 'var(--accent-Warm)',
                                fontSize: '11px',
                                padding: '2px 8px',
                                fontWeight: 800,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              Total: {grandTotal}
                            </span>
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                );
              })}
            </div>

            {/* BLOQUE SEPARADO: POST-VENTA (-PS-Auto) */}
            <div style={{ marginTop: '14px' }}>
              <div
                style={{
                  fontSize: '12px',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  color: 'var(--text-secondary)',
                  marginBottom: '8px',
                }}
              >
                Post-Venta (-PS-Auto)
              </div>
              <div
                style={{
                  borderRadius: '10px',
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-elevated)',
                  overflowX: 'auto',
                }}
              >
                <table className="gtl-table" style={{ fontSize: '12px' }}>
                  <thead>
                    <tr>
                      <th style={{ textAlign: 'left', padding: '7px 10px' }}>COLA</th>
                      <th style={{ textAlign: 'center' }} title="Órdenes listas para ser gestionadas">
                        OR LI
                      </th>
                      <th
                        style={{ textAlign: 'center' }}
                        title="Órdenes bloqueadas que se liberarán con el tiempo"
                      >
                        OR BL
                      </th>
                      <th style={{ textAlign: 'center' }} title="Operadores asignados">
                        OP AS
                      </th>
                      <th style={{ textAlign: 'center' }} title="Operadores gestionando">
                        OP GE
                      </th>
                      <th style={{ textAlign: 'center' }}>TOTAL</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      const psRows = POST_SALE_QUEUES.map((psName) => ({
                        psName,
                        f: queuesMap.get(normalizeQueueName(psName)),
                      }));
                      const psOrLiRange = getPositiveMinMax(psRows.map((r) => r.f?.orLi));
                      const psOrBlRange = getPositiveMinMax(psRows.map((r) => r.f?.orBl));
                      const psOpAsRange = getPositiveMinMax(psRows.map((r) => r.f?.opAs));
                      const psOpGeRange = getPositiveMinMax(psRows.map((r) => r.f?.opGe));

                      return psRows.map(({ psName, f }) => {
                        const noOps = !f || f.opAs === null || f.opAs === 0;
                        return (
                          <tr key={psName}>
                            <td style={{ padding: '6px 10px', fontWeight: 700 }}>{psName}</td>
                            <td
                              style={{
                                textAlign: 'center',
                                padding: '6px 8px',
                                ...getPastelBlueStyle(f ? f.orLi : null, psOrLiRange.min, psOrLiRange.max, isDark),
                              }}
                            >
                              {f ? f.orLi : '-'}
                            </td>
                            <td
                              style={{
                                textAlign: 'center',
                                padding: '6px 8px',
                                ...getPastelBlueStyle(f ? f.orBl : null, psOrBlRange.min, psOrBlRange.max, isDark),
                              }}
                            >
                              {f ? f.orBl : '-'}
                            </td>
                            <td
                              style={{
                                textAlign: 'center',
                                padding: '6px 8px',
                                ...getPastelBlueStyle(f ? f.opAs : null, psOpAsRange.min, psOpAsRange.max, isDark),
                              }}
                            >
                              {noOps ? (
                                <span
                                  className="gtl-badge gtl-badge-red"
                                  style={{ fontSize: '10px', padding: '2px 6px' }}
                                >
                                  Sin ops
                                </span>
                              ) : (
                                f.opAs
                              )}
                            </td>
                            <td
                              style={{
                                textAlign: 'center',
                                padding: '6px 8px',
                                ...getPastelBlueStyle(f ? f.opGe : null, psOpGeRange.min, psOpGeRange.max, isDark),
                              }}
                            >
                              {f && f.opGe !== null ? f.opGe : '-'}
                            </td>
                            <td style={{ textAlign: 'center', fontWeight: 800, color: 'var(--accent-Warm)' }}>
                              {f ? f.orLi + f.orBl : '-'}
                            </td>
                          </tr>
                        );
                      });
                    })()}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}

      {/* PESTAÑA 2: CAMBIOS DE OPERADORES */}
      {activeTab === 'cambios' && (
        <div className="gtl-card">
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
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '12px',
                  fontWeight: 700,
                  padding: '6px 10px',
                  borderRadius: '8px',
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-color)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={onlyConnectedToday}
                  onChange={(e) => setOnlyConnectedToday(e.target.checked)}
                  style={{ width: '15px', height: '15px' }}
                />
                <span>Solo conectados hoy</span>
              </label>

              <select
                className="gtl-select"
                value={filterTL}
                onChange={(e) => setFilterTL(e.target.value)}
                style={{ width: 'auto', minWidth: '170px' }}
              >
                <option value="Todos">Todos los TL</option>
                {tlOptions.map((tl) => (
                  <option key={tl} value={tl}>
                    {tl}
                  </option>
                ))}
              </select>

              <select
                className="gtl-select"
                value={filterTurno}
                onChange={(e) => setFilterTurno(e.target.value)}
                style={{ width: 'auto', minWidth: '130px' }}
              >
                <option value="Todos">Turnos</option>
                {HORARIO_OPTIONS.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>

              <select
                className="gtl-select"
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                style={{ width: 'auto', minWidth: '110px' }}
              >
                <option value="Todos">Todos</option>
                {STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>

              <select
                className="gtl-select"
                value={filterCampaign}
                onChange={(e) => setFilterCampaign(e.target.value)}
                style={{ width: 'auto', minWidth: '140px' }}
              >
                <option value="Todas">Campañas Asignadas</option>
                {campaignOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                className="gtl-select"
                value={filterQueue2wcall}
                onChange={(e) => setFilterQueue2wcall(e.target.value)}
                style={{ width: 'auto', minWidth: '155px' }}
                title="Filtrar según las filas asignadas en 2wcall"
              >
                <option value="ALL">Filas Asignadas</option>
                <option value="PERU">PERU</option>
                <option value="MEXICO">MEXICO</option>
                <option value="CHILE">CHILE</option>
                <option value="ECUADOR">ECUADOR</option>
                <option value="URUGUAY">URUGUAY</option>
                <option value="COSTA RICA">COSTA RICA</option>
                <option value="PARAGUAY">PARAGUAY</option>
                <option value="COLOMBIA">COLOMBIA</option>
                <option value="PS-AUTO">PostSale</option>
                <option value="SIN_FILAS">Sin filas</option>
              </select>

              <div className="gtl-input-icon-wrap" style={{ minWidth: '190px' }}>
                <Search size={14} className="gtl-input-icon" />
                <input
                  type="text"
                  className="gtl-input gtl-input-with-icon"
                  placeholder="Buscar o pegar varios códigos..."
                  value={searchOp}
                  onChange={(e) => setSearchOp(e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginLeft: 'auto' }}>
              <span className="gtl-badge" style={{ background: 'var(--accent-Warm-soft)', color: 'var(--accent-Warm)', fontWeight: 800 }}>
                {sortedOperators.length} en vista
              </span>

              <select
                className="gtl-select"
                value=""
                disabled={sortedOperators.length === 0}
                onChange={(e) => {
                  const dest = e.target.value;
                  if (!dest) return;
                  setTargetCampaigns((prev) => {
                    const next = { ...prev };
                    sortedOperators.forEach((r) => {
                      next[r.code] = dest;
                    });
                    return next;
                  });
                }}
                style={{ width: 'auto', minWidth: '190px', fontSize: '12px', fontWeight: 700 }}
                title="Asignar campaña destino a todos los operadores visibles"
              >
                <option value="">⚡ Asignar a todos ({sortedOperators.length})...</option>
                {[
                  'PERU',
                  'CHILE',
                  'ECUADOR',
                  'URUGUAY',
                  'COSTA RICA',
                  'PARAGUAY',
                  'COLOMBIA',
                  'MEXICO',
                  'POST SALE',
                ].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              {visibleSelectedReassignments.length > 0 && (
                <>
                  <button
                    type="button"
                    className="gtl-btn-primary"
                    onClick={handleOpenAllIn2wcall}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', padding: '7px 12px' }}
                  >
                    <Rocket size={14} />
                    <span>Abrir todos en 2wcall ({visibleSelectedReassignments.length})</span>
                  </button>

                  <button
                    type="button"
                    className="gtl-btn-secondary"
                    onClick={handleCopyTeamsSummary}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontSize: '12px',
                      color: copiedTeams ? '#10B981' : undefined,
                      borderColor: copiedTeams ? 'rgba(16, 185, 129, 0.45)' : undefined,
                    }}
                  >
                    {copiedTeams ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copiedTeams ? 'Copiado ✅' : '💬 Copiar Teams'}</span>
                  </button>

                  <button
                    type="button"
                    className="gtl-btn-secondary"
                    onClick={() => setTargetCampaigns({})}
                    style={{ fontSize: '12px' }}
                  >
                    Limpiar
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="gtl-table-scroll-x">
            <table className="gtl-table">
              <thead>
                <tr>
                  <th
                    onClick={() => handleSort('teamLeader')}
                    style={{ textAlign: 'left', minWidth: '140px', cursor: 'pointer', userSelect: 'none' }}
                  >
                    TL {sortConfig.key === 'teamLeader' && (sortConfig.direction === 'asc' ? '▲' : '▼')}
                  </th>
                  <th
                    onClick={() => handleSort('operador')}
                    style={{ textAlign: 'left', minWidth: '185px', cursor: 'pointer', userSelect: 'none' }}
                  >
                    Asesor {sortConfig.key === 'operador' && (sortConfig.direction === 'asc' ? '▲' : '▼')}
                  </th>
                  <th
                    onClick={() => handleSort('code')}
                    style={{ textAlign: 'center', minWidth: '125px', cursor: 'pointer', userSelect: 'none' }}
                  >
                    Usuario {sortConfig.key === 'code' && (sortConfig.direction === 'asc' ? '▲' : '▼')}
                  </th>
                  <th
                    onClick={() => handleSort('status')}
                    style={{ textAlign: 'center', width: '92px', cursor: 'pointer', userSelect: 'none' }}
                  >
                    Status {sortConfig.key === 'status' && (sortConfig.direction === 'asc' ? '▲' : '▼')}
                  </th>
                  <th
                    onClick={() => handleSort('originCampaign')}
                    style={{ textAlign: 'center', minWidth: '115px', cursor: 'pointer', userSelect: 'none' }}
                  >
                    CA {sortConfig.key === 'originCampaign' && (sortConfig.direction === 'asc' ? '▲' : '▼')}
                  </th>
                  <th
                    onClick={() => handleSort('currentQueues')}
                    style={{ textAlign: 'left', minWidth: '220px', cursor: 'pointer', userSelect: 'none' }}
                  >
                    Filas Asignadas {sortConfig.key === 'currentQueues' && (sortConfig.direction === 'asc' ? '▲' : '▼')}
                  </th>
                  <th
                    onClick={() => handleSort('targetCampaign')}
                    style={{ textAlign: 'center', minWidth: '155px', cursor: 'pointer', userSelect: 'none' }}
                  >
                    ¿A qué campaña irá? {sortConfig.key === 'targetCampaign' && (sortConfig.direction === 'asc' ? '▲' : '▼')}
                  </th>
                  <th style={{ textAlign: 'center', minWidth: '130px' }}>Acción</th>
                </tr>
              </thead>
              <tbody>
                {sortedOperators.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: '26px', color: 'var(--text-secondary)' }}>
                      No hay operadores que coincidan con los filtros activos.
                    </td>
                  </tr>
                ) : (
                  sortedOperators.map((row) => {
                    const editUrl = buildEditQueueUrl(row);
                    return (
                      <tr key={row.code}>
                        <td style={{ textAlign: 'left', fontSize: '12px', fontWeight: 600 }}>
                          {row.teamLeader}
                        </td>
                        <td style={{ textAlign: 'left', fontWeight: 700, fontSize: '13px' }}>
                          <div>{row.operador}</div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>
                            Turno: {row.turno}
                          </div>
                        </td>
                        <td style={{ textAlign: 'center', fontFamily: 'monospace', fontSize: '12px', fontWeight: 700 }}>
                          {row.code}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <select
                            className="gtl-select"
                            value={row.status}
                            onChange={(e) =>
                              setStatusOverrides((prev) => ({
                                ...prev,
                                [row.code]: e.target.value,
                              }))
                            }
                            style={{ padding: '4px 6px', fontSize: '12px', fontWeight: 700, width: '76px' }}
                          >
                            {STATUS_OPTIONS.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td style={{ textAlign: 'center', fontWeight: 700, fontSize: '12px' }}>
                          {row.originCampaign || '-'}
                        </td>
                        <td
                          style={{
                            textAlign: 'left',
                            fontSize: '11px',
                            color: 'var(--text-secondary)',
                            maxWidth: '280px',
                            whiteSpace: 'normal',
                            wordBreak: 'break-word',
                            lineHeight: 1.35,
                          }}
                        >
                          {row.currentQueues || (
                            <span style={{ color: 'var(--text-muted)' }}>Sin colas cargadas</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <select
                            className="gtl-select"
                            value={row.targetCampaign}
                            onChange={(e) =>
                              setTargetCampaigns((prev) => ({
                                ...prev,
                                [row.code]: e.target.value,
                              }))
                            }
                            style={{
                              padding: '5px 8px',
                              fontSize: '12px',
                              fontWeight: 700,
                              borderColor: row.targetCampaign ? 'var(--accent-Warm)' : undefined,
                            }}
                          >
                            <option value="">-- Elegir destino --</option>
                            {TARGET_CAMPAIGN_OPTIONS.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <button
                            type="button"
                            className="gtl-btn-primary"
                            disabled={!editUrl}
                            onClick={() => {
                              if (!editUrl) return;
                              const win = window.open(editUrl, '_blank');
                              if (win) {
                                try {
                                  win.opener = null;
                                } catch {
                                  // Ignorar cross-origin
                                }
                              }
                            }}
                            style={{
                              padding: '5px 10px',
                              fontSize: '11px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              opacity: editUrl ? 1 : 0.45,
                            }}
                          >
                            <span>Abrir 2wcall</span>
                            <ExternalLink size={12} />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PESTAÑA 3: CARGAR DATOS 2WCALL */}
      {activeTab === 'cargar' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {loadFeedback.text && (
            <div
              className="gtl-card"
              style={{
                marginBottom: 0,
                background:
                  loadFeedback.type === 'error'
                    ? 'var(--badge-red-bg)'
                    : 'var(--badge-green-bg)',
                color:
                  loadFeedback.type === 'error'
                    ? 'var(--badge-red-text)'
                    : 'var(--badge-green-text)',
                fontWeight: 700,
                fontSize: '13px',
              }}
            >
              {loadFeedback.text}
            </div>
          )}

          {/* 1. CONTROL DE COLAS */}
          <div className="gtl-card">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '8px',
                marginBottom: '10px',
              }}
            >
              <div>
                <strong style={{ fontSize: '15px', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  <Upload size={16} color="var(--accent-Warm)" />
                  <span>1. Ordenes de los países (queue/control/index)</span>
                </strong>
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  {queuesData.length > 0
                    ? `Cargadas actualmente: ${queuesData.length} colas${sharedUpdatedAt ? ` (${formatIsoToPeruHHMM(sharedUpdatedAt)} hrs)` : ''
                    }`
                    : 'Aún no hay colas cargadas.'}
                </div>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className="gtl-btn-secondary"
                  onClick={() => setRawControlText('')}
                >
                  Limpiar
                </button>
                <button
                  type="button"
                  className="gtl-btn-primary"
                  onClick={handleProcessControlColas}
                  disabled={!rawControlText.trim()}
                >
                  Procesar y Guardar
                </button>
              </div>
            </div>

            <textarea
              className="gtl-input"
              rows={6}
              placeholder="Pega aquí la tabla completa copiada desde 2wcall Control de Colas (queue/control/index)..."
              value={rawControlText}
              onChange={(e) => setRawControlText(e.target.value)}
              style={{ fontFamily: 'monospace', fontSize: '12px', resize: 'vertical' }}
            />

            {queuesData.length > 0 && (
              <div style={{ marginTop: '12px' }}>
                <button
                  type="button"
                  className="gtl-btn-secondary"
                  onClick={() => setShowAllQueuesPreview((v) => !v)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}
                >
                  {showAllQueuesPreview ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  <span>
                    {showAllQueuesPreview
                      ? 'Ocultar vista previa'
                      : `Ver ${queuesData.length} colas procesadas`}
                  </span>
                </button>

                {showAllQueuesPreview && (
                  <div className="gtl-table-scroll-20" style={{ marginTop: '10px' }}>
                    <table className="gtl-table" style={{ fontSize: '12px' }}>
                      <thead>
                        <tr>
                          <th style={{ textAlign: 'left' }}>País</th>
                          <th style={{ textAlign: 'left' }}>Cola</th>
                          <th style={{ textAlign: 'center' }}>OR LI</th>
                          <th style={{ textAlign: 'center' }}>OR BL</th>
                          <th style={{ textAlign: 'center' }}>OP AS</th>
                          <th style={{ textAlign: 'center' }}>OP GE</th>
                        </tr>
                      </thead>
                      <tbody>
                        {queuesData.map((q, idx) => (
                          <tr key={`${q.name}_${idx}`}>
                            <td style={{ textAlign: 'left' }}>{q.country || '-'}</td>
                            <td style={{ textAlign: 'left', fontWeight: 700 }}>{q.name}</td>
                            <td style={{ textAlign: 'center' }}>{q.orLi}</td>
                            <td style={{ textAlign: 'center' }}>{q.orBl}</td>
                            <td style={{ textAlign: 'center' }}>
                              {q.opAs === null ? 'Sin ops' : q.opAs}
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              {q.opGe === null ? '-' : q.opGe}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 2. USUARIOS Y COLAS */}
          <div className="gtl-card">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '8px',
                marginBottom: '10px',
              }}
            >
              <div>
                <strong style={{ fontSize: '15px', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  <Users size={16} color="var(--accent-Warm)" />
                  <span>2. Filas de los operadores (queue/user/index)</span>
                </strong>
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  {Object.keys(usersQueuesObj).length > 0
                    ? `Cargados actualmente: ${Object.keys(usersQueuesObj).length} usuarios${sharedUpdatedAt ? ` (${formatIsoToPeruHHMM(sharedUpdatedAt)} hrs)` : ''
                    }`
                    : 'Aún no hay colas de usuarios cargadas.'}
                </div>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className="gtl-btn-secondary"
                  onClick={() => setRawUsersText('')}
                >
                  Limpiar
                </button>
                <button
                  type="button"
                  className="gtl-btn-primary"
                  onClick={handleProcessUsersQueues}
                  disabled={!rawUsersText.trim()}
                >
                  Procesar y Guardar
                </button>
              </div>
            </div>

            <textarea
              className="gtl-input"
              rows={6}
              placeholder="Pega aquí la tabla completa copiada desde 2wcall Usuarios y Colas (queue/user/index)..."
              value={rawUsersText}
              onChange={(e) => setRawUsersText(e.target.value)}
              style={{ fontFamily: 'monospace', fontSize: '12px', resize: 'vertical' }}
            />
          </div>
        </div>
      )}
    </>
  );
}
