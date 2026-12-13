import { useEffect, useMemo, useState } from 'react';
import {
  UserCircle,
  AlertTriangle,
  CheckCircle2,
  DollarSign,
  BarChart3,
  ShieldAlert,
  CalendarClock,
  Search,
  Upload,
} from 'lucide-react';
import { getFlag } from './Operators';
import { supabase } from '../utils/supabaseClient';
import OrderIdButton from '../components/OrderIdButton';
import ImportBi844HoursModal from '../components/ImportBi844HoursModal';

const DAYS_ARRAY = Array.from({ length: 31 }, (_, i) => i + 1);
const EIGHT_HOURS_SECONDS = 8 * 3600;

const MONTHS = [
  { value: 1, label: 'ENERO' },
  { value: 2, label: 'FEBRERO' },
  { value: 3, label: 'MARZO' },
  { value: 4, label: 'ABRIL' },
  { value: 5, label: 'MAYO' },
  { value: 6, label: 'JUNIO' },
  { value: 7, label: 'JULIO' },
  { value: 8, label: 'AGOSTO' },
  { value: 9, label: 'SEPTIEMBRE' },
  { value: 10, label: 'OCTUBRE' },
  { value: 11, label: 'NOVIEMBRE' },
  { value: 12, label: 'DICIEMBRE' },
];

function open2wCallChange(orderId) {
  const cleanId = String(orderId || '').replace(/[^\d]/g, '').trim();
  if (!cleanId) return;
  window.open(
    `https://panel.2wcall.com/order/change/${cleanId}`,
    '_blank',
    'noopener,noreferrer'
  );
}

function parseTimeToSeconds(timeStr) {
  const parts = String(timeStr || '').trim().split(':').map((n) => parseInt(n, 10));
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

function formatIsoToDDMMYYYY(isoDate) {
  const parts = String(isoDate || '').split('-');
  if (parts.length !== 3) return isoDate || '-';
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

const WEEKDAYS_ES = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
];

function getWeekdayName(isoDate) {
  const parts = String(isoDate || '').split('-').map((n) => parseInt(n, 10));
  if (parts.length !== 3 || parts.some((n) => isNaN(n))) return '-';
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return WEEKDAYS_ES[d.getUTCDay()] || '-';
}

export default function PerfilOperador({
  userRole = 'operador',
  currentOperatorCode = '',
  selectedProfileCode = '',
  setSelectedProfileCode,
  operatorDirectoryList = [],
  enrichedRecords = [],
  resultsTableData = [],
  fallosRecords = [],
  monthlyBi4Summary = [],
}) {
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(() => new Date().getFullYear());
  const [activeSubView, setActiveSubView] = useState('resumen'); // 'resumen' | 'errores' | 'horas'
  const [hoursData, setHoursData] = useState([]);
  const [hoursLoading, setHoursLoading] = useState(false);
  const [hoursError, setHoursError] = useState('');
  const [monthlyBi4Row, setMonthlyBi4Row] = useState(null);
  const [showBi844Modal, setShowBi844Modal] = useState(false);
  const [hoursReloadKey, setHoursReloadKey] = useState(0);

  // Combobox buscable de operadores (admin / tl)
  const [opComboQuery, setOpComboQuery] = useState('');
  const [opComboOpen, setOpComboOpen] = useState(false);

  const canManageHours = userRole === 'admin' || userRole === 'tl';

  const activeOperatorCode = useMemo(() => {
    if (userRole === 'operador') {
      return currentOperatorCode || '';
    }
    if (selectedProfileCode) return selectedProfileCode;
    if (currentOperatorCode && operatorDirectoryList.some((o) => o.usuario === currentOperatorCode)) {
      return currentOperatorCode;
    }
    return operatorDirectoryList[0]?.usuario || '';
  }, [userRole, currentOperatorCode, selectedProfileCode, operatorDirectoryList]);

  useEffect(() => {
    if (userRole !== 'operador' && !selectedProfileCode && activeOperatorCode && setSelectedProfileCode) {
      setSelectedProfileCode(activeOperatorCode);
    }
  }, [userRole, selectedProfileCode, activeOperatorCode, setSelectedProfileCode]);

  const operatorInfo = useMemo(() => {
    const found = operatorDirectoryList.find(
      (o) => String(o.usuario).toUpperCase() === String(activeOperatorCode).toUpperCase()
    );
    return (
      found || {
        usuario: activeOperatorCode || 'SIN_USUARIO',
        operador: activeOperatorCode || 'Operador',
        teamLeader: 'Sin asignar',
        campaign: '',
        turno: '-',
        descanso: '-',
      }
    );
  }, [operatorDirectoryList, activeOperatorCode]);

  const filteredComboOperators = useMemo(() => {
    const q = opComboQuery.trim().toLowerCase();
    if (!q) return operatorDirectoryList;
    return operatorDirectoryList.filter(
      (o) =>
        String(o.operador || '').toLowerCase().includes(q) ||
        String(o.usuario || '').toLowerCase().includes(q)
    );
  }, [operatorDirectoryList, opComboQuery]);

  // Datos de BD3_Resultados y BD1 para el operador activo
  const bd3Row = useMemo(() => {
    return resultsTableData.find(
      (r) => String(r.usuario).toUpperCase() === String(activeOperatorCode).toUpperCase()
    );
  }, [resultsTableData, activeOperatorCode]);

  const bd1Summary = useMemo(() => {
    const opOrders = enrichedRecords.filter(
      (r) => String(r.usuario).toUpperCase() === String(activeOperatorCode).toUpperCase()
    );
    let ventas = 0;
    let rechazos = 0;
    let trash = 0;
    let sumUsd = 0;
    opOrders.forEach((r) => {
      if (r.category === 'approve') {
        ventas += 1;
        sumUsd += Number(r.priceUsd) || 0;
      } else if (r.category === 'reject') {
        rechazos += 1;
      } else if (r.category === 'trash') {
        trash += 1;
      }
    });
    return {
      leads: opOrders.length,
      ventas,
      rechazos,
      trash,
      checkUsd: ventas > 0 ? sumUsd / ventas : 0,
    };
  }, [enrichedRecords, activeOperatorCode]);

  const displayVentas = bd3Row ? Number(bd3Row.ventas) || 0 : bd1Summary.ventas;
  const displayReject = bd3Row ? Number(bd3Row.reject) || 0 : bd1Summary.rechazos;
  const displayTrash = bd3Row ? Number(bd3Row.trash) || 0 : bd1Summary.trash;
  const displayCheck = bd3Row && Number(bd3Row.check) > 0 ? Number(bd3Row.check) : bd1Summary.checkUsd;

  const bd3TotalManaged = displayVentas + displayReject + displayTrash;
  const bd3ApprovePct =
    bd3TotalManaged > 0 ? (displayVentas / bd3TotalManaged) * 100 : 0;

  // Consultar monthly_bi4_summary para el mes y operador activo
  useEffect(() => {
    const codeUpper = String(activeOperatorCode || '').trim().toUpperCase();
    const periodKey = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;

    const cachedMatch = monthlyBi4Summary.find(
      (r) =>
        r.period_key === periodKey &&
        String(r.operator_code || '').trim().toUpperCase() === codeUpper
    );
    if (cachedMatch) {
      setMonthlyBi4Row(cachedMatch);
    }

    if (!supabase || !codeUpper) {
      if (!cachedMatch) setMonthlyBi4Row(null);
      return;
    }

    let mounted = true;
    supabase
      .from('monthly_bi4_summary')
      .select('operator_code, period_key, approve_count, approve_pct, avg_check_usd')
      .eq('period_key', periodKey)
      .eq('operator_code', codeUpper)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!mounted) return;
        if (!error && data) {
          setMonthlyBi4Row(data);
        } else if (!cachedMatch) {
          setMonthlyBi4Row(null);
        }
      });

    return () => {
      mounted = false;
    };
  }, [activeOperatorCode, selectedMonth, selectedYear, monthlyBi4Summary]);

  const hasMonthlyBi4 = Boolean(monthlyBi4Row);
  const kpiVentasMes = hasMonthlyBi4
    ? Number(monthlyBi4Row.approve_count) || 0
    : displayVentas;
  const kpiCheckMes = hasMonthlyBi4
    ? Number(monthlyBi4Row.avg_check_usd) || 0
    : displayCheck;
  const kpiApprovePctMes = hasMonthlyBi4
    ? Number(monthlyBi4Row.approve_pct) || 0
    : bd3ApprovePct;

  // Errores del operador en el mes seleccionado
  const operatorMonthFallos = useMemo(() => {
    const codeUpper = String(activeOperatorCode).toUpperCase();
    return fallosRecords.filter((f) => {
      if (String(f.usuario).toUpperCase() !== codeUpper) return false;
      if (f.month && Number(f.month) !== Number(selectedMonth)) return false;
      if (f.year && Number(f.year) !== Number(selectedYear)) return false;
      return true;
    });
  }, [fallosRecords, activeOperatorCode, selectedMonth, selectedYear]);

  const errorBreakdown = useMemo(() => {
    let gestion = 0;
    let tipificacion = 0;
    let verificacion = 0;
    operatorMonthFallos.forEach((f) => {
      if (!f.isError) return;
      if (f.categoria === 'gestion') gestion += 1;
      else if (f.categoria === 'tipificacion') tipificacion += 1;
      else if (f.categoria === 'verificacion') verificacion += 1;
    });
    const total = gestion + tipificacion + verificacion;
    return { gestion, tipificacion, verificacion, total };
  }, [operatorMonthFallos]);

  // Consultar horas conectadas privadas desde Supabase (public.operator_hours)
  useEffect(() => {
    if (!supabase || !activeOperatorCode) {
      setHoursData([]);
      return;
    }

    let mounted = true;
    const mm = String(selectedMonth).padStart(2, '0');
    const lastDay = new Date(selectedYear, selectedMonth, 0).getDate();
    const startDate = `${selectedYear}-${mm}-01`;
    const endDate = `${selectedYear}-${mm}-${String(lastDay).padStart(2, '0')}`;

    setHoursLoading(true);
    setHoursError('');

    supabase
      .from('operator_hours')
      .select('work_date, total_time')
      .eq('operator_code', String(activeOperatorCode).toUpperCase())
      .gte('work_date', startDate)
      .lte('work_date', endDate)
      .order('work_date', { ascending: true })
      .then(({ data, error }) => {
        if (!mounted) return;
        if (error) {
          console.error('Error cargando operator_hours:', error);
          setHoursError(error.message || 'No se pudieron cargar las horas conectadas.');
          setHoursData([]);
        } else {
          setHoursData(data || []);
        }
        setHoursLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [activeOperatorCode, selectedMonth, selectedYear, hoursReloadKey]);

  const hoursSummary = useMemo(() => {
    let totalSecs = 0;
    let workedDays = 0;
    let deficientDays = 0;
    const dayMap = {};

    hoursData.forEach((h) => {
      const secs = parseTimeToSeconds(h.total_time);
      const dayParts = String(h.work_date || '').split('-');
      const dayNum = dayParts.length === 3 ? parseInt(dayParts[2], 10) : 0;
      if (secs > 0) {
        totalSecs += secs;
        workedDays += 1;
        if (secs < EIGHT_HOURS_SECONDS) {
          deficientDays += 1;
        }
      }
      if (dayNum >= 1 && dayNum <= 31) {
        dayMap[dayNum] = {
          totalTime: h.total_time || '00:00:00',
          secs,
          isCompliant: secs >= EIGHT_HOURS_SECONDS,
          missingHMS:
            secs > 0 && secs < EIGHT_HOURS_SECONDS
              ? formatSecondsToHMS(EIGHT_HOURS_SECONDS - secs)
              : '',
        };
      }
    });

    const avgSecs = workedDays > 0 ? totalSecs / workedDays : 0;

    return {
      dayMap,
      workedDays,
      deficientDays,
      totalHMS: formatSecondsToHMS(totalSecs),
      avgHMS: formatSecondsToHMS(avgSecs),
    };
  }, [hoursData]);

  const monthLabel =
    MONTHS.find((m) => m.value === Number(selectedMonth))?.label || 'MES';
  const maxErrBar = Math.max(
    errorBreakdown.gestion,
    errorBreakdown.tipificacion,
    errorBreakdown.verificacion,
    1
  );

  return (
    <>
      {/* SELECTOR DE OPERADOR (ADMIN / TL) + MES/AÑO */}
      <div className="gtl-card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '14px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
            <div
              style={{
                width: '48px',
                height: '48px',
                borderRadius: '12px',
                background: 'rgba(6, 182, 212, 0.16)',
                border: '1px solid rgba(6, 182, 212, 0.35)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--accent-Warm)',
              }}
            >
              <UserCircle size={28} />
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span className="gtl-pill" style={{ fontSize: '11px', padding: '3px 10px' }}>
                  {operatorInfo.usuario}
                </span>
                {operatorInfo.campaign && (
                  <span className="gtl-pill" style={{ fontSize: '11px', padding: '3px 10px' }}>
                    {getFlag(operatorInfo.campaign)} {operatorInfo.campaign}
                  </span>
                )}
              </div>
              <h2 style={{ margin: '6px 0 4px', fontSize: '22px', fontWeight: 800 }}>
                {operatorInfo.operador}
              </h2>
              <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                Team Leader: <strong>{operatorInfo.teamLeader}</strong> • Turno:{' '}
                <strong>{operatorInfo.turno || '-'}</strong> • Descanso:{' '}
                <strong>{operatorInfo.descanso || '-'}</strong>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            {userRole !== 'operador' && (
              <div style={{ position: 'relative', minWidth: '270px' }}>
                <div className="gtl-input-icon-wrap">
                  <Search size={14} className="gtl-input-icon" />
                  <input
                    type="text"
                    className="gtl-input gtl-input-with-icon"
                    placeholder="Buscar operador por nombre o código..."
                    value={opComboOpen ? opComboQuery : `${operatorInfo.operador} (${operatorInfo.usuario})`}
                    onFocus={() => {
                      setOpComboOpen(true);
                      setOpComboQuery('');
                    }}
                    onBlur={() => {
                      setTimeout(() => setOpComboOpen(false), 180);
                    }}
                    onChange={(e) => {
                      setOpComboQuery(e.target.value);
                      setOpComboOpen(true);
                    }}
                  />
                </div>

                {opComboOpen && (
                  <div
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 6px)',
                      left: 0,
                      right: 0,
                      maxHeight: '280px',
                      overflowY: 'auto',
                      zIndex: 60,
                      background: 'var(--bg-card)',
                      border: '1px solid var(--border-strong)',
                      borderRadius: '10px',
                      padding: '6px',
                      boxShadow: '0 14px 32px rgba(0, 0, 0, 0.45)',
                    }}
                  >
                    {filteredComboOperators.length === 0 ? (
                      <div style={{ padding: '10px', fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center' }}>
                        Sin coincidencias
                      </div>
                    ) : (
                      filteredComboOperators.slice(0, 50).map((op) => {
                        const isActive = op.usuario === activeOperatorCode;
                        return (
                          <button
                            key={op.usuario}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              if (setSelectedProfileCode) setSelectedProfileCode(op.usuario);
                              setOpComboOpen(false);
                              setOpComboQuery('');
                            }}
                            style={{
                              width: '100%',
                              textAlign: 'left',
                              padding: '8px 10px',
                              borderRadius: '7px',
                              border: 'none',
                              background: isActive ? 'var(--accent-Warm-soft)' : 'transparent',
                              color: isActive ? 'var(--accent-Warm)' : 'var(--text-primary)',
                              fontWeight: isActive ? 800 : 600,
                              fontSize: '13px',
                              cursor: 'pointer',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '8px',
                            }}
                          >
                            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {op.operador}
                            </span>
                            <span style={{ fontFamily: 'monospace', fontSize: '11px', color: 'var(--text-muted)', flexShrink: 0 }}>
                              {op.usuario}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            )}

            <select
              className="gtl-select"
              style={{ width: 'auto', fontWeight: 700 }}
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
            >
              {MONTHS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>

            <select
              className="gtl-select"
              style={{ width: 'auto', fontWeight: 700 }}
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
            >
              {[2026, 2025, 2027].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* TARJETAS KPI DEL OPERADOR */}
      <div className="gtl-kpi-grid">
        <div className="gtl-kpi-card">
          <div className="gtl-kpi-label">Errores en {monthLabel}</div>
          <div
            className="gtl-kpi-value"
            style={{
              color:
                errorBreakdown.total > 5
                  ? 'var(--badge-red-text)'
                  : errorBreakdown.total > 0
                  ? 'var(--badge-amber-text)'
                  : 'var(--badge-green-text)',
            }}
          >
            {errorBreakdown.total}
          </div>
          <div className="gtl-kpi-sub">
            Gestión: {errorBreakdown.gestion} • Tipif: {errorBreakdown.tipificacion} • Verif:{' '}
            {errorBreakdown.verificacion}
          </div>
        </div>

        <div className="gtl-kpi-card">
          <div className="gtl-kpi-label">Estado de Informe</div>
          <div style={{ margin: '8px 0' }}>
            {errorBreakdown.total === 0 ? (
              <span
                className="gtl-badge gtl-badge-green"
                style={{ fontSize: '13px', padding: '6px 12px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <CheckCircle2 size={15} /> Limpio
              </span>
            ) : errorBreakdown.total <= 5 ? (
              <span
                className="gtl-badge gtl-badge-amber"
                style={{ fontSize: '13px', padding: '6px 12px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <AlertTriangle size={15} /> En observación
              </span>
            ) : (
              <span
                className="gtl-badge gtl-badge-red"
                style={{ fontSize: '13px', padding: '6px 12px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <ShieldAlert size={15} /> Alerta (&gt; 5 errores)
              </span>
            )}
          </div>
          <div className="gtl-kpi-sub">Umbral mensual de calidad</div>
        </div>

        <div className="gtl-kpi-card">
          <div className="gtl-kpi-label">Total Ventas del Mes</div>
          <div className="gtl-kpi-value" style={{ color: 'var(--badge-green-text)' }}>
            {kpiVentasMes}
          </div>
          <div className="gtl-kpi-sub">
            {hasMonthlyBi4 ? `${monthLabel} ${selectedYear}` : '(Corte diario)'}
          </div>
        </div>

        <div className="gtl-kpi-card">
          <div className="gtl-kpi-label">Check Promedio del Mes (USD)</div>
          <div className="gtl-kpi-value" style={{ color: 'var(--accent-Warm)' }}>
            ${kpiCheckMes.toFixed(2)}
          </div>
          <div className="gtl-kpi-sub">
            {hasMonthlyBi4 ? 'BI-4 Mensual' : '(Corte diario)'}
          </div>
        </div>

        <div className="gtl-kpi-card">
          <div className="gtl-kpi-label">% Aprobado del Mes</div>
          <div
            className="gtl-kpi-value"
            style={{
              color:
                kpiApprovePctMes >= 30
                  ? 'var(--badge-green-text)'
                  : kpiApprovePctMes >= 20
                  ? 'var(--badge-amber-text)'
                  : 'var(--badge-red-text)',
            }}
          >
            {kpiApprovePctMes.toFixed(1)}%
          </div>
          <div className="gtl-kpi-sub">
            {hasMonthlyBi4 ? 'Estándar BI-4' : '(Corte diario)'}
          </div>
        </div>
      </div>

      {/* PESTAÑAS INTERNAS DEL PERFIL */}
      <div className="gtl-card">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '8px',
            paddingBottom: '14px',
            marginBottom: '16px',
            borderBottom: '1px solid var(--border-color)',
          }}
        >
          {[
            { id: 'resumen', label: 'Resumen Mensual', icon: BarChart3 },
            { id: 'errores', label: `Mis Errores (${operatorMonthFallos.length})`, icon: ShieldAlert },
            { id: 'horas', label: 'Horas Conectadas', icon: CalendarClock },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                className={`gtl-btn-secondary ${activeSubView === tab.id ? 'active' : ''}`}
                onClick={() => setActiveSubView(tab.id)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  borderRadius: '999px',
                  padding: '7px 14px',
                }}
              >
                <Icon size={14} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* SUBVISTA 1: RESUMEN MENSUAL */}
        {activeSubView === 'resumen' && (
          <div className="gtl-charts-grid" style={{ marginTop: 0 }}>
            <div className="gtl-card" style={{ marginBottom: 0 }}>
              <strong style={{ display: 'block', fontSize: '14px', textTransform: 'uppercase', marginBottom: '14px' }}>
                Desglose de Errores ({monthLabel} {selectedYear})
              </strong>

              <div className="gtl-bar-row">
                <div className="gtl-bar-label">Gestión / Auditoría</div>
                <div className="gtl-bar-track">
                  <div
                    className="gtl-bar-fill-reject"
                    style={{ width: `${(errorBreakdown.gestion / maxErrBar) * 100}%` }}
                  />
                </div>
                <div style={{ textAlign: 'right', fontWeight: 700 }}>{errorBreakdown.gestion}</div>
              </div>

              <div className="gtl-bar-row">
                <div className="gtl-bar-label">Tipificación</div>
                <div className="gtl-bar-track">
                  <div
                    className="gtl-bar-fill-trash"
                    style={{ width: `${(errorBreakdown.tipificacion / maxErrBar) * 100}%` }}
                  />
                </div>
                <div style={{ textAlign: 'right', fontWeight: 700 }}>{errorBreakdown.tipificacion}</div>
              </div>

              <div className="gtl-bar-row">
                <div className="gtl-bar-label">Verificación</div>
                <div className="gtl-bar-track">
                  <div
                    className="gtl-bar-fill-check"
                    style={{ width: `${(errorBreakdown.verificacion / maxErrBar) * 100}%` }}
                  />
                </div>
                <div style={{ textAlign: 'right', fontWeight: 700 }}>{errorBreakdown.verificacion}</div>
              </div>
            </div>

            <div className="gtl-card" style={{ marginBottom: 0 }}>
              <strong style={{ display: 'block', fontSize: '14px', textTransform: 'uppercase', marginBottom: '14px' }}>
                Rendimiento Comercial y Ticket
              </strong>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div style={{ padding: '12px', borderRadius: '8px', background: 'var(--bg-elevated)' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 700 }}>
                    APPROVE (VENTAS)
                  </div>
                  <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--badge-green-text)' }}>
                    {displayVentas}
                  </div>
                </div>
                <div style={{ padding: '12px', borderRadius: '8px', background: 'var(--bg-elevated)' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 700 }}>
                    CHECK PROMEDIO
                  </div>
                  <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--accent-Warm)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <DollarSign size={18} />
                    {displayCheck.toFixed(2)}
                  </div>
                </div>
                <div style={{ padding: '12px', borderRadius: '8px', background: 'var(--bg-elevated)' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 700 }}>
                    REJECT (RECHAZOS)
                  </div>
                  <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--badge-red-text)' }}>
                    {displayReject}
                  </div>
                </div>
                <div style={{ padding: '12px', borderRadius: '8px', background: 'var(--bg-elevated)' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 700 }}>
                    TRASH / BASURA
                  </div>
                  <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--badge-amber-text)' }}>
                    {displayTrash}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SUBVISTA 2: MIS ERRORES */}
        {activeSubView === 'errores' && (
          <div className="gtl-table-scroll-20">
            <table className="gtl-table">
              <thead>
                <tr>
                  <th style={{ textAlign: 'center' }}>Fecha</th>
                  <th style={{ textAlign: 'center' }}>Orden</th>
                  <th style={{ textAlign: 'center' }}>Tipo</th>
                  <th style={{ textAlign: 'left' }}>Detalle del Fallo</th>
                  <th style={{ textAlign: 'left' }}>Explicación / Observación</th>
                </tr>
              </thead>
              <tbody>
                {operatorMonthFallos.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', padding: '24px', color: 'var(--text-secondary)' }}>
                      Sin errores registrados en {monthLabel} {selectedYear}.
                    </td>
                  </tr>
                ) : (
                  operatorMonthFallos.map((f) => (
                    <tr key={f.id}>
                      <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>{f.fecha}</td>
                      <td style={{ textAlign: 'center' }}>
                        <OrderIdButton orderId={f.orderId} userRole={userRole} />
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span
                          className={`gtl-badge ${
                            f.isError ? 'gtl-badge-red' : 'gtl-badge-green'
                          }`}
                        >
                          {f.categoriaLabel}
                        </span>
                      </td>
                      <td style={{ textAlign: 'left', fontWeight: 600 }}>{f.detalleFallo || '-'}</td>
                      <td style={{ textAlign: 'left', color: 'var(--text-secondary)' }}>
                        {f.explicacion || '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* SUBVISTA 3: HORAS CONECTADAS (PLANILLA 1..31 + REGLA ESTRICTA 8H) */}
        {activeSubView === 'horas' && (
          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '10px',
                marginBottom: '14px',
              }}
            >
              <strong style={{ fontSize: '14px', textTransform: 'uppercase' }}>
                Planilla de Horas Conectadas — {monthLabel} {selectedYear}
              </strong>

              {canManageHours && (
                <button
                  type="button"
                  className="gtl-btn-primary"
                  onClick={() => setShowBi844Modal(true)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <Upload size={15} />
                  <span>Cargar Horas (BI-844)</span>
                </button>
              )}
            </div>

            <div className="gtl-kpi-grid" style={{ marginBottom: '16px' }}>
              <div className="gtl-kpi-card">
                <div className="gtl-kpi-label">Días Trabajados ({monthLabel})</div>
                <div className="gtl-kpi-value" style={{ color: 'var(--accent-Warm)' }}>
                  {hoursSummary.workedDays}
                </div>
                <div className="gtl-kpi-sub">Jornadas registradas en el mes</div>
              </div>
              <div className="gtl-kpi-card">
                <div className="gtl-kpi-label">Total Horas del Mes</div>
                <div className="gtl-kpi-value" style={{ fontFamily: 'monospace', color: 'var(--badge-green-text)' }}>
                  {hoursSummary.totalHMS}
                </div>
                <div className="gtl-kpi-sub">Tiempo total conectado</div>
              </div>
              <div className="gtl-kpi-card">
                <div className="gtl-kpi-label">Promedio Diario</div>
                <div className="gtl-kpi-value" style={{ fontFamily: 'monospace' }}>
                  {hoursSummary.avgHMS}
                </div>
                <div className="gtl-kpi-sub">Jornada mínima estricta: 08:00:00</div>
              </div>
              <div className="gtl-kpi-card">
                <div className="gtl-kpi-label">Días Deficientes (&lt; 8h)</div>
                <div
                  className="gtl-kpi-value"
                  style={{
                    color:
                      hoursSummary.deficientDays > 0
                        ? 'var(--badge-red-text)'
                        : 'var(--badge-green-text)',
                  }}
                >
                  {hoursSummary.deficientDays}
                </div>
                <div className="gtl-kpi-sub">
                  {hoursSummary.deficientDays === 0 ? 'Sin déficits este mes' : 'Días por debajo de 08:00:00'}
                </div>
              </div>
            </div>

            {hoursError && (
              <div
                style={{
                  marginBottom: '12px',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  background: 'var(--badge-red-bg)',
                  color: 'var(--badge-red-text)',
                  fontSize: '12px',
                  fontWeight: 600,
                }}
              >
                {hoursError}
              </div>
            )}

            <div className="gtl-table-scroll-20">
              <table className="gtl-table gtl-ventas-mes-table">
                <thead>
                  <tr>
                    <th
                      className="gtl-sticky-col"
                      style={{ left: 0, minWidth: '220px', width: '220px', textAlign: 'left', zIndex: 8 }}
                    >
                      Operador
                    </th>
                    <th
                      className="gtl-sticky-col"
                      style={{ left: '220px', minWidth: '115px', width: '115px', textAlign: 'center', zIndex: 8 }}
                    >
                      Total Mes
                    </th>
                    <th
                      className="gtl-sticky-col gtl-sticky-edge"
                      style={{ left: '335px', minWidth: '130px', width: '130px', textAlign: 'center', zIndex: 8 }}
                    >
                      Días Deficientes
                    </th>
                    {DAYS_ARRAY.map((d) => (
                      <th key={d} style={{ textAlign: 'center', minWidth: '82px', padding: '10px 6px' }}>
                        {d}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {hoursLoading ? (
                    <tr>
                      <td colSpan={34} style={{ textAlign: 'center', padding: '24px', color: 'var(--text-secondary)' }}>
                        Cargando planilla de horas desde Supabase...
                      </td>
                    </tr>
                  ) : (
                    <tr>
                      <td
                        className="gtl-sticky-col"
                        style={{ left: 0, minWidth: '220px', width: '220px', textAlign: 'left', fontWeight: 700, whiteSpace: 'nowrap' }}
                      >
                        <div>{operatorInfo.operador}</div>
                        <div style={{ fontSize: '11px', fontFamily: 'monospace', color: 'var(--text-muted)' }}>
                          {operatorInfo.usuario}
                        </div>
                      </td>
                      <td
                        className="gtl-sticky-col"
                        style={{
                          left: '220px',
                          minWidth: '115px',
                          width: '115px',
                          textAlign: 'center',
                          fontFamily: 'monospace',
                          fontWeight: 800,
                          color: 'var(--accent-Warm)',
                        }}
                      >
                        {hoursSummary.totalHMS}
                      </td>
                      <td
                        className="gtl-sticky-col gtl-sticky-edge"
                        style={{ left: '335px', minWidth: '130px', width: '130px', textAlign: 'center' }}
                      >
                        <span
                          className={`gtl-badge ${
                            hoursSummary.deficientDays > 0 ? 'gtl-badge-red' : 'gtl-badge-green'
                          }`}
                        >
                          {hoursSummary.deficientDays}
                        </span>
                      </td>
                      {DAYS_ARRAY.map((d) => {
                        const cell = hoursSummary.dayMap[d];
                        if (!cell || cell.secs === 0) {
                          return (
                            <td key={d} style={{ textAlign: 'center', padding: '10px 6px' }} />
                          );
                        }
                        return (
                          <td
                            key={d}
                            title={
                              cell.isCompliant
                                ? `Día ${d}: Jornada completa (${cell.totalTime})`
                                : `Tiempo deficiente: faltaron ${cell.missingHMS} para 08:00:00`
                            }
                            style={{
                              textAlign: 'center',
                              padding: '10px 6px',
                              fontFamily: 'monospace',
                              fontSize: '12px',
                              fontWeight: 700,
                              whiteSpace: 'nowrap',
                              background: cell.isCompliant
                                ? 'var(--badge-green-bg)'
                                : 'var(--badge-red-bg)',
                              color: cell.isCompliant
                                ? 'var(--badge-green-text)'
                                : 'var(--badge-red-text)',
                            }}
                          >
                            {cell.totalTime}
                          </td>
                        );
                      })}
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {showBi844Modal && canManageHours && (
        <ImportBi844HoursModal
          onClose={() => setShowBi844Modal(false)}
          onImported={() => setHoursReloadKey((k) => k + 1)}
        />
      )}
    </>
  );
}
