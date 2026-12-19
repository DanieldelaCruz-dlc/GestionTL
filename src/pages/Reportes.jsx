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
} from 'lucide-react';
import { supabase } from '../utils/supabaseClient';
import OrderIdButton from '../components/OrderIdButton';
import { REPORT_CAMPAIGNS, REPORT_TYPES } from '../components/ReportOrderModal';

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

const QUICK_CHIPS = ['LISTO', 'Todo gud', 'Reportado a verificación'];
const TL_RESPONSE_STATUSES = ['EVALUADO', 'CORREGIDO', 'NO ASUMIR', 'ASUMIR'];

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
  onOpenReportModal,
  onReportsChanged,
  realtimeRefreshKey = 0,
}) {
  const isManager = userRole === 'admin' || userRole === 'tl';

  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState('');

  // Filtros Operador
  const [opDateFilter, setOpDateFilter] = useState('mes'); // 'hoy' | 'mes' | 'todos'

  // Filtros TL / Admin
  const [managerTab, setManagerTab] = useState('pendientes'); // 'pendientes' | 'respondidos'
  const [selectedTL, setSelectedTL] = useState(
    userRole === 'tl' ? defaultTeamLeader || 'Todos' : 'Todos'
  );
  const [selectedCampaign, setSelectedCampaign] = useState('Todas');
  const [selectedType, setSelectedType] = useState('Todos');
  const [searchQuery, setSearchQuery] = useState('');
  const userChangedTLRef = useRef(false);

  // Estado de respuesta rápida por fila (report.id -> { status, response })
  const [drafts, setDrafts] = useState({});
  const [savingId, setSavingId] = useState('');

  useEffect(() => {
    if (userRole === 'tl' && !userChangedTLRef.current && defaultTeamLeader) {
      setSelectedTL(defaultTeamLeader);
    }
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
      if (q) {
        const matchOrder = String(r.order_id || '').toLowerCase().includes(q);
        const matchOp = String(r.operator_name || '').toLowerCase().includes(q);
        const matchCode = String(r.operator_code || '').toLowerCase().includes(q);
        const matchComment = String(r.operator_comment || '').toLowerCase().includes(q);
        if (!matchOrder && !matchOp && !matchCode && !matchComment) return false;
      }
      return true;
    });
  }, [reports, selectedTL, selectedCampaign, selectedType, searchQuery]);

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

      {/* Lista de Reportes */}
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
    </>
  );
}
