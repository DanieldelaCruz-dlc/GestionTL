import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  DollarSign,
  BarChart3,
  ShieldAlert,
  CalendarClock,
  Search,
  Upload,
  Camera,
  X,
  RotateCcw,
} from 'lucide-react';
import { getFlag } from './Operators';
import { supabase } from '../utils/supabaseClient';
import OrderIdButton from '../components/OrderIdButton';
import ResponsiveErrorCards from '../components/ResponsiveErrorCards';
import { parseErrorDate } from '../utils/dateUtils';

const DAYS_ARRAY = Array.from({ length: 31 }, (_, i) => i + 1);
const EIGHT_HOURS_SECONDS = 8 * 3600;

const AVATAR_COLORS = [
  { name: 'Cyan', hex: '#06B6D4' },
  { name: 'Azul', hex: '#3B82F6' },
  { name: 'Índigo', hex: '#6366F1' },
  { name: 'Esmeralda', hex: '#10B981' },
  { name: 'Ámbar', hex: '#F59E0B' },
  { name: 'Rosa', hex: '#EC4899' },
  { name: 'Violeta', hex: '#8B5CF6' },
  { name: 'Slate', hex: '#64748B' },
];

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

function formatSecondsToHHMM(totalSec) {
  const clamped = Math.max(0, Math.floor(totalSec || 0));
  const totalMinutes = Math.floor(clamped / 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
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
  userAvatar = { type: 'color', color: '#06B6D4', imageData: '' },
  saveUserPreferences,
}) {
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(() => new Date().getFullYear());
  const [activeSubView, setActiveSubView] = useState('resumen'); // 'resumen' | 'errores' | 'horas'
  const [hoursData, setHoursData] = useState([]);
  const [hoursLoading, setHoursLoading] = useState(false);
  const [hoursError, setHoursError] = useState('');
  const [monthlyBi4Row, setMonthlyBi4Row] = useState(null);
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [avatarHover, setAvatarHover] = useState(false);
  const [commercialScope, setCommercialScope] = useState('dia'); // 'dia' | 'mes'
  const avatarInputRef = useRef(null);

  // Combobox buscable de operadores (admin / tl)
  const [opComboQuery, setOpComboQuery] = useState('');
  const [opComboOpen, setOpComboOpen] = useState(false);
  const opComboRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (opComboRef.current && !opComboRef.current.contains(e.target)) {
        setOpComboOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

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

  const isOwnProfile =
    userRole === 'operador' ||
    (Boolean(currentOperatorCode) &&
      String(activeOperatorCode).toUpperCase() ===
        String(currentOperatorCode).toUpperCase());

  const operatorInitials = useMemo(() => {
    const fullName = String(
      operatorInfo.operador || operatorInfo.usuario || 'OP'
    ).trim();
    const parts = fullName.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return fullName.slice(0, 2).toUpperCase();
  }, [operatorInfo]);

  const handleAvatarFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file || !saveUserPreferences) return;
    const objectUrl = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      try {
        const targetSize = 256;
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;

        const canvas = document.createElement('canvas');
        canvas.width = targetSize;
        canvas.height = targetSize;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(
          img,
          sx,
          sy,
          minSide,
          minSide,
          0,
          0,
          targetSize,
          targetSize
        );

        const imageData = canvas.toDataURL('image/jpeg', 0.8);
        saveUserPreferences({
          avatar: {
            type: 'image',
            color: userAvatar?.color || '#06B6D4',
            imageData,
          },
        });
      } catch (err) {
        console.error('Error al procesar foto de avatar:', err);
      } finally {
        URL.revokeObjectURL(objectUrl);
        e.target.value = '';
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      e.target.value = '';
    };
    img.src = objectUrl;
  };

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
      .select('operator_code, period_key, approve_count, approve_pct, avg_check_usd, reject_count, trash_count')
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

  // Errores del operador en el mes seleccionado (estricto por mes/año y ordenado del más reciente al más antiguo)
  const operatorMonthFallos = useMemo(() => {
    const codeUpper = String(activeOperatorCode).toUpperCase();
    const targetMonth0Based = Number(selectedMonth) - 1;
    const targetYear = Number(selectedYear);
    return fallosRecords
      .filter((f) => {
        if (String(f.usuario).toUpperCase() !== codeUpper) return false;
        const parsed =
          f.parsedDate || parseErrorDate(f.rawFecha || f.fecha || f.formattedDate);
        if (!parsed) return false;
        if (parsed.month !== targetMonth0Based) return false;
        if (parsed.year !== targetYear) return false;
        return true;
      })
      .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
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
  }, [activeOperatorCode, selectedMonth, selectedYear]);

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
          hhmm: formatSecondsToHHMM(secs),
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
      totalHHMM: formatSecondsToHHMM(totalSecs),
      avgHHMM: formatSecondsToHHMM(avgSecs),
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
      <div
        className="gtl-card"
        style={{ position: 'relative', zIndex: 40, overflow: 'visible' }}
      >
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
              onClick={() => {
                if (isOwnProfile && saveUserPreferences) setShowAvatarModal(true);
              }}
              onMouseEnter={() => setAvatarHover(true)}
              onMouseLeave={() => setAvatarHover(false)}
              title={isOwnProfile ? 'Personalizar avatar' : undefined}
              role={isOwnProfile ? 'button' : undefined}
              tabIndex={isOwnProfile ? 0 : undefined}
              onKeyDown={(e) => {
                if (isOwnProfile && saveUserPreferences && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  setShowAvatarModal(true);
                }
              }}
              style={{
                position: 'relative',
                width: '56px',
                height: '56px',
                borderRadius: '50%',
                background:
                  isOwnProfile && userAvatar?.type === 'image' && userAvatar?.imageData
                    ? 'transparent'
                    : isOwnProfile
                    ? userAvatar?.color || '#06B6D4'
                    : 'rgba(6, 182, 212, 0.2)',
                border:
                  isOwnProfile
                    ? '2px solid rgba(255, 255, 255, 0.35)'
                    : '1px solid rgba(6, 182, 212, 0.4)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: isOwnProfile ? '#FFFFFF' : 'var(--accent-Warm)',
                fontWeight: 800,
                fontSize: '18px',
                letterSpacing: '0.03em',
                overflow: 'hidden',
                flexShrink: 0,
                cursor: isOwnProfile ? 'pointer' : 'default',
                boxShadow: '0 4px 14px rgba(0, 0, 0, 0.18)',
              }}
            >
              {isOwnProfile && userAvatar?.type === 'image' && userAvatar?.imageData ? (
                <img
                  src={userAvatar.imageData}
                  alt={operatorInfo.operador}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                <span>{operatorInitials}</span>
              )}

              {isOwnProfile && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    background: 'rgba(15, 23, 42, 0.55)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#FFFFFF',
                    opacity: avatarHover ? 1 : 0,
                    transition: 'opacity 0.15s ease',
                  }}
                >
                  <Camera size={18} />
                </div>
              )}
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
              <div ref={opComboRef} style={{ position: 'relative', minWidth: '270px' }}>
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
                    onChange={(e) => {
                      setOpComboQuery(e.target.value);
                      setOpComboOpen(true);
                    }}
                  />
                </div>

                {opComboOpen && (
                  <div
                    className="gtl-solid-dropdown"
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 6px)',
                      left: 0,
                      right: 0,
                      maxHeight: '280px',
                      overflowY: 'auto',
                      zIndex: 9999,
                      borderRadius: '10px',
                      padding: '6px',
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
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            paddingBottom: '14px',
            marginBottom: '16px',
            borderBottom: '1px solid var(--border-color)',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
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

          {activeSubView === 'resumen' && (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '3px',
                borderRadius: '999px',
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-color)',
              }}
            >
              <button
                type="button"
                className={`gtl-btn-secondary ${commercialScope === 'dia' ? 'active' : ''}`}
                onClick={() => setCommercialScope('dia')}
                style={{
                  borderRadius: '999px',
                  padding: '5px 12px',
                  fontSize: '12px',
                  border: 'none',
                }}
              >
                Hoy (Día)
              </button>
              <button
                type="button"
                className={`gtl-btn-secondary ${commercialScope === 'mes' ? 'active' : ''}`}
                onClick={() => setCommercialScope('mes')}
                style={{
                  borderRadius: '999px',
                  padding: '5px 12px',
                  fontSize: '12px',
                  border: 'none',
                }}
              >
                Mes ({monthLabel})
              </button>
            </div>
          )}

          {activeSubView === 'errores' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)' }}>
                Mes:
              </span>
              <select
                className="gtl-select"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                style={{ padding: '6px 12px', fontSize: '13px' }}
              >
                {MONTHS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          )}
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
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: '6px', marginBottom: '14px' }}>
                <strong style={{ fontSize: '14px', textTransform: 'uppercase' }}>
                  Rendimiento Comercial y Ticket
                </strong>
                <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                  {commercialScope === 'dia'
                    ? 'Corte del día'
                    : hasMonthlyBi4
                    ? `Acumulado BI-4 • ${monthLabel} ${selectedYear}`
                    : `Sin carga BI-4 • ${monthLabel} ${selectedYear}`}
                </span>
              </div>
              {(() => {
                const isMes = commercialScope === 'mes';
                const cardVentas = isMes
                  ? Number(monthlyBi4Row?.approve_count) || 0
                  : displayVentas;
                const cardCheck = isMes
                  ? Number(monthlyBi4Row?.avg_check_usd) || 0
                  : displayCheck;
                const cardReject = isMes
                  ? Number(monthlyBi4Row?.reject_count) || 0
                  : displayReject;
                const cardTrash = isMes
                  ? Number(monthlyBi4Row?.trash_count) || 0
                  : displayTrash;

                return (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                    <div style={{ padding: '12px', borderRadius: '8px', background: 'var(--bg-elevated)' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 700 }}>
                        APPROVE (VENTAS)
                      </div>
                      <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--badge-green-text)' }}>
                        {cardVentas}
                      </div>
                    </div>
                    <div style={{ padding: '12px', borderRadius: '8px', background: 'var(--bg-elevated)' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 700 }}>
                        CHECK PROMEDIO
                      </div>
                      <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--accent-Warm)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <DollarSign size={18} />
                        {cardCheck.toFixed(2)}
                      </div>
                    </div>
                    <div style={{ padding: '12px', borderRadius: '8px', background: 'var(--bg-elevated)' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 700 }}>
                        REJECT (RECHAZOS)
                      </div>
                      <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--badge-red-text)' }}>
                        {cardReject}
                      </div>
                    </div>
                    <div style={{ padding: '12px', borderRadius: '8px', background: 'var(--bg-elevated)' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 700 }}>
                        TRASH / BASURA
                      </div>
                      <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--badge-amber-text)' }}>
                        {cardTrash}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        )}

        {/* SUBVISTA 2: MIS ERRORES */}
        {activeSubView === 'errores' && (
          <>
            <div className="gtl-desktop-error-table">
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
                          <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>{f.formattedDate || f.fecha}</td>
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
            </div>

            <ResponsiveErrorCards
              items={operatorMonthFallos}
              userRole={userRole}
              emptyMessage={`Sin errores registrados en ${monthLabel} ${selectedYear}.`}
            />
          </>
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
                  {hoursSummary.totalHHMM}
                </div>
                <div className="gtl-kpi-sub">Tiempo total conectado (hh:mm)</div>
              </div>
              <div className="gtl-kpi-card">
                <div className="gtl-kpi-label">Promedio Diario</div>
                <div className="gtl-kpi-value" style={{ fontFamily: 'monospace' }}>
                  {hoursSummary.avgHHMM}
                </div>
                <div className="gtl-kpi-sub">Jornada mínima estricta: 08:00</div>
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
                  {hoursSummary.deficientDays === 0 ? 'Sin déficits este mes' : 'Días por debajo de 08:00'}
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
                        {hoursSummary.totalHHMM}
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
                            {cell.hhmm}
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

      {showAvatarModal && isOwnProfile && saveUserPreferences && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(2, 6, 23, 0.7)',
            backdropFilter: 'blur(6px)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
          onClick={() => setShowAvatarModal(false)}
        >
          <div
            className="gtl-card"
            style={{
              width: '100%',
              maxWidth: '420px',
              marginBottom: 0,
              padding: '22px',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '18px',
              }}
            >
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800 }}>
                Personalizar Avatar
              </h3>
              <button
                type="button"
                className="gtl-btn-secondary"
                onClick={() => setShowAvatarModal(false)}
                style={{ padding: '6px 8px' }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '14px', marginBottom: '20px' }}>
              <div
                style={{
                  width: '84px',
                  height: '84px',
                  borderRadius: '50%',
                  background:
                    userAvatar?.type === 'image' && userAvatar?.imageData
                      ? 'transparent'
                      : userAvatar?.color || '#06B6D4',
                  border: '3px solid rgba(255, 255, 255, 0.35)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#FFFFFF',
                  fontWeight: 800,
                  fontSize: '26px',
                  overflow: 'hidden',
                  boxShadow: '0 8px 24px rgba(0, 0, 0, 0.25)',
                }}
              >
                {userAvatar?.type === 'image' && userAvatar?.imageData ? (
                  <img
                    src={userAvatar.imageData}
                    alt="Vista previa avatar"
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  <span>{operatorInitials}</span>
                )}
              </div>
              <div style={{ fontSize: '13px', color: 'var(--text-secondary)', fontWeight: 600 }}>
                {operatorInfo.operador}
              </div>
            </div>

            <div style={{ marginBottom: '18px' }}>
              <div
                style={{
                  fontSize: '12px',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  color: 'var(--text-secondary)',
                  marginBottom: '10px',
                }}
              >
                Color predeterminado (iniciales)
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                {AVATAR_COLORS.map((c) => {
                  const isSelected =
                    userAvatar?.type === 'color' && userAvatar?.color === c.hex;
                  return (
                    <button
                      key={c.hex}
                      type="button"
                      title={c.name}
                      onClick={() =>
                        saveUserPreferences({
                          avatar: {
                            type: 'color',
                            color: c.hex,
                            imageData: userAvatar?.imageData || '',
                          },
                        })
                      }
                      style={{
                        width: '34px',
                        height: '34px',
                        borderRadius: '50%',
                        background: c.hex,
                        border: isSelected
                          ? '3px solid #FFFFFF'
                          : '2px solid rgba(255, 255, 255, 0.2)',
                        boxShadow: isSelected
                          ? `0 0 0 2px ${c.hex}`
                          : 'none',
                        cursor: 'pointer',
                        transition: 'transform 0.12s ease',
                      }}
                    />
                  );
                })}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                hidden
                onChange={handleAvatarFileUpload}
              />
              <button
                type="button"
                className="gtl-btn-primary"
                onClick={() => avatarInputRef.current?.click()}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                }}
              >
                <Upload size={16} />
                <span>Subir foto desde mi PC</span>
              </button>

              {(userAvatar?.type === 'image' || userAvatar?.imageData) && (
                <button
                  type="button"
                  className="gtl-btn-secondary"
                  onClick={() =>
                    saveUserPreferences({
                      avatar: {
                        type: 'color',
                        color: userAvatar?.color || '#06B6D4',
                        imageData: '',
                      },
                    })
                  }
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                  }}
                >
                  <RotateCcw size={15} />
                  <span>Volver a color predeterminado / Quitar foto</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
