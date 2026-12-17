import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Target,
  TrendingUp,
  AlertTriangle,
  DollarSign,
  XCircle,
  Trash2,
  Clock,
  ShieldAlert,
  Search,
  CheckCircle2,
  Crown,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { getFlag } from './Operators';
import OperatorOrdersView from '../components/OperatorOrdersView';
import { supabase } from '../utils/supabaseClient';

const MINUTE_OPTIONS = [0, 5, 10, 15, 20, 30, 45, 60];
const REASON_OPTIONS = [
  'Feedback',
  'Reunión',
  'Capacitación',
  'Falla técnica',
  'Otro',
];

function parseNumeric(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (val === null || val === undefined || val === '') return 0;
  const cleaned = String(val)
    .replace(/[^\d.,-]/g, '')
    .replace(',', '.');
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? num : 0;
}

function parseTimeToSeconds(timeVal) {
  const str = String(timeVal ?? '').trim();
  if (!str || str === '-' || str === '0') return 0;
  const parts = str.split(':').map((p) => parseInt(p, 10));
  if (parts.length < 2 || parts.some((n) => isNaN(n))) return 0;
  const h = parts[0] || 0;
  const m = parts[1] || 0;
  const s = parts[2] || 0;
  return h * 3600 + m * 60 + s;
}

function formatSecondsToHMS(totalSec) {
  const clamped = Math.max(0, Math.round(totalSec));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function hasRecordedTime(timeVal) {
  return parseTimeToSeconds(timeVal) > 0;
}

function getTodayIsoDate() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export default function TablaResultados({
  resultsTableData = [],
  enrichedRecords = [],
  prevBd3Map = {},
  teamLeadersList = [],
  defaultTeamLeader = 'Todos',
  currentOperatorCode = '',
  userRole = 'admin',
  resetTrigger = 0,
  onReportOrder,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCampaign, setSelectedCampaign] = useState('Todas');
  const [selectedTL, setSelectedTL] = useState(defaultTeamLeader || 'Todos');
  const [selectedOperatorRow, setSelectedOperatorRow] = useState(null);
  const userChangedTLRef = useRef(false);

  // Ordenamiento por clic en encabezados
  const [sortField, setSortField] = useState('ventas');
  const [sortDir, setSortDir] = useState('desc');

  // Ajustes de tiempo adicional desde Supabase (public.operator_time_adjustments)
  const [adjustmentsMap, setAdjustmentsMap] = useState({});
  const [savingCode, setSavingCode] = useState('');
  const canEditTime = userRole === 'admin' || userRole === 'tl';
  const canInspectOrders = String(userRole || '').toLowerCase() !== 'operador';

  useEffect(() => {
    setSelectedOperatorRow(null);
  }, [resetTrigger]);

  useEffect(() => {
    if (!userChangedTLRef.current && defaultTeamLeader) {
      setSelectedTL(defaultTeamLeader);
    }
  }, [defaultTeamLeader]);

  // Cargar ajustes de tiempo de hoy al montar y al actualizar BD3_Resultados
  useEffect(() => {
    if (!supabase) return;
    let mounted = true;
    const todayIso = getTodayIsoDate();

    supabase
      .from('operator_time_adjustments')
      .select('operator_code, extra_minutes, reason')
      .eq('work_date', todayIso)
      .then(({ data, error }) => {
        if (!mounted) return;
        if (error) {
          console.error('Error cargando operator_time_adjustments:', error);
          return;
        }
        const nextMap = {};
        (data || []).forEach((item) => {
          const code = String(item.operator_code || '').trim().toUpperCase();
          if (code) {
            nextMap[code] = {
              extra_minutes: Number(item.extra_minutes) || 0,
              reason: item.reason || 'Feedback',
            };
          }
        });
        setAdjustmentsMap(nextMap);
      });

    return () => {
      mounted = false;
    };
  }, [resultsTableData]);

  const handleAdjustmentChange = async (operatorCode, nextMinutes, nextReason) => {
    const code = String(operatorCode || '').trim().toUpperCase();
    if (!code || !supabase) return;

    const todayIso = getTodayIsoDate();
    const extraMinutes = Number(nextMinutes) || 0;
    const reason = nextReason || 'Feedback';

    // Actualización optimista inmediata
    setAdjustmentsMap((prev) => ({
      ...prev,
      [code]: { extra_minutes: extraMinutes, reason },
    }));
    setSavingCode(code);

    try {
      const { error } = await supabase
        .from('operator_time_adjustments')
        .upsert(
          {
            operator_code: code,
            work_date: todayIso,
            extra_minutes: extraMinutes,
            reason,
          },
          { onConflict: 'operator_code,work_date' }
        );
      if (error) throw error;
    } catch (err) {
      console.error('Error guardando operator_time_adjustments:', err);
    } finally {
      setSavingCode('');
    }
  };

  // Solo mostrar operadores con tiempo registrado (> 00:00:00)
  const activeTimeRows = useMemo(() => {
    return resultsTableData.filter((row) => hasRecordedTime(row.time));
  }, [resultsTableData]);

  const tlOptions = useMemo(() => {
    const set = new Set(teamLeadersList.filter(Boolean));
    activeTimeRows.forEach((r) => {
      if (r.teamLeader && r.teamLeader !== 'Sin asignar') {
        set.add(r.teamLeader);
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [teamLeadersList, activeTimeRows]);

  const rowsForSelectedTL = useMemo(() => {
    if (!selectedTL || selectedTL === 'Todos') return activeTimeRows;
    const tlNorm = String(selectedTL).trim().toLowerCase();
    return activeTimeRows.filter(
      (row) => String(row.teamLeader || '').trim().toLowerCase() === tlNorm
    );
  }, [activeTimeRows, selectedTL]);

  const campaignsList = useMemo(() => {
    const unique = new Set(rowsForSelectedTL.map((r) => r.campana).filter(Boolean));
    return ['Todas', ...Array.from(unique).sort((a, b) => a.localeCompare(b, 'es'))];
  }, [rowsForSelectedTL]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rowsForSelectedTL.filter((row) => {
      if (selectedCampaign !== 'Todas' && row.campana !== selectedCampaign) {
        return false;
      }
      if (q) {
        const matchOp = String(row.operador || '').toLowerCase().includes(q);
        const matchUser = String(row.usuario || '').toLowerCase().includes(q);
        const matchTL = String(row.teamLeader || '').toLowerCase().includes(q);
        const matchCamp = String(row.campana || '').toLowerCase().includes(q);
        return matchOp || matchUser || matchTL || matchCamp;
      }
      return true;
    });
  }, [rowsForSelectedTL, selectedCampaign, searchQuery]);

  // Enriquecer filas filtradas con métricas calculadas, tiempos en segundos y ajuste adicional
  const computedRows = useMemo(() => {
    return filteredRows.map((row) => {
      const codeUpper = String(row.usuario || '').trim().toUpperCase();
      const ventas = parseNumeric(row.ventas);
      const meta = parseNumeric(row.meta);
      const faltante = parseNumeric(row.faltante);
      const reject = parseNumeric(row.reject);
      const trash = parseNumeric(row.trash);
      const check = parseNumeric(row.check);

      const totalGestionados = ventas + reject + trash;
      const approvePct = totalGestionados > 0 ? (ventas / totalGestionados) * 100 : 0;
      const rejectPct = totalGestionados > 0 ? (reject / totalGestionados) * 100 : 0;
      const trashPct = totalGestionados > 0 ? (trash / totalGestionados) * 100 : 0;

      const timeSeconds = parseTimeToSeconds(row.time);
      const saveSeconds = parseTimeToSeconds(row.save);

      const adj = adjustmentsMap[codeUpper] || { extra_minutes: 0, reason: 'Feedback' };
      const extraMinutes = Number(adj.extra_minutes) || 0;
      const extraReason = adj.reason || 'Feedback';

      const remainingSeconds = Math.max(0, 8 * 3600 - timeSeconds - extraMinutes * 60);
      const tiempoRestante = formatSecondsToHMS(remainingSeconds);

      return {
        ...row,
        codeUpper,
        ventas,
        meta,
        faltante,
        reject,
        trash,
        check,
        approvePct,
        rejectPct,
        trashPct,
        timeSeconds,
        saveSeconds,
        extraMinutes,
        extraReason,
        remainingSeconds,
        tiempoRestante,
      };
    });
  }, [filteredRows, adjustmentsMap]);

  const totals = useMemo(() => {
    let ventas = 0;
    let meta = 0;
    let faltante = 0;
    let reject = 0;
    let trash = 0;
    let weightedCheckSum = 0;
    let checkCount = 0;
    let simpleCheckSum = 0;
    let sumRowApprovePct = 0;
    let totalExtraMinutes = 0;

    computedRows.forEach((r) => {
      ventas += r.ventas;
      meta += r.meta;
      faltante += r.faltante;
      reject += r.reject;
      trash += r.trash;
      sumRowApprovePct += r.approvePct;
      totalExtraMinutes += r.extraMinutes;

      if (r.check > 0) {
        simpleCheckSum += r.check;
        checkCount += 1;
        if (r.ventas > 0) {
          weightedCheckSum += r.check * r.ventas;
        }
      }
    });

    const avgCheck =
      ventas > 0 && weightedCheckSum > 0
        ? weightedCheckSum / ventas
        : checkCount > 0
        ? simpleCheckSum / checkCount
        : 0;

    const compliancePct = meta > 0 ? (ventas / meta) * 100 : 0;
    const totalManaged = ventas + reject + trash;
    const groupRejectPct = totalManaged > 0 ? (reject / totalManaged) * 100 : 0;
    const groupTrashPct = totalManaged > 0 ? (trash / totalManaged) * 100 : 0;
    const groupAvgApprovePct =
      computedRows.length > 0 ? sumRowApprovePct / computedRows.length : 0;

    return {
      ventas,
      meta,
      faltante,
      reject,
      trash,
      avgCheck,
      compliancePct,
      groupRejectPct,
      groupTrashPct,
      groupAvgApprovePct,
      totalExtraMinutes,
    };
  }, [computedRows]);

  const sortedRows = useMemo(() => {
    const textFields = ['operador', 'usuario', 'campana'];
    return [...computedRows].sort((a, b) => {
      if (textFields.includes(sortField)) {
        const cmp = String(a[sortField] || '').localeCompare(
          String(b[sortField] || ''),
          'es',
          { sensitivity: 'base' }
        );
        if (cmp !== 0) return sortDir === 'asc' ? cmp : -cmp;
        return b.ventas - a.ventas;
      }
      const valA = Number(a[sortField]) || 0;
      const valB = Number(b[sortField]) || 0;
      if (valA !== valB) return sortDir === 'asc' ? valA - valB : valB - valA;
      return b.ventas - a.ventas;
    });
  }, [computedRows, sortField, sortDir]);

  const handleSortClick = (field) => {
    const textFields = ['operador', 'usuario', 'campana'];
    if (sortField === field) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortField(field);
      setSortDir(textFields.includes(field) ? 'asc' : 'desc');
    }
  };

  const renderSortArrow = (field) => {
    if (sortField !== field) return null;
    return sortDir === 'asc' ? ' ▲' : ' ▼';
  };

  const selectedOperatorOrders = useMemo(() => {
    if (!selectedOperatorRow?.usuario) return [];
    const targetCode = String(selectedOperatorRow.usuario).trim().toUpperCase();
    return enrichedRecords.filter(
      (r) => String(r.usuario || '').trim().toUpperCase() === targetCode
    );
  }, [selectedOperatorRow, enrichedRecords]);

  const getGoalBadgeClass = (ventas, meta, faltante) => {
    if (meta <= 0 && ventas <= 0) return 'gtl-badge-amber';
    if (faltante <= 0 || (meta > 0 && ventas >= meta)) return 'gtl-badge-green';
    if (meta > 0 && ventas / meta >= 0.7) return 'gtl-badge-amber';
    return 'gtl-badge-red';
  };

  const getApproveSmartBadgeClass = (approvePct, diffVsGrupo) => {
    if (approvePct < 30) return 'gtl-badge-red';
    if (diffVsGrupo <= -5) return 'gtl-badge-amber';
    return 'gtl-badge-green';
  };

  if (selectedOperatorRow && canInspectOrders) {
    return (
      <OperatorOrdersView
        operatorCode={selectedOperatorRow.usuario}
        operatorMeta={selectedOperatorRow}
        records={selectedOperatorOrders}
        userRole={userRole}
        onBack={() => setSelectedOperatorRow(null)}
        backLabel="← Volver a Tabla de Resultados"
        onReportOrder={onReportOrder}
      />
    );
  }

  return (
    <>
      {/* 1. RESUMEN DE KPIs PRINCIPALES */}
      <div className="gtl-kpi-grid">
        <div className="gtl-kpi-card">
          <div
            className="gtl-kpi-label"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
          >
            <Target size={14} color="var(--accent-Warm)" />
            <span>Ventas vs Meta</span>
          </div>
          <div className="gtl-kpi-value" style={{ color: 'var(--badge-green-text)' }}>
            {totals.ventas}{' '}
            <span style={{ fontSize: '16px', color: 'var(--text-secondary)', fontWeight: 600 }}>
              / {totals.meta}
            </span>
          </div>
          <div className="gtl-kpi-sub">
            {totals.compliancePct.toFixed(1)}% de cumplimiento
          </div>
        </div>

        <div className="gtl-kpi-card">
          <div
            className="gtl-kpi-label"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
          >
            <TrendingUp size={14} color="var(--badge-amber-text)" />
            <span>Faltante (F)</span>
          </div>
          <div
            className="gtl-kpi-value"
            style={{
              color:
                totals.faltante <= 0 ? 'var(--badge-green-text)' : 'var(--badge-amber-text)',
            }}
          >
            {totals.faltante}
          </div>
          <div className="gtl-kpi-sub">
            {totals.faltante <= 0 ? 'Meta alcanzada' : 'Unidades por cumplir'}
          </div>
        </div>

        <div className="gtl-kpi-card">
          <div
            className="gtl-kpi-label"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
          >
            <DollarSign size={14} color="var(--accent-Warm)" />
            <span>Check Promedio</span>
          </div>
          <div className="gtl-kpi-value" style={{ color: 'var(--accent-Warm)' }}>
            ${totals.avgCheck.toFixed(2)}
          </div>
          <div className="gtl-kpi-sub">Ticket promedio (USD)</div>
        </div>

        <div className="gtl-kpi-card">
          <div
            className="gtl-kpi-label"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
          >
            <XCircle size={14} color="var(--badge-red-text)" />
            <span>Reject</span>
          </div>
          <div className="gtl-kpi-value" style={{ color: 'var(--badge-red-text)' }}>
            {totals.reject}
          </div>
          <div className="gtl-kpi-sub">Rechazos acumulados</div>
        </div>

        <div className="gtl-kpi-card">
          <div
            className="gtl-kpi-label"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
          >
            <Trash2 size={14} color="var(--badge-amber-text)" />
            <span>Trash</span>
          </div>
          <div className="gtl-kpi-value" style={{ color: 'var(--badge-amber-text)' }}>
            {totals.trash}
          </div>
          <div className="gtl-kpi-sub">Órdenes descartadas</div>
        </div>
      </div>

      {/* 2. TABLA PRINCIPAL DE RESULTADOS */}
      <div className="gtl-card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
            marginBottom: '16px',
          }}
        >
          <div>
            <strong
              style={{
                fontSize: '15px',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <CheckCircle2 size={17} color="var(--accent-Warm)" />
              <span>Tabla de Resultados (BD3_Resultados)</span>
            </strong>
            <div
              style={{
                fontSize: '13px',
                color: 'var(--text-secondary)',
                marginTop: '4px',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                flexWrap: 'wrap',
              }}
            >
              <span>Operadores activos con tiempo registrado ({sortedRows.length} en vista).</span>
              {sortedRows.length > 0 && (
                <span
                  className="gtl-badge"
                  style={{
                    background: 'var(--accent-Warm-soft)',
                    color: 'var(--accent-Warm)',
                    border: '1px solid rgba(6, 182, 212, 0.35)',
                  }}
                >
                  Promedio Grupo: {totals.groupAvgApprovePct.toFixed(1)}%
                </span>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Crown size={15} color="var(--accent-Warm)" />
              <select
                className="gtl-select"
                style={{ width: 'auto', minWidth: '200px', fontWeight: 700 }}
                value={selectedTL}
                onChange={(e) => {
                  userChangedTLRef.current = true;
                  setSelectedTL(e.target.value);
                  setSelectedCampaign('Todas');
                }}
                title="Seleccionar Team Leader"
              >
                <option value="Todos">Todos los Team Leaders</option>
                {tlOptions.map((tl) => (
                  <option key={tl} value={tl}>
                    {tl}
                  </option>
                ))}
              </select>
            </div>

            <select
              className="gtl-select"
              style={{ width: 'auto', minWidth: '165px' }}
              value={selectedCampaign}
              onChange={(e) => setSelectedCampaign(e.target.value)}
            >
              {campaignsList.map((c) => (
                <option key={c} value={c}>
                  {c === 'Todas' ? 'Todas las campañas' : c}
                </option>
              ))}
            </select>

            <div className="gtl-input-icon-wrap" style={{ minWidth: '220px' }}>
              <Search size={14} className="gtl-input-icon" />
              <input
                type="text"
                className="gtl-input gtl-input-with-icon"
                placeholder="Buscar asesor o PEROP1AM..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>
        </div>

        {sortedRows.length === 0 ? (
          <div
            style={{
              padding: '36px 20px',
              textAlign: 'center',
              color: 'var(--text-secondary)',
              background: 'var(--bg-elevated)',
              borderRadius: '10px',
              border: '1px dashed var(--border-strong)',
            }}
          >
            <AlertTriangle
              size={28}
              color="var(--badge-amber-text)"
              style={{ marginBottom: '8px' }}
            />
            <div style={{ fontWeight: 700, fontSize: '14px', color: 'var(--text-primary)' }}>
              No hay operadores activos para mostrar
            </div>
            <div style={{ fontSize: '13px', marginTop: '4px' }}>
              Se ocultan automáticamente los operadores sin tiempo registrado (`00:00:00`).
            </div>
          </div>
        ) : (
          <div className="gtl-table-scroll-x">
            <table className="gtl-table">
              <thead>
                <tr>
                  <th style={{ textAlign: 'left', cursor: 'pointer', minWidth: '240px', whiteSpace: 'nowrap' }} onClick={() => handleSortClick('operador')}>
                    Asesor{renderSortArrow('operador')}
                  </th>
                  <th style={{ textAlign: 'center', cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={() => handleSortClick('usuario')}>
                    Código{renderSortArrow('usuario')}
                  </th>
                  <th style={{ textAlign: 'center', cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={() => handleSortClick('campana')}>
                    Campaña{renderSortArrow('campana')}
                  </th>
                  <th style={{ textAlign: 'center', cursor: 'pointer' }} onClick={() => handleSortClick('ventas')}>
                    Ventas{renderSortArrow('ventas')}
                  </th>
                  <th style={{ textAlign: 'center', cursor: 'pointer' }} onClick={() => handleSortClick('approvePct')}>
                    % Approve{renderSortArrow('approvePct')}
                  </th>
                  <th style={{ textAlign: 'center', cursor: 'pointer' }} onClick={() => handleSortClick('meta')}>
                    Meta{renderSortArrow('meta')}
                  </th>
                  <th style={{ textAlign: 'center', cursor: 'pointer' }} onClick={() => handleSortClick('timeSeconds')}>
                    Time{renderSortArrow('timeSeconds')}
                  </th>
                  <th style={{ textAlign: 'center', cursor: 'pointer' }} onClick={() => handleSortClick('reject')}>
                    Reject{renderSortArrow('reject')}
                  </th>
                  <th style={{ textAlign: 'center', cursor: 'pointer' }} onClick={() => handleSortClick('trash')}>
                    Trash{renderSortArrow('trash')}
                  </th>
                  <th style={{ textAlign: 'center', cursor: 'pointer' }} onClick={() => handleSortClick('check')}>
                    Check (USD){renderSortArrow('check')}
                  </th>
                  <th style={{ textAlign: 'center', cursor: 'pointer' }} onClick={() => handleSortClick('saveSeconds')}>
                    Save{renderSortArrow('saveSeconds')}
                  </th>
                  <th style={{ textAlign: 'center', cursor: 'pointer' }} onClick={() => handleSortClick('remainingSeconds')}>
                    Tiempo Restante{renderSortArrow('remainingSeconds')}
                  </th>
                  <th style={{ textAlign: 'center', cursor: 'pointer' }} onClick={() => handleSortClick('extraMinutes')}>
                    Tiempo Adicional{renderSortArrow('extraMinutes')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {sortedRows.map((row, idx) => {
                  const hasSaveTime = hasRecordedTime(row.save);
                  const diffVsGrupo = row.approvePct - totals.groupAvgApprovePct;

                  const prevEntry = prevBd3Map?.[row.codeUpper];
                  const hasPrev = prevEntry && typeof prevEntry.approvePct === 'number';
                  const deltaTrend = hasPrev ? row.approvePct - prevEntry.approvePct : 0;
                  const trendTooltip = hasPrev
                    ? `Antes: ${prevEntry.approvePct.toFixed(1)}% → Ahora: ${row.approvePct.toFixed(1)}% (${
                        deltaTrend >= 0 ? '+' : ''
                      }${deltaTrend.toFixed(1)}%)`
                    : '';

                  const goalBadge = getGoalBadgeClass(row.ventas, row.meta, row.faltante);
                  const approveSmartBadge = getApproveSmartBadgeClass(row.approvePct, diffVsGrupo);
                  const rejectAlert = row.reject >= 5;

                  const isOwnRow =
                    userRole === 'operador' &&
                    currentOperatorCode &&
                    row.codeUpper === String(currentOperatorCode).toUpperCase();

                  return (
                    <tr
                      key={`${row.usuario || 'row'}_${idx}`}
                      className={canInspectOrders ? 'clickable-row' : undefined}
                      onClick={
                        canInspectOrders
                          ? () => {
                              setSelectedOperatorRow(row);
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }
                          : undefined
                      }
                      title={
                        canInspectOrders
                          ? `Ver órdenes de ${row.operador || row.usuario}`
                          : undefined
                      }
                      style={{
                        ...(isOwnRow
                          ? {
                              background: 'rgba(6, 182, 212, 0.12)',
                              boxShadow: 'inset 3px 0 0 var(--accent-Warm)',
                            }
                          : {}),
                        cursor: canInspectOrders ? 'pointer' : 'default',
                      }}
                    >
                      {/* 1. ASESOR */}
                      <td style={{ fontWeight: 700, textAlign: 'left', minWidth: '240px', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span
                            style={
                              canInspectOrders
                                ? {
                                    textDecoration: 'underline',
                                    textDecorationColor: 'var(--accent-Warm)',
                                    textUnderlineOffset: '3px',
                                  }
                                : undefined
                            }
                          >
                            {row.operador || row.usuario || '-'}
                          </span>
                          {isOwnRow && (
                            <span
                              style={{
                                fontSize: '10px',
                                fontWeight: 800,
                                padding: '1px 6px',
                                borderRadius: '999px',
                                background: 'var(--accent-Warm)',
                                color: '#06121F',
                                flexShrink: 0,
                              }}
                            >
                              TÚ
                            </span>
                          )}
                        </div>
                        {selectedTL === 'Todos' &&
                          row.teamLeader &&
                          row.teamLeader !== 'Sin asignar' && (
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, marginTop: '2px' }}>
                              TL: {row.teamLeader}
                            </div>
                          )}
                      </td>

                      {/* 2. CÓDIGO */}
                      <td
                        style={{
                          fontFamily: 'monospace',
                          fontSize: '13px',
                          textAlign: 'center',
                          whiteSpace: 'nowrap',
                          color: isOwnRow ? 'var(--accent-Warm)' : 'var(--text-secondary)',
                          fontWeight: 700,
                        }}
                      >
                        {row.usuario || '-'}
                      </td>

                      {/* 3. CAMPAÑA */}
                      <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                        {row.campana ? (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              background: 'var(--bg-elevated)',
                              border: '1px solid var(--border-color)',
                              padding: '3px 8px',
                              borderRadius: '6px',
                              fontSize: '12px',
                              fontWeight: 700,
                            }}
                          >
                            {getFlag(row.campana)} {row.campana}
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>

                      {/* 4. VENTAS */}
                      <td style={{ textAlign: 'center' }}>
                        <span className={`gtl-badge ${goalBadge}`}>{row.ventas}</span>
                      </td>

                      {/* 5. % APPROVE */}
                      <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                        <span
                          className={`gtl-badge ${approveSmartBadge}`}
                          title={trendTooltip || `% Approve: ${row.approvePct.toFixed(1)}%`}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          <span>{row.approvePct.toFixed(1)}%</span>
                          {hasPrev && deltaTrend > 0.1 && (
                            <ArrowUp size={13} color="var(--badge-green-text)" strokeWidth={3} />
                          )}
                          {hasPrev && deltaTrend < -0.1 && (
                            <ArrowDown size={13} color="var(--badge-red-text)" strokeWidth={3} />
                          )}
                        </span>
                      </td>

                      {/* 6. META */}
                      <td style={{ textAlign: 'center', fontWeight: 700 }}>{row.meta}</td>

                      {/* 7. TIME */}
                      <td
                        style={{
                          textAlign: 'center',
                          fontFamily: 'monospace',
                          color: 'var(--text-secondary)',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {row.time || '00:00:00'}
                      </td>

                      {/* 8. REJECT */}
                      <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                        {row.reject > 0 ? (
                          <span
                            className="gtl-badge gtl-badge-red"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                          >
                            {rejectAlert && <AlertTriangle size={12} />}
                            {row.reject} ({row.rejectPct.toFixed(0)}%)
                          </span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>0 (0%)</span>
                        )}
                      </td>

                      {/* 9. TRASH */}
                      <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                        {row.trash > 0 ? (
                          <span className="gtl-badge gtl-badge-amber">
                            {row.trash} ({row.trashPct.toFixed(0)}%)
                          </span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>0 (0%)</span>
                        )}
                      </td>

                      {/* 10. CHECK (USD) */}
                      <td className="gtl-check-cell" style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                        ${row.check.toFixed(2)}
                      </td>

                      {/* 11. SAVE */}
                      <td style={{ textAlign: 'center', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                        {hasSaveTime ? (
                          <span
                            className="gtl-badge gtl-badge-amber"
                            title="Tiempo en SAVE"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                          >
                            <ShieldAlert size={13} />
                            {row.save}
                          </span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>
                            {row.save || '00:00:00'}
                          </span>
                        )}
                      </td>

                      {/* 12. TIEMPO RESTANTE */}
                      <td
                        style={{
                          textAlign: 'center',
                          whiteSpace: 'nowrap',
                          fontWeight: 700,
                          fontFamily: 'monospace',
                          color:
                            row.remainingSeconds === 0
                              ? 'var(--badge-green-text)'
                              : 'var(--text-secondary)',
                        }}
                        title={
                          row.extraMinutes > 0
                            ? `8:00:00 - ${row.time} - ${row.extraMinutes}m adicional`
                            : `8:00:00 - ${row.time}`
                        }
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                          <Clock size={13} color="var(--accent-Warm)" />
                          {row.tiempoRestante}
                        </span>
                      </td>

                      {/* 13. TIEMPO ADICIONAL */}
                      <td
                        style={{ textAlign: 'center', whiteSpace: 'nowrap' }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        {canEditTime ? (
                          <div
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              opacity: savingCode === row.codeUpper ? 0.65 : 1,
                            }}
                          >
                            <select
                              className="gtl-select"
                              value={row.extraMinutes}
                              onChange={(e) =>
                                handleAdjustmentChange(
                                  row.codeUpper,
                                  Number(e.target.value),
                                  row.extraReason
                                )
                              }
                              style={{
                                width: 'auto',
                                padding: '4px 6px',
                                fontSize: '12px',
                                fontWeight: 700,
                              }}
                              title="Minutos adicionales hoy"
                            >
                              {MINUTE_OPTIONS.map((m) => (
                                <option key={m} value={m}>
                                  {m === 0 ? '0m' : `+${m}m`}
                                </option>
                              ))}
                            </select>

                            {row.extraMinutes > 0 && (
                              <select
                                className="gtl-select"
                                value={row.extraReason}
                                onChange={(e) =>
                                  handleAdjustmentChange(
                                    row.codeUpper,
                                    row.extraMinutes,
                                    e.target.value
                                  )
                                }
                                style={{
                                  width: 'auto',
                                  padding: '4px 6px',
                                  fontSize: '12px',
                                  fontWeight: 600,
                                }}
                                title="Motivo del tiempo adicional"
                              >
                                {REASON_OPTIONS.map((reason) => (
                                  <option key={reason} value={reason}>
                                    {reason}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        ) : row.extraMinutes > 0 ? (
                          <span
                            className="gtl-badge"
                            style={{
                              background: 'var(--accent-Warm-soft)',
                              color: 'var(--accent-Warm)',
                              border: '1px solid rgba(6, 182, 212, 0.35)',
                            }}
                          >
                            +{row.extraMinutes}m • {row.extraReason}
                          </span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>-</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={3} style={{ textAlign: 'left' }}>
                    TOTALES ({sortedRows.length} Asesores Activos)
                  </td>
                  <td style={{ textAlign: 'center', color: 'var(--badge-green-text)' }}>
                    {totals.ventas}
                  </td>
                  <td style={{ textAlign: 'center', color: 'var(--accent-Warm)' }}>
                    {totals.groupAvgApprovePct.toFixed(1)}%
                  </td>
                  <td style={{ textAlign: 'center' }}>{totals.meta}</td>
                  <td style={{ textAlign: 'center' }}>-</td>
                  <td style={{ textAlign: 'center', color: 'var(--badge-red-text)' }}>
                    {totals.reject} ({totals.groupRejectPct.toFixed(0)}%)
                  </td>
                  <td style={{ textAlign: 'center', color: 'var(--badge-amber-text)' }}>
                    {totals.trash} ({totals.groupTrashPct.toFixed(0)}%)
                  </td>
                  <td className="gtl-check-cell" style={{ textAlign: 'center' }}>
                    ${totals.avgCheck.toFixed(2)}
                  </td>
                  <td style={{ textAlign: 'center' }}>-</td>
                  <td style={{ textAlign: 'center' }}>
                    {totals.compliancePct.toFixed(1)}% Meta
                  </td>
                  <td style={{ textAlign: 'center', color: 'var(--accent-Warm)' }}>
                    {totals.totalExtraMinutes > 0 ? `+${totals.totalExtraMinutes}m` : '0m'}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
