import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Flag,
  Plus,
  Search,
  RefreshCw,
  Crown,
  CheckCircle2,
  ExternalLink,
  Headphones,
  MessageSquare,
  Send,
  AlertCircle,
  FileSpreadsheet,
  Copy,
  Check,
  X,
} from 'lucide-react';
import { supabase } from '../utils/supabaseClient';
import OrderIdButton from '../components/OrderIdButton';
import { REPORT_CAMPAIGNS, REPORT_TYPES } from '../components/ReportOrderModal';
import { usePersistedState } from '../hooks/usePersistedState';

const STATUS_STYLE_MAP = {
  PENDIENTE: {
    label: '🟡 PENDIENTE',
    bg: 'var(--badge-amber-bg)',
    color: 'var(--badge-amber-text)',
  },
  EVALUADO: {
    label: '🟢 EVALUADO',
    bg: 'var(--badge-green-bg)',
    color: 'var(--badge-green-text)',
  },
  CORREGIDO: {
    label: '🟢 CORREGIDO',
    bg: 'var(--badge-green-bg)',
    color: 'var(--badge-green-text)',
  },
  'NO ASUMIR': {
    label: '🔵 NO ASUMIR',
    bg: 'rgba(6, 182, 212, 0.18)',
    color: '#06B6D4',
  },
  ASUMIR: {
    label: '🔴 ASUMIR',
    bg: 'var(--badge-red-bg)',
    color: 'var(--badge-red-text)',
  },
};

const QUICK_CHIPS = ['LISTO', 'Todo gud', 'Reportado a verificación', 'Asignar: '];
const POSTIT_QUICK_CHIPS = ['LISTO', 'Todo gud', 'Reportado a verificación', 'Asignar: '];
const TL_RESPONSE_STATUSES = ['EVALUADO', 'CORREGIDO', 'NO ASUMIR', 'ASUMIR'];

const STATUS_BUTTON_THEMES = {
  EVALUADO: {
    activeBg: '#0891b2',
    activeBorder: '#0e7490',
    accent: '#0891b2',
    darkAccent: '#22d3ee',
  },
  CORREGIDO: {
    activeBg: '#16a34a',
    activeBorder: '#15803d',
    accent: '#15803d',
    darkAccent: '#4ade80',
  },
  'NO ASUMIR': {
    activeBg: '#b45309',
    activeBorder: '#92400e',
    accent: '#b45309',
    darkAccent: '#fbbf24',
  },
  ASUMIR: {
    activeBg: '#dc2626',
    activeBorder: '#b91c1c',
    accent: '#dc2626',
    darkAccent: '#f87171',
  },
};

const POSTIT_THEMES = {
  'CORREGIR VENTA': {
    bar: '#eab308',
    light: { bg: '#fef9c3', border: '#eab308', activeBg: '#fde047', activeBorder: '#ca8a04', text: '#422006' },
    dark: { bg: 'rgba(234, 179, 8, 0.16)', border: '#eab308', activeBg: 'rgba(202, 138, 4, 0.36)', activeBorder: '#facc15', text: '#fef9c3' },
  },
  'RECHAZO AJENO': {
    bar: '#ef4444',
    light: { bg: '#fee2e2', border: '#ef4444', activeBg: '#fca5a5', activeBorder: '#b91c1c', text: '#450a0a' },
    dark: { bg: 'rgba(239, 68, 68, 0.16)', border: '#ef4444', activeBg: 'rgba(185, 28, 28, 0.38)', activeBorder: '#f87171', text: '#fee2e2' },
  },
  'TRASH AJENO': {
    bar: '#f97316',
    light: { bg: '#ffedd5', border: '#f97316', activeBg: '#fdba74', activeBorder: '#c2410c', text: '#431407' },
    dark: { bg: 'rgba(249, 115, 22, 0.16)', border: '#f97316', activeBg: 'rgba(194, 65, 12, 0.38)', activeBorder: '#fb923c', text: '#ffedd5' },
  },
  'VERIFICAR VENTA': {
    bar: '#22c55e',
    light: { bg: '#dcfce7', border: '#22c55e', activeBg: '#86efac', activeBorder: '#15803d', text: '#052e16' },
    dark: { bg: 'rgba(34, 197, 94, 0.16)', border: '#22c55e', activeBg: 'rgba(21, 128, 61, 0.38)', activeBorder: '#4ade80', text: '#dcfce7' },
  },
  'ESCUCHAR AUDIO': {
    bar: '#3b82f6',
    light: { bg: '#dbeafe', border: '#3b82f6', activeBg: '#93c5fd', activeBorder: '#1d4ed8', text: '#172554' },
    dark: { bg: 'rgba(59, 130, 246, 0.16)', border: '#3b82f6', activeBg: 'rgba(29, 78, 216, 0.38)', activeBorder: '#60a5fa', text: '#dbeafe' },
  },
  'AUTOGUARDADO / RECALL CON INFORMACION': {
    bar: '#9333ea',
    light: { bg: '#f3e8ff', border: '#9333ea', activeBg: '#d8b4fe', activeBorder: '#7e22ce', text: '#3b0764' },
    dark: { bg: 'rgba(147, 51, 234, 0.16)', border: '#a855f7', activeBg: 'rgba(126, 34, 206, 0.38)', activeBorder: '#c084fc', text: '#f3e8ff' },
  },
  OTROS: {
    bar: '#64748b',
    light: { bg: '#f1f5f9', border: '#64748b', activeBg: '#cbd5e1', activeBorder: '#334155', text: '#0f172a' },
    dark: { bg: 'rgba(100, 116, 139, 0.18)', border: '#64748b', activeBg: 'rgba(71, 85, 105, 0.42)', activeBorder: '#94a3b8', text: '#f1f5f9' },
  },
};

function formatShortTimePE(isoStr) {
  if (!isoStr) return '';
  try {
    return new Intl.DateTimeFormat('es-PE', {
      timeZone: 'America/Lima',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(isoStr));
  } catch {
    return '';
  }
}

function extractShortOpCode(code) {
  const str = String(code || '').trim();
  const m = str.match(/(\d+)$/);
  return m ? m[1] : str;
}
const TEAMS_QUICK_CHIPS = [
  'Recall con informacion',
  'Recall sin informacion',
  'Numero no existe',
  'Orden especial',
  'No asume fuera de turno',
];

function getPeruDDMMYYYY() {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Lima',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const [y, m, d] = parts.split('-');
    if (y && m && d) return `${d}-${m}-${y}`;
  } catch {
    // Fallback local
  }
  const now = new Date();
  return `${String(now.getDate()).padStart(2, '0')}-${String(now.getMonth() + 1).padStart(2, '0')}-${now.getFullYear()}`;
}

function getPeruIsoOffset(offsetDays = 0) {
  const target = new Date(Date.now() + offsetDays * 86400 * 1000);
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

function formatPeruIsoDate(isoInput) {
  if (!isoInput) return '';
  const dt = new Date(isoInput);
  if (isNaN(dt.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Lima',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(dt);
  } catch {
    return '';
  }
}

const SHORT_MONTHS_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function formatShortDateLabel(isoDate) {
  const parts = String(isoDate || '').split('-').map((n) => parseInt(n, 10));
  if (parts.length !== 3 || parts.some((n) => isNaN(n))) return isoDate;
  const [, m, d] = parts;
  return `${d} ${SHORT_MONTHS_ES[m - 1] || ''}`.trim();
}

function extractOperatorFromText(text) {
  const str = String(text || '').toUpperCase();
  const match = str.match(/\b(?:PEROP1AM|COLOP1AM|CO-OPERATOR|VE-OPERATOR|PERHR1AM|[A-Z]{2,6}OP[A-Z0-9]*)[A-Z0-9-]*-\d+\b/);
  return match ? match[0] : '';
}

function formatDateTimePE(isoStr) {
  if (!isoStr) return '-';
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return '-';
  return d.toLocaleString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function normalizeCmp(val) {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
}

export default function Reportes({
  userRole = 'operador',
  currentOperatorCode = '',
  currentOperatorName = '',
  defaultTeamLeader = 'Todos',
  teamLeadersList = [],
  operatorDirectoryList = [],
  onOpenReportModal,
  onReportsChanged,
  realtimeRefreshKey = 0,
}) {
  const isManager = userRole === 'admin' || userRole === 'tl';

  const operatorDirectoryMap = useMemo(() => {
    const map = new Map();
    operatorDirectoryList.forEach((op) => {
      const code = String(op.usuario || '').trim().toUpperCase();
      if (code) {
        map.set(code, {
          teamLeader: op.teamLeader || 'Sin asignar',
          operador: op.operador || code,
        });
      }
    });
    return map;
  }, [operatorDirectoryList]);

  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState('');

  const userKey = String(currentOperatorCode || userRole || 'anon').trim().toUpperCase();
  const tlStorageKey = `gtl_${userKey}_reportes_tl`;
  const hasSavedTLRef = useRef(
    typeof localStorage !== 'undefined' && localStorage.getItem(tlStorageKey) !== null
  );

  // Filtros Operador
  const [opDateFilter, setOpDateFilter] = usePersistedState(
    `gtl_${userKey}_reportes_op_date`,
    'mes'
  ); // 'hoy' | 'mes' | 'todos'

  // Filtros TL / Admin
  const [managerTab, setManagerTab] = usePersistedState(
    `gtl_${userKey}_reportes_tab`,
    'pendientes'
  ); // 'pendientes' | 'respondidos'
  const [selectedTL, setSelectedTL] = usePersistedState(
    tlStorageKey,
    userRole === 'tl' ? defaultTeamLeader || 'Todos' : 'Todos'
  );
  const [selectedCampaign, setSelectedCampaign] = usePersistedState(
    `gtl_${userKey}_reportes_campaign`,
    'Todas'
  );
  const [selectedType, setSelectedType] = usePersistedState(
    `gtl_${userKey}_reportes_type`,
    'Todos'
  );
  const [datePreset, setDatePreset] = usePersistedState(
    `gtl_${userKey}_reportes_date_preset`,
    'all'
  ); // 'all' | 'today' | 'yesterday' | '7days' | 'custom'
  const [customDate, setCustomDate] = usePersistedState(
    `gtl_${userKey}_reportes_custom_date`,
    ''
  );
  const [searchQuery, setSearchQuery] = usePersistedState(
    `gtl_${userKey}_reportes_search`,
    ''
  );
  const userChangedTLRef = useRef(false);
  const dateInputRef = useRef(null);

  // Estado de respuesta rápida por fila (report.id -> { status, response })
  const [drafts, setDrafts] = useState({});
  const [savingId, setSavingId] = useState('');

  // Estado del Tablero de Post-its (Pendientes)
  const [activePostitId, setActivePostitId] = useState(null);
  const [peelingIds, setPeelingIds] = useState({});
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

  // Mini-modales de copiado rápido (Solo Admin / TL)
  const [excelModalData, setExcelModalData] = useState(null);
  const [teamsModalData, setTeamsModalData] = useState(null);
  const [copiedBadge, setCopiedBadge] = useState('');

  const openExcelModal = (rep, cleanId) => {
    setExcelModalData({
      reportId: rep.id,
      id: cleanId,
      index: String(rep.index_id || rep.index || '').trim(),
      fecha: getPeruDDMMYYYY(),
      motivo: 'Error del op',
      correccion: String(rep.operator_comment || '').trim(),
    });
  };

  const handleCopyExcelRow = async (e) => {
    e.preventDefault();
    if (!excelModalData) return;
    const { reportId, id, index, fecha, motivo, correccion } = excelModalData;
    const line = `${id}\t${index}\t${fecha}\t${motivo}\t${correccion}`;
    try {
      await navigator.clipboard.writeText(line);
      setCopiedBadge(`excel_${reportId}`);
      setTimeout(() => setCopiedBadge(''), 1800);
      setExcelModalData(null);
    } catch (err) {
      console.error('Error copiando fila para Excel:', err);
    }
  };

  const openTeamsModal = (rep, cleanId) => {
    const draft = getDraft(rep);
    const opFromResponse =
      extractOperatorFromText(draft.response) ||
      extractOperatorFromText(rep.tl_response);
    setTeamsModalData({
      reportId: rep.id,
      orderId: cleanId,
      operatorCode: opFromResponse || String(rep.operator_code || '').trim(),
      motivo: String(rep.operator_comment || '').trim(),
      includeTl: false,
    });
  };

  const teamsModalLookup = useMemo(() => {
    if (!teamsModalData) return null;
    const code = String(teamsModalData.operatorCode || '').trim().toUpperCase();
    if (!code) return null;
    return operatorDirectoryMap.get(code) || null;
  }, [teamsModalData, operatorDirectoryMap]);

  const handleCopyTeamsText = async (e) => {
    e.preventDefault();
    if (!teamsModalData) return;
    const { reportId, orderId, operatorCode, motivo, includeTl } = teamsModalData;
    const baseText = `${orderId} / ${operatorCode} / ${motivo}`;
    const text =
      includeTl && teamsModalLookup?.teamLeader
        ? `${teamsModalLookup.teamLeader} / ${baseText}`
        : baseText;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedBadge(`teams_${reportId}`);
      setTimeout(() => setCopiedBadge(''), 1800);
      setTeamsModalData(null);
    } catch (err) {
      console.error('Error copiando texto para Teams:', err);
    }
  };

  useEffect(() => {
    if (userRole === 'tl' && !hasSavedTLRef.current && !userChangedTLRef.current && defaultTeamLeader) {
      setSelectedTL(defaultTeamLeader);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userRole, defaultTeamLeader]);

  const fetchReports = async (silent = false) => {
    if (!supabase) return;
    if (!silent) setLoading(true);
    setErrorMsg('');

    try {
      let query = supabase
        .from('order_reports')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500);

      if (!isManager && currentOperatorCode) {
        query = query.eq('operator_code', String(currentOperatorCode).toUpperCase());
      }

      const { data, error } = await query;
      if (error) throw error;

      const rows = data || [];
      setReports(rows);

      // Si es operador, marcar como leídos automáticamente sus reportes respondidos
      if (!isManager && currentOperatorCode) {
        const unreadIds = rows
          .filter((r) => r.status !== 'PENDIENTE' && r.is_read_by_operator === false)
          .map((r) => r.id);

        if (unreadIds.length > 0) {
          const { error: readErr } = await supabase
            .from('order_reports')
            .update({ is_read_by_operator: true })
            .in('id', unreadIds);

          if (!readErr) {
            setReports((prev) =>
              prev.map((r) =>
                unreadIds.includes(r.id) ? { ...r, is_read_by_operator: true } : r
              )
            );
            if (onReportsChanged) onReportsChanged();
          }
        }
      }
    } catch (err) {
      console.error('Error cargando reportes:', err);
      setErrorMsg(err?.message || 'No se pudieron cargar los reportes desde Supabase.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReports(realtimeRefreshKey > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userRole, currentOperatorCode, realtimeRefreshKey]);

  const getDraft = (rep) => {
    const existing = drafts[rep.id];
    if (existing) return existing;
    return {
      status: rep.status && rep.status !== 'PENDIENTE' ? rep.status : 'EVALUADO',
      response: rep.tl_response || '',
    };
  };

  const updateDraft = (id, patch) => {
    setDrafts((prev) => {
      const base = prev[id] || { status: 'EVALUADO', response: '' };
      return { ...prev, [id]: { ...base, ...patch } };
    });
  };

  const activePostitReport = useMemo(() => {
    if (!activePostitId) return null;
    return reports.find((r) => r.id === activePostitId) || null;
  }, [reports, activePostitId]);

  useEffect(() => {
    if (!activePostitId) return;
    const handleEsc = (e) => {
      if (e.key === 'Escape' && !excelModalData && !teamsModalData) {
        setActivePostitId(null);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [activePostitId, excelModalData, teamsModalData]);

  const handleSaveResponse = async (rep, e) => {
    if (e && typeof e.preventDefault === 'function') {
      e.preventDefault();
    }
    if (!supabase) return;
    const draft = getDraft(rep);
    setSavingId(rep.id);
    setErrorMsg('');
    setFeedbackMsg('');

    try {
      const responder = String(
        currentOperatorName || currentOperatorCode || 'Team Leader'
      ).trim();

      const { data: updatedReport, error } = await supabase
        .from('order_reports')
        .update({
          status: draft.status,
          tl_response: draft.response.trim(),
          responded_by: responder,
          responded_at: new Date().toISOString(),
          is_read_by_operator: false,
        })
        .eq('id', rep.id)
        .select()
        .single();

      if (error) throw error;

      const isArchivingFromPending =
        managerTab === 'pendientes' && rep.status === 'PENDIENTE';

      if (isArchivingFromPending && updatedReport) {
        setActivePostitId(null);
        setPeelingIds((prev) => ({ ...prev, [rep.id]: true }));
        setFeedbackMsg(`Reporte de orden ${rep.order_id} guardado como ${draft.status}.`);
        if (onReportsChanged) onReportsChanged();
        setTimeout(() => {
          setReports((prev) =>
            prev.map((r) => (r.id === rep.id ? updatedReport : r))
          );
          setPeelingIds((prev) => {
            const next = { ...prev };
            delete next[rep.id];
            return next;
          });
          setDrafts((prev) => {
            const next = { ...prev };
            delete next[rep.id];
            return next;
          });
        }, 460);
      } else {
        if (updatedReport) {
          setReports((prev) =>
            prev.map((r) => (r.id === rep.id ? updatedReport : r))
          );
        }
        setDrafts((prev) => {
          const next = { ...prev };
          delete next[rep.id];
          return next;
        });
        setFeedbackMsg(`Reporte de orden ${rep.order_id} guardado como ${draft.status}.`);
        if (onReportsChanged) onReportsChanged();
      }
    } catch (err) {
      console.error('Error al responder reporte:', err);
      setErrorMsg(err?.message || 'No se pudo guardar la respuesta.');
    } finally {
      setSavingId('');
    }
  };

  // Filtrado Operador
  const operatorFilteredReports = useMemo(() => {
    const now = new Date();
    const todayY = now.getFullYear();
    const todayM = now.getMonth();
    const todayD = now.getDate();

    return reports.filter((r) => {
      if (opDateFilter === 'todos') return true;
      const d = new Date(r.created_at);
      if (isNaN(d.getTime())) return true;
      if (opDateFilter === 'hoy') {
        return (
          d.getFullYear() === todayY &&
          d.getMonth() === todayM &&
          d.getDate() === todayD
        );
      }
      // 'mes'
      return d.getFullYear() === todayY && d.getMonth() === todayM;
    });
  }, [reports, opDateFilter]);

  // Filtrado TL / Admin (base sin tab para conteos de Pendientes/Respondidos)
  const managerBaseReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const tlTarget = normalizeCmp(selectedTL);
    const todayPeru = getPeruIsoOffset(0);
    const yesterdayPeru = getPeruIsoOffset(-1);
    const sevenDaysAgoPeru = getPeruIsoOffset(-7);

    return reports.filter((r) => {
      if (selectedTL !== 'Todos' && normalizeCmp(r.team_leader) !== tlTarget) {
        return false;
      }
      if (selectedCampaign !== 'Todas' && normalizeCmp(r.campaign) !== normalizeCmp(selectedCampaign)) {
        return false;
      }
      if (selectedType !== 'Todos' && r.report_type !== selectedType) {
        return false;
      }
      if (datePreset !== 'all') {
        const reportDatePeru = formatPeruIsoDate(r.created_at);
        if (!reportDatePeru) return false;
        if (datePreset === 'today' && reportDatePeru !== todayPeru) return false;
        if (datePreset === 'yesterday' && reportDatePeru !== yesterdayPeru) return false;
        if (datePreset === '7days' && reportDatePeru < sevenDaysAgoPeru) return false;
        if (datePreset === 'custom' && customDate && reportDatePeru !== customDate) return false;
      }
      if (q) {
        const matchOrder = String(r.order_id || '').toLowerCase().includes(q);
        const matchOp = String(r.operator_name || '').toLowerCase().includes(q);
        const matchCode = String(r.operator_code || '').toLowerCase().includes(q);
        const matchComment = String(r.operator_comment || '').toLowerCase().includes(q);
        if (!matchOrder && !matchOp && !matchCode && !matchComment) return false;
      }
      return true;
    });
  }, [reports, selectedTL, selectedCampaign, selectedType, datePreset, customDate, searchQuery]);

  const pendingCount = useMemo(
    () => managerBaseReports.filter((r) => r.status === 'PENDIENTE').length,
    [managerBaseReports]
  );

  const respondedCount = useMemo(
    () => managerBaseReports.filter((r) => r.status !== 'PENDIENTE').length,
    [managerBaseReports]
  );

  const managerVisibleReports = useMemo(() => {
    return managerBaseReports.filter((r) =>
      managerTab === 'pendientes' ? r.status === 'PENDIENTE' : r.status !== 'PENDIENTE'
    );
  }, [managerBaseReports, managerTab]);

  // =========================================================================
  // VISTA OPERADOR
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
                <Flag size={18} color="#F43F5E" />
                <span>Mis Reportes de Órdenes</span>
              </strong>
              <div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '3px' }}>
                Solicitudes de corrección, revisión de audio y rechazos enviados a tu Team Leader.
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ display: 'inline-flex', gap: '6px' }}>
                {[
                  { id: 'hoy', label: 'Hoy' },
                  { id: 'mes', label: 'Este Mes' },
                  { id: 'todos', label: 'Todos' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`gtl-btn-secondary ${opDateFilter === f.id ? 'active' : ''}`}
                    onClick={() => setOpDateFilter(f.id)}
                    style={{ borderRadius: '999px', padding: '6px 14px', fontSize: '12px' }}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                className="gtl-btn-primary"
                onClick={() => onOpenReportModal && onOpenReportModal()}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <Plus size={15} />
                <span>Nuevo Reporte</span>
              </button>
            </div>
          </div>
        </div>

        {errorMsg && (
          <div className="gtl-card" style={{ background: 'var(--badge-red-bg)', color: 'var(--badge-red-text)' }}>
            {errorMsg}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {loading ? (
            <div className="gtl-card" style={{ textAlign: 'center', padding: '28px', color: 'var(--text-secondary)' }}>
              Cargando tus reportes...
            </div>
          ) : operatorFilteredReports.length === 0 ? (
            <div className="gtl-card" style={{ textAlign: 'center', padding: '28px', color: 'var(--text-secondary)' }}>
              No tienes reportes registrados en este período.
            </div>
          ) : (
            operatorFilteredReports.map((rep) => {
              const st = STATUS_STYLE_MAP[rep.status] || STATUS_STYLE_MAP.PENDIENTE;
              return (
                <div key={rep.id} className="gtl-card" style={{ marginBottom: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '10px',
                      marginBottom: '10px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                      <OrderIdButton orderId={rep.order_id} userRole={userRole} />
                      <span className="gtl-pill" style={{ fontSize: '11px' }}>
                        {rep.campaign}
                      </span>
                      <span style={{ fontWeight: 800, fontSize: '13px', color: 'var(--text-primary)' }}>
                        {rep.report_type}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600 }}>
                        {formatDateTimePE(rep.created_at)}
                      </span>
                      <span
                        className="gtl-badge"
                        style={{ background: st.bg, color: st.color, fontSize: '12px', padding: '5px 12px' }}
                      >
                        {st.label}
                      </span>
                    </div>
                  </div>

                  <div
                    style={{
                      fontSize: '13px',
                      color: 'var(--text-secondary)',
                      lineHeight: 1.45,
                      marginBottom: rep.tl_response || rep.responded_by ? '12px' : 0,
                    }}
                  >
                    <strong style={{ color: 'var(--text-primary)' }}>Tu detalle: </strong>
                    {rep.operator_comment || '-'}
                  </div>

                  {(rep.tl_response || rep.responded_by) && (
                    <div
                      style={{
                        padding: '10px 14px',
                        borderRadius: '10px',
                        background: 'rgba(6, 182, 212, 0.1)',
                        border: '1px solid rgba(6, 182, 212, 0.28)',
                        fontSize: '13px',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px', marginBottom: '4px' }}>
                        <strong style={{ color: 'var(--accent-Warm)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                          <MessageSquare size={14} />
                          <span>Respuesta del TL {rep.responded_by ? `(${rep.responded_by})` : ''}</span>
                        </strong>
                        {rep.responded_at && (
                          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                            {formatDateTimePE(rep.responded_at)}
                          </span>
                        )}
                      </div>
                      <div style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                        {rep.tl_response || 'Sin comentario adicional.'}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </>
    );
  }

  // =========================================================================
  // VISTA TEAM LEADER / ADMIN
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
            marginBottom: '14px',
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
              <Flag size={18} color="#F43F5E" />
              <span>Bandeja de Reportes de Órdenes</span>
            </strong>
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '3px' }}>
              Gestiona correcciones, audios y revisiones en tiempo real con tu equipo.
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              className={`gtl-btn-secondary ${managerTab === 'pendientes' ? 'active' : ''}`}
              onClick={() => setManagerTab('pendientes')}
              style={{ borderRadius: '999px', padding: '7px 14px' }}
            >
              Pendientes ({pendingCount})
            </button>
            <button
              type="button"
              className={`gtl-btn-secondary ${managerTab === 'respondidos' ? 'active' : ''}`}
              onClick={() => setManagerTab('respondidos')}
              style={{ borderRadius: '999px', padding: '7px 14px' }}
            >
              Respondidos ({respondedCount})
            </button>
            <button
              type="button"
              className="gtl-btn-secondary"
              onClick={() => fetchReports(false)}
              disabled={loading}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <RefreshCw size={14} />
              <span>Recargar</span>
            </button>
            <button
              type="button"
              className="gtl-btn-primary"
              onClick={() => onOpenReportModal && onOpenReportModal()}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <Plus size={15} />
              <span>Reportar</span>
            </button>
          </div>
        </div>

        {/* Filtros */}
        <div className="gtl-controls-bar" style={{ marginBottom: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Crown size={15} color="var(--accent-Warm)" />
            <select
              className="gtl-select"
              style={{ minWidth: '190px' }}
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

          <select
            className="gtl-select"
            style={{ width: 'auto', minWidth: '140px' }}
            value={selectedCampaign}
            onChange={(e) => setSelectedCampaign(e.target.value)}
          >
            <option value="Todas">Todas las campañas</option>
            {REPORT_CAMPAIGNS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            className="gtl-select"
            style={{ width: 'auto', minWidth: '175px' }}
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value)}
          >
            <option value="Todos">Todos los motivos</option>
            {REPORT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <div style={{ display: 'inline-flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap', position: 'relative' }}>
            {[
              { id: 'all', label: 'Todas' },
              { id: 'today', label: 'Hoy' },
              { id: 'yesterday', label: 'Ayer' },
              { id: '7days', label: '7 días' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                className={`gtl-btn-secondary ${datePreset === p.id ? 'active' : ''}`}
                onClick={() => setDatePreset(p.id)}
                style={{ borderRadius: '999px', padding: '5px 12px', fontSize: '12px', fontWeight: 700 }}
              >
                {p.label}
              </button>
            ))}

            <button
              type="button"
              className={`gtl-btn-secondary ${datePreset === 'custom' && customDate ? 'active' : ''}`}
              onClick={() => {
                if (dateInputRef.current?.showPicker) {
                  dateInputRef.current.showPicker();
                } else {
                  dateInputRef.current?.click();
                }
              }}
              style={{ borderRadius: '999px', padding: '5px 12px', fontSize: '12px', fontWeight: 700 }}
              title="Elegir una fecha específica"
            >
              {datePreset === 'custom' && customDate
                ? `📅 ${formatShortDateLabel(customDate)}`
                : '📅 Fecha'}
            </button>

            {datePreset === 'custom' && customDate && (
              <button
                type="button"
                className="gtl-btn-secondary"
                onClick={() => {
                  setDatePreset('all');
                  setCustomDate('');
                }}
                title="Volver a Todas las fechas"
                style={{ borderRadius: '999px', padding: '5px 9px', fontSize: '12px', fontWeight: 700 }}
              >
                ✕
              </button>
            )}

            <input
              ref={dateInputRef}
              type="date"
              value={customDate}
              onChange={(e) => {
                const val = e.target.value;
                if (val) {
                  setCustomDate(val);
                  setDatePreset('custom');
                }
              }}
              style={{ position: 'absolute', opacity: 0, width: 0, height: 0, pointerEvents: 'none' }}
              tabIndex={-1}
            />
          </div>

          <div className="gtl-input-icon-wrap" style={{ flex: '1 1 220px', maxWidth: '300px' }}>
            <Search size={14} className="gtl-input-icon" />
            <input
              type="text"
              className="gtl-input gtl-input-with-icon"
              placeholder="Buscar ID, operador o detalle..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        {feedbackMsg && (
          <div
            style={{
              marginTop: '12px',
              padding: '9px 12px',
              borderRadius: '8px',
              background: 'var(--badge-green-bg)',
              color: 'var(--badge-green-text)',
              fontSize: '13px',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <CheckCircle2 size={15} />
            <span>{feedbackMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div
            style={{
              marginTop: '12px',
              padding: '9px 12px',
              borderRadius: '8px',
              background: 'var(--badge-red-bg)',
              color: 'var(--badge-red-text)',
              fontSize: '13px',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <AlertCircle size={15} />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Lista / Tablero de Reportes */}
      {managerTab === 'pendientes' ? (
        loading ? (
          <div className="gtl-card" style={{ textAlign: 'center', padding: '28px', color: 'var(--text-secondary)' }}>
            Cargando reportes desde Supabase...
          </div>
        ) : (
          (() => {
            const knownTypesSet = new Set(REPORT_TYPES);
            const sortedFifo = [...managerVisibleReports].sort(
              (a, b) => new Date(a.created_at) - new Date(b.created_at)
            );
            const allColumns = REPORT_TYPES.map((type) => ({
              type,
              items: sortedFifo.filter(
                (r) => String(r.report_type || '').trim().toUpperCase() === type
              ),
            }));
            const othersItems = sortedFifo.filter(
              (r) => !knownTypesSet.has(String(r.report_type || '').trim().toUpperCase())
            );
            if (othersItems.length > 0) {
              allColumns.push({ type: 'OTROS', items: othersItems });
            }
            const columns = allColumns.filter((col) => col.items.length > 0);
            const totalPendientes = columns.reduce((acc, col) => acc + col.items.length, 0);

            if (totalPendientes === 0) {
              return (
                <div
                  className="gtl-card"
                  style={{
                    textAlign: 'center',
                    padding: '32px 18px',
                    color: 'var(--text-secondary)',
                    fontWeight: 700,
                    fontSize: '14px',
                  }}
                >
                  ✅ ¡Todo al día! No hay reportes pendientes con los filtros actuales.
                </div>
              );
            }

            const colsClass =
              columns.length === 1 ? 'cols-1' : columns.length === 2 ? 'cols-2' : '';

            return (
              <div className={`gtl-postit-board ${colsClass}`}>
                {columns.map((col) => {
                  const themeDef = POSTIT_THEMES[col.type] || POSTIT_THEMES.OTROS;
                  const modePalette = isDark ? themeDef.dark : themeDef.light;
                  return (
                    <div
                      key={col.type}
                      style={{
                        minWidth: 0,
                        background: 'var(--bg-card)',
                        border: '1px solid var(--border-color)',
                        borderTop: `4px solid ${themeDef.bar}`,
                        borderRadius: '10px',
                        padding: '10px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px',
                        boxShadow: 'var(--shadow-soft)',
                      }}
                    >
                      {/* Encabezado de columna */}
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '6px',
                          paddingBottom: '6px',
                          borderBottom: '1px solid var(--border-color)',
                        }}
                      >
                        <span
                          style={{
                            fontSize: '11.5px',
                            fontWeight: 900,
                            letterSpacing: '0.03em',
                            color: 'var(--text-primary)',
                            textTransform: 'uppercase',
                          }}
                        >
                          {col.type}
                        </span>
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 800,
                            padding: '1px 8px',
                            borderRadius: '999px',
                            background: modePalette.bg,
                            color: isDark ? modePalette.text : themeDef.light.activeBorder,
                            border: `1px solid ${modePalette.border}`,
                          }}
                        >
                          {col.items.length}
                        </span>
                      </div>

                      {/* Post-its en orden FIFO (más antiguo arriba) */}
                      {col.items.length === 0 ? (
                        <div
                          style={{
                            textAlign: 'center',
                            padding: '18px 8px',
                            fontSize: '11.5px',
                            color: 'var(--text-muted)',
                            fontStyle: 'italic',
                          }}
                        >
                          Sin pendientes
                        </div>
                      ) : (
                        col.items.map((rep) => {
                          const isActive = activePostitId === rep.id;
                          const isPeeling = Boolean(peelingIds[rep.id]);
                          const cleanId =
                            String(rep.order_id || '').replace(/[^\d]/g, '').trim() ||
                            rep.order_id;
                          const shortCode = extractShortOpCode(rep.operator_code);
                          const shortTime = formatShortTimePE(rep.created_at);

                          return (
                            <div
                              key={rep.id}
                              className={`gtl-postit-card ${isActive ? 'active' : ''} ${isPeeling ? 'gtl-postit-peel-out' : ''
                                }`}
                              onClick={() => setActivePostitId(rep.id)}
                              style={{
                                background: isActive ? modePalette.activeBg : modePalette.bg,
                                border: `1px solid ${isActive ? modePalette.activeBorder : modePalette.border
                                  }`,
                                borderTop: `4px solid ${isActive ? modePalette.activeBorder : modePalette.border
                                  }`,
                                color: modePalette.text,
                                cursor: 'pointer',
                              }}
                            >
                              {/* Cabecera compacta del Post-it */}
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: '6px',
                                  marginBottom: '4px',
                                }}
                              >
                                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                                  <span
                                    style={{
                                      fontFamily: 'monospace',
                                      fontWeight: 900,
                                      fontSize: '13.5px',
                                    }}
                                  >
                                    #{cleanId}
                                  </span>
                                  {isActive && (
                                    <span
                                      style={{
                                        fontSize: '10px',
                                        fontWeight: 800,
                                        padding: '1px 6px',
                                        borderRadius: '999px',
                                        background: isDark
                                          ? 'rgba(0,0,0,0.35)'
                                          : 'rgba(255,255,255,0.75)',
                                        color: modePalette.text,
                                      }}
                                    >
                                      ⚡ En revisión
                                    </span>
                                  )}
                                </div>

                                <span style={{ fontSize: '10.5px', fontWeight: 700, opacity: 0.78 }}>
                                  {shortTime}
                                </span>
                              </div>

                              {/* Operador + código corto */}
                              <div
                                style={{
                                  fontSize: '11.5px',
                                  fontWeight: 700,
                                  opacity: 0.9,
                                  marginBottom: '4px',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {rep.operator_name} • {shortCode}
                              </div>

                              {/* Comentario truncado (1 línea) */}
                              <div
                                style={{
                                  fontSize: '11.5px',
                                  opacity: 0.85,
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {rep.operator_comment || 'Sin comentario'}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })()
        )
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {loading ? (
            <div className="gtl-card" style={{ textAlign: 'center', padding: '28px', color: 'var(--text-secondary)' }}>
              Cargando reportes desde Supabase...
            </div>
          ) : managerVisibleReports.length === 0 ? (
            <div className="gtl-card" style={{ textAlign: 'center', padding: '28px', color: 'var(--text-secondary)' }}>
              {managerTab === 'pendientes'
                ? '¡Excelente! No hay reportes pendientes para este filtro.'
                : 'No hay reportes respondidos para este filtro.'}
            </div>
          ) : (
            managerVisibleReports.map((rep) => {
              const st = STATUS_STYLE_MAP[rep.status] || STATUS_STYLE_MAP.PENDIENTE;
              const draft = getDraft(rep);
              const cleanId = String(rep.order_id || '').replace(/[^\d]/g, '').trim() || rep.order_id;

              return (
                <div key={rep.id} className="gtl-card" style={{ marginBottom: 0 }}>
                  {/* Fila superior: Info + 2wcall */}
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '10px',
                      marginBottom: '10px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 800, fontSize: '14px' }}>
                        {rep.operator_name}
                      </span>
                      <span
                        className="gtl-pill"
                        style={{ fontFamily: 'monospace', fontSize: '11px' }}
                      >
                        {rep.operator_code}
                      </span>
                      <span className="gtl-pill" style={{ fontSize: '11px' }}>
                        {rep.campaign}
                      </span>
                      <span
                        className="gtl-badge"
                        style={{ background: st.bg, color: st.color, fontSize: '11px' }}
                      >
                        {rep.report_type}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600 }}>
                        {formatDateTimePE(rep.created_at)}
                      </span>
                      <span
                        style={{
                          fontFamily: 'monospace',
                          fontWeight: 800,
                          fontSize: '13px',
                          padding: '4px 8px',
                          borderRadius: '6px',
                          background: 'var(--bg-elevated)',
                        }}
                      >
                        #{cleanId}
                      </span>
                      {isManager && (
                        <>
                          <button
                            type="button"
                            className="gtl-btn-secondary"
                            title="Copiar para Excel de Correcciones (Verificación)"
                            onClick={() => openExcelModal(rep, cleanId)}
                            style={{
                              padding: '5px 9px',
                              fontSize: '11px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              color: copiedBadge === `excel_${rep.id}` ? '#10B981' : undefined,
                              borderColor:
                                copiedBadge === `excel_${rep.id}`
                                  ? 'rgba(16, 185, 129, 0.45)'
                                  : undefined,
                            }}
                          >
                            {copiedBadge === `excel_${rep.id}` ? (
                              <Check size={12} />
                            ) : (
                              <FileSpreadsheet size={12} />
                            )}
                            <span>
                              {copiedBadge === `excel_${rep.id}` ? 'Copiado ✅' : 'Excel'}
                            </span>
                          </button>

                          <button
                            type="button"
                            className="gtl-btn-secondary"
                            title="Copiar reporte para grupo de Teams"
                            onClick={() => openTeamsModal(rep, cleanId)}
                            style={{
                              padding: '5px 9px',
                              fontSize: '11px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              color: copiedBadge === `teams_${rep.id}` ? '#10B981' : undefined,
                              borderColor:
                                copiedBadge === `teams_${rep.id}`
                                  ? 'rgba(16, 185, 129, 0.45)'
                                  : undefined,
                            }}
                          >
                            {copiedBadge === `teams_${rep.id}` ? (
                              <Check size={12} />
                            ) : (
                              <MessageSquare size={12} />
                            )}
                            <span>
                              {copiedBadge === `teams_${rep.id}` ? 'Copiado ✅' : 'Teams'}
                            </span>
                          </button>
                        </>
                      )}
                      <a
                        href={`https://panel.2wcall.com/order/change/${cleanId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="gtl-btn-secondary"
                        style={{
                          padding: '5px 10px',
                          fontSize: '11px',
                          textDecoration: 'none',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        <ExternalLink size={12} />
                        <span>Ver</span>
                      </a>
                      <a
                        href={`https://panel.2wcall.com/order/index/view/${cleanId}#call_records`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="gtl-btn-secondary"
                        style={{
                          padding: '5px 10px',
                          fontSize: '11px',
                          textDecoration: 'none',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        <Headphones size={12} />
                        <span>Audio</span>
                      </a>
                    </div>
                  </div>

                  {/* Comentario del Operador */}
                  <div
                    style={{
                      padding: '8px 12px',
                      borderRadius: '8px',
                      background: 'var(--bg-elevated)',
                      fontSize: '13px',
                      color: 'var(--text-primary)',
                      marginBottom: '12px',
                      lineHeight: 1.45,
                    }}
                  >
                    <strong style={{ color: 'var(--text-muted)', fontSize: '11px', textTransform: 'uppercase' }}>
                      Detalle del asesor ({rep.team_leader}):{' '}
                    </strong>
                    {rep.operator_comment || '-'}
                  </div>

                  {/* Controles de respuesta rápida */}
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      gap: '8px',
                    }}
                  >
                    <select
                      className="gtl-select"
                      style={{ width: 'auto', minWidth: '145px', fontWeight: 700 }}
                      value={draft.status}
                      onChange={(e) => updateDraft(rep.id, { status: e.target.value })}
                    >
                      {TL_RESPONSE_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>

                    <input
                      type="text"
                      className="gtl-input"
                      style={{ flex: '1 1 220px' }}
                      placeholder="Escribe una respuesta o elige un atajo..."
                      value={draft.response}
                      onChange={(e) => updateDraft(rep.id, { response: e.target.value })}
                    />

                    <div style={{ display: 'inline-flex', gap: '5px', flexWrap: 'wrap' }}>
                      {QUICK_CHIPS.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          className="gtl-btn-secondary"
                          style={{
                            padding: '5px 10px',
                            fontSize: '11px',
                            borderRadius: '999px',
                          }}
                          onClick={() => updateDraft(rep.id, { response: chip })}
                        >
                          {chip}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      className="gtl-btn-primary"
                      disabled={savingId === rep.id}
                      onClick={(e) => handleSaveResponse(rep, e)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        padding: '8px 14px',
                      }}
                    >
                      <Send size={13} />
                      <span>{savingId === rep.id ? 'Enviando...' : 'Guardar'}</span>
                    </button>
                  </div>

                  {rep.status !== 'PENDIENTE' && rep.responded_by && (
                    <div style={{ marginTop: '8px', fontSize: '11px', color: 'var(--text-muted)' }}>
                      Última respuesta por <strong>{rep.responded_by}</strong> • {formatDateTimePE(rep.responded_at)}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* MODAL DE ENFOQUE ESTILO POST-IT (Pendientes) */}
      {isManager && managerTab === 'pendientes' && activePostitReport && (() => {
        const rep = activePostitReport;
        const typeKey = String(rep.report_type || '').trim().toUpperCase();
        const themeDef = POSTIT_THEMES[typeKey] || POSTIT_THEMES.OTROS;
        const modePalette = isDark ? themeDef.dark : themeDef.light;
        const draft = getDraft(rep);
        const cleanId =
          String(rep.order_id || '').replace(/[^\d]/g, '').trim() || rep.order_id;
        const shortTime = formatShortTimePE(rep.created_at);
        const isSavingThis = savingId === rep.id;

        return (
          <div
            onClick={() => setActivePostitId(null)}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 1000,
              background: 'rgba(2, 6, 23, 0.62)',
              backdropFilter: 'blur(4px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px',
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '92vw',
                maxWidth: '560px',
                borderRadius: '16px',
                background: isDark ? '#0f172a' : modePalette.bg,
                border: `2px solid ${modePalette.activeBorder}`,
                borderTop: `8px solid ${themeDef.bar}`,
                boxShadow: '0 26px 60px rgba(0, 0, 0, 0.38)',
                color: isDark ? '#f8fafc' : modePalette.text,
                overflow: 'hidden',
                maxHeight: '92vh',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              {/* 1. Cabecera */}
              <div
                style={{
                  padding: '16px 20px 12px',
                  background: isDark ? modePalette.activeBg : modePalette.bg,
                  borderBottom: `1px solid ${modePalette.border}`,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span
                      style={{
                        fontSize: '10.5px',
                        fontWeight: 900,
                        letterSpacing: '0.04em',
                        textTransform: 'uppercase',
                        padding: '3px 9px',
                        borderRadius: '999px',
                        background: themeDef.bar,
                        color: '#ffffff',
                      }}
                    >
                      {rep.report_type || 'OTROS'}
                    </span>
                    <span
                      style={{
                        fontFamily: 'monospace',
                        fontSize: '20px',
                        fontWeight: 900,
                      }}
                    >
                      #{cleanId}
                    </span>
                    <span style={{ fontSize: '12px', fontWeight: 700, opacity: 0.8 }}>
                      {shortTime}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActivePostitId(null)}
                    title="Cerrar (Esc)"
                    style={{
                      background: isDark ? 'rgba(0,0,0,0.28)' : 'rgba(255,255,255,0.65)',
                      border: `1px solid ${modePalette.border}`,
                      color: isDark ? '#f8fafc' : modePalette.text,
                      borderRadius: '8px',
                      width: '30px',
                      height: '30px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                    }}
                  >
                    <X size={16} />
                  </button>
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '8px',
                    marginTop: '8px',
                    fontSize: '12.5px',
                    fontWeight: 700,
                  }}
                >
                  <span>{rep.operator_name}</span>
                  <span
                    style={{
                      fontFamily: 'monospace',
                      fontSize: '11px',
                      padding: '2px 7px',
                      borderRadius: '6px',
                      background: isDark ? 'rgba(0,0,0,0.32)' : 'rgba(255,255,255,0.72)',
                    }}
                  >
                    {rep.operator_code}
                  </span>
                  <span
                    style={{
                      fontSize: '11px',
                      padding: '2px 7px',
                      borderRadius: '6px',
                      background: isDark ? 'rgba(0,0,0,0.32)' : 'rgba(255,255,255,0.72)',
                    }}
                  >
                    {rep.campaign}
                  </span>
                  <span style={{ fontSize: '11.5px', opacity: 0.85 }}>
                    TL: {rep.team_leader}
                  </span>
                </div>
              </div>

              {/* Cuerpo del modal con scroll suave si es muy alto */}
              <div
                style={{
                  padding: '16px 20px 18px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '14px',
                  overflowY: 'auto',
                }}
              >
                {/* 2. Comentario completo del operador */}
                <div
                  style={{
                    padding: '12px 14px',
                    borderRadius: '10px',
                    background: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.82)',
                    border: `1px solid ${isDark ? 'rgba(255,255,255,0.14)' : modePalette.border}`,
                    fontSize: '14px',
                    lineHeight: 1.5,
                    color: isDark ? '#f8fafc' : '#0f172a',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    maxHeight: '160px',
                    overflowY: 'auto',
                  }}
                >
                  {rep.operator_comment || 'Sin comentario'}
                </div>

                {/* 3. Barra de herramientas: Excel | Teams | Ver | Audio */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  <button
                    type="button"
                    className="gtl-btn-secondary"
                    title="Copiar para Excel de Correcciones (Verificación)"
                    onClick={() => openExcelModal(rep, cleanId)}
                    style={{
                      padding: '8px 14px',
                      fontSize: '12.5px',
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <FileSpreadsheet size={14} />
                    <span>Excel</span>
                  </button>
                  <button
                    type="button"
                    className="gtl-btn-secondary"
                    title="Copiar reporte para grupo de Teams"
                    onClick={() => openTeamsModal(rep, cleanId)}
                    style={{
                      padding: '8px 14px',
                      fontSize: '12.5px',
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <MessageSquare size={14} />
                    <span>Teams</span>
                  </button>
                  <a
                    href={`https://panel.2wcall.com/order/change/${cleanId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="gtl-btn-secondary"
                    style={{
                      padding: '8px 14px',
                      fontSize: '12.5px',
                      fontWeight: 700,
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <ExternalLink size={14} />
                    <span>Ver</span>
                  </a>
                  <a
                    href={`https://panel.2wcall.com/order/index/view/${cleanId}#call_records`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="gtl-btn-secondary"
                    style={{
                      padding: '8px 14px',
                      fontSize: '12.5px',
                      fontWeight: 700,
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <Headphones size={14} />
                    <span>Audio</span>
                  </a>
                </div>

                {/* 4. Selector de Estado en 1 clic (2x2) */}
                <div>
                  <div
                    style={{
                      fontSize: '11px',
                      fontWeight: 800,
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                      opacity: 0.78,
                      marginBottom: '6px',
                    }}
                  >
                    Estado de resolución
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(2, 1fr)',
                      gap: '8px',
                    }}
                  >
                    {TL_RESPONSE_STATUSES.map((statusOption) => {
                      const isSelected = draft.status === statusOption;
                      const stTheme = STATUS_BUTTON_THEMES[statusOption];
                      return (
                        <button
                          key={statusOption}
                          type="button"
                          onClick={() => updateDraft(rep.id, { status: statusOption })}
                          style={{
                            padding: '10px 12px',
                            borderRadius: '10px',
                            fontSize: '13px',
                            fontWeight: 800,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '6px',
                            transition: 'all 0.14s ease',
                            background: isSelected
                              ? stTheme.activeBg
                              : isDark
                                ? 'rgba(255,255,255,0.06)'
                                : 'rgba(255,255,255,0.75)',
                            color: isSelected
                              ? '#ffffff'
                              : isDark
                                ? stTheme.darkAccent
                                : stTheme.accent,
                            border: `2px solid ${isSelected
                              ? stTheme.activeBorder
                              : isDark
                                ? 'rgba(255,255,255,0.16)'
                                : 'rgba(15,23,42,0.14)'
                              }`,
                            boxShadow: isSelected
                              ? '0 4px 12px rgba(0,0,0,0.2)'
                              : 'none',
                          }}
                        >
                          {isSelected && <Check size={14} strokeWidth={3} />}
                          <span>{statusOption}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 5. Zona de Respuesta */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {POSTIT_QUICK_CHIPS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        className="gtl-btn-secondary"
                        onClick={() => updateDraft(rep.id, { response: chip })}
                        style={{
                          padding: '5px 11px',
                          fontSize: '11.5px',
                          borderRadius: '999px',
                          fontWeight: 700,
                        }}
                      >
                        {chip}
                      </button>
                    ))}
                  </div>

                  <textarea
                    rows={2}
                    autoFocus
                    className="gtl-input"
                    placeholder="Escribe la respuesta para el operador..."
                    value={draft.response}
                    onChange={(e) => updateDraft(rep.id, { response: e.target.value })}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !isSavingThis) {
                        e.preventDefault();
                        handleSaveResponse(rep, e);
                      }
                    }}
                    style={{
                      width: '100%',
                      fontSize: '13.5px',
                      lineHeight: 1.45,
                      padding: '10px 12px',
                      resize: 'vertical',
                    }}
                  />
                </div>

                {/* 6. Botón principal Responder y Archivar */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                  <button
                    type="button"
                    className="gtl-btn-primary"
                    disabled={isSavingThis}
                    onClick={(e) => handleSaveResponse(rep, e)}
                    style={{
                      width: '100%',
                      height: '42px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      fontSize: '13.5px',
                      fontWeight: 800,
                    }}
                  >
                    <Send size={15} />
                    <span>{isSavingThis ? 'Guardando...' : 'Responder y Archivar'}</span>
                  </button>
                  <div
                    style={{
                      textAlign: 'center',
                      fontSize: '11px',
                      fontWeight: 600,
                      opacity: 0.65,
                    }}
                  >
                    Atajo: Ctrl + Enter para archivar • Esc para cerrar
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* MINI-MODAL EXCEL (CORRECCIONES VERIFICACIÓN) */}
      {isManager && excelModalData && (
        <div
          className="gtl-modal-overlay"
          onClick={() => setExcelModalData(null)}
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
          <form
            className="gtl-card"
            onSubmit={handleCopyExcelRow}
            onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: '460px', marginBottom: 0 }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <strong style={{ fontSize: '15px', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                <FileSpreadsheet size={16} color="var(--accent-Warm)" />
                <span>Copiar para Excel (Correcciones CC Perú)</span>
              </strong>
              <button
                type="button"
                className="gtl-btn-secondary"
                onClick={() => setExcelModalData(null)}
                style={{ padding: '4px 6px' }}
              >
                <X size={15} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                  ID
                </label>
                <input
                  type="text"
                  className="gtl-input"
                  value={excelModalData.id}
                  onChange={(e) => setExcelModalData((prev) => ({ ...prev, id: e.target.value }))}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                  INDEX
                </label>
                <input
                  type="text"
                  className="gtl-input"
                  placeholder="Opcional..."
                  value={excelModalData.index}
                  onChange={(e) => setExcelModalData((prev) => ({ ...prev, index: e.target.value }))}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                  FECHA (DD-MM-YYYY)
                </label>
                <input
                  type="text"
                  className="gtl-input"
                  value={excelModalData.fecha}
                  onChange={(e) => setExcelModalData((prev) => ({ ...prev, fecha: e.target.value }))}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                  ERROR / MOTIVO DE CORRECCIÓN
                </label>
                <select
                  className="gtl-select"
                  value={excelModalData.motivo}
                  onChange={(e) => setExcelModalData((prev) => ({ ...prev, motivo: e.target.value }))}
                >
                  <option value="Error del op">Error del op</option>
                  <option value="Tomar en cuenta">Tomar en cuenta</option>
                </select>
              </div>
            </div>

            <div style={{ marginBottom: '14px' }}>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                CORRECCIÓN
              </label>
              <input
                type="text"
                className="gtl-input"
                autoFocus
                placeholder="Detalle de corrección..."
                value={excelModalData.correccion}
                onChange={(e) => setExcelModalData((prev) => ({ ...prev, correccion: e.target.value }))}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                type="button"
                className="gtl-btn-secondary"
                onClick={() => setExcelModalData(null)}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="gtl-btn-primary"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <Copy size={14} />
                <span>Copiar para Excel</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MINI-MODAL TEAMS */}
      {isManager && teamsModalData && (
        <div
          className="gtl-modal-overlay"
          onClick={() => setTeamsModalData(null)}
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
          <form
            className="gtl-card"
            onSubmit={handleCopyTeamsText}
            onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: '480px', marginBottom: 0 }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <strong style={{ fontSize: '15px', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                <MessageSquare size={16} color="var(--accent-Warm)" />
                <span>Copiar Reporte para Teams</span>
              </strong>
              <button
                type="button"
                className="gtl-btn-secondary"
                onClick={() => setTeamsModalData(null)}
                style={{ padding: '4px 6px' }}
              >
                <X size={15} />
              </button>
            </div>

            <div
              style={{
                fontSize: '12px',
                fontFamily: 'monospace',
                padding: '8px 10px',
                borderRadius: '8px',
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-color)',
                marginBottom: '10px',
                color: 'var(--text-secondary)',
              }}
            >
              {teamsModalData.includeTl && teamsModalLookup?.teamLeader
                ? `${teamsModalLookup.teamLeader} / `
                : ''}
              {teamsModalData.orderId} / {teamsModalData.operatorCode} / {teamsModalData.motivo || '...'}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
              {TEAMS_QUICK_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  className={`gtl-btn-secondary ${teamsModalData.motivo === chip ? 'active' : ''}`}
                  onClick={() => setTeamsModalData((prev) => ({ ...prev, motivo: chip }))}
                  style={{ padding: '4px 10px', fontSize: '11px', borderRadius: '999px' }}
                >
                  {chip}
                </button>
              ))}
            </div>

            <div style={{ marginBottom: '10px' }}>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                OPERADOR RESPONSABLE
              </label>
              <input
                type="text"
                className="gtl-input"
                placeholder="Ej. PEROP1AM-39747"
                value={teamsModalData.operatorCode}
                onChange={(e) => setTeamsModalData((prev) => ({ ...prev, operatorCode: e.target.value.toUpperCase() }))}
                style={{ fontFamily: 'monospace', fontWeight: 700 }}
              />
              <div style={{ marginTop: '6px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                {teamsModalLookup ? (
                  <span
                    className="gtl-badge"
                    style={{
                      background: 'var(--accent-Warm-soft)',
                      color: 'var(--accent-Warm)',
                      fontSize: '11px',
                      padding: '4px 9px',
                      fontWeight: 700,
                    }}
                  >
                    👑 TL (BD2): {teamsModalLookup.teamLeader} • {teamsModalLookup.operador}
                  </span>
                ) : (
                  <span
                    className="gtl-badge gtl-badge-amber"
                    style={{ fontSize: '11px', padding: '4px 9px', fontWeight: 700 }}
                  >
                    ⚠️ No encontrado en BD2
                  </span>
                )}

                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '11px',
                    fontWeight: 600,
                    color: 'var(--text-secondary)',
                    cursor: teamsModalLookup?.teamLeader ? 'pointer' : 'not-allowed',
                    opacity: teamsModalLookup?.teamLeader ? 1 : 0.5,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={Boolean(teamsModalData.includeTl)}
                    disabled={!teamsModalLookup?.teamLeader}
                    onChange={(e) =>
                      setTeamsModalData((prev) => ({ ...prev, includeTl: e.target.checked }))
                    }
                    style={{ width: '14px', height: '14px' }}
                  />
                  <span>Incluir TL en el texto copiado</span>
                </label>
              </div>
            </div>

            <div style={{ marginBottom: '14px' }}>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>
                MOTIVO / DETALLE
              </label>
              <input
                type="text"
                className="gtl-input"
                autoFocus
                placeholder="Ej. Recall con informacion"
                value={teamsModalData.motivo}
                onChange={(e) => setTeamsModalData((prev) => ({ ...prev, motivo: e.target.value }))}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                type="button"
                className="gtl-btn-secondary"
                onClick={() => setTeamsModalData(null)}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="gtl-btn-primary"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <Copy size={14} />
                <span>Copiar para Teams</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
