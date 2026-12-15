import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  Users,
  AlertTriangle,
  Upload,
  Search,
  Crown,
  ArrowUp,
  ArrowDown,
  Timer,
} from 'lucide-react';
import { supabase } from '../utils/supabaseClient';
import ImportBi844HoursModal from '../components/ImportBi844HoursModal';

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

const DAYS_ARRAY = Array.from({ length: 31 }, (_, i) => i + 1);
const WEEKDAY_ABBR = ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB'];
const EIGHT_HOURS_SECONDS = 8 * 3600;

function parseTimeToSeconds(timeStr) {
  const parts = String(timeStr || '')
    .trim()
    .split(':')
    .map((n) => parseInt(n, 10));
  if (parts.length < 2 || parts.some((n) => isNaN(n))) return 0;
  const h = parts[0] || 0;
  const m = parts[1] || 0;
  const s = parts[2] || 0;
  return h * 3600 + m * 60 + s;
}

function formatSecondsToHHMM(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const totalMinutes = Math.floor(safe / 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function formatSecondsToHMS(totalSeconds) {
  const safe = Math.max(0, Math.round(totalSeconds || 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function normalizeWeekdayToken(val) {
  const clean = String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  if (!clean) return '';
  if (clean.startsWith('DOM')) return 'DOM';
  if (clean.startsWith('LUN')) return 'LUN';
  if (clean.startsWith('MAR')) return 'MAR';
  if (clean.startsWith('MIE')) return 'MIÉ';
  if (clean.startsWith('JUE')) return 'JUE';
  if (clean.startsWith('VIE')) return 'VIE';
  if (clean.startsWith('SAB')) return 'SÁB';
  return clean;
}

export default function Planilla({
  userRole = 'tl',
  defaultTeamLeader = 'Todos',
  operatorDirectoryList = [],
  teamLeadersList = [],
}) {
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(() => new Date().getFullYear());
  const [selectedTL, setSelectedTL] = useState(defaultTeamLeader || 'Todos');
  const [searchQuery, setSearchQuery] = useState('');
  const [showImportModal, setShowImportModal] = useState(false);

  const [sortField, setSortField] = useState('totalSeconds'); // 'operador' | 'usuario' | 'descanso' | 'totalSeconds' | 'deficientDays' | 'day_1'..'day_31'
  const [sortDir, setSortDir] = useState('desc');

  const [hoursRows, setHoursRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const userChangedTLRef = useRef(false);

  useEffect(() => {
    if (!userChangedTLRef.current && defaultTeamLeader) {
      setSelectedTL(defaultTeamLeader);
    }
  }, [defaultTeamLeader]);

  const monthLabel =
    MONTHS.find((m) => m.value === Number(selectedMonth))?.label || 'MES';
  const daysInMonth = useMemo(
    () => new Date(selectedYear, selectedMonth, 0).getDate(),
    [selectedYear, selectedMonth]
  );

  // Encabezados de días 01..31 con abreviatura real del día de la semana
  const dayColumns = useMemo(() => {
    return DAYS_ARRAY.map((d) => {
      const isValidDay = d <= daysInMonth;
      const abbr = isValidDay
        ? WEEKDAY_ABBR[new Date(selectedYear, selectedMonth - 1, d).getDay()]
        : '-';
      return {
        day: d,
        dayPadded: String(d).padStart(2, '0'),
        abbr,
        isValidDay,
      };
    });
  }, [selectedYear, selectedMonth, daysInMonth]);

  // Carga paginada desde public.operator_hours (bloques de 1,000 filas)
  useEffect(() => {
    if (!supabase) return;
    let mounted = true;
    const mm = String(selectedMonth).padStart(2, '0');
    const startDate = `${selectedYear}-${mm}-01`;
    const endDate = `${selectedYear}-${mm}-${String(daysInMonth).padStart(2, '0')}`;

    const fetchAllHours = async () => {
      setLoading(true);
      setLoadError('');
      try {
        let allRows = [];
        let from = 0;
        const pageSize = 1000;

        while (true) {
          const { data, error } = await supabase
            .from('operator_hours')
            .select('operator_code, work_date, total_time')
            .gte('work_date', startDate)
            .lte('work_date', endDate)
            .order('work_date', { ascending: true })
            .order('operator_code', { ascending: true })
            .range(from, from + pageSize - 1);

          if (error) throw error;
          if (!data || data.length === 0) break;
          allRows = allRows.concat(data);
          if (data.length < pageSize) break;
          from += pageSize;
        }

        if (mounted) {
          setHoursRows(allRows);
        }
      } catch (err) {
        console.error('Error cargando planilla de horas:', err);
        if (mounted) {
          setLoadError(err?.message || 'Error al cargar horas desde Supabase.');
          setHoursRows([]);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    fetchAllHours();
    return () => {
      mounted = false;
    };
  }, [selectedMonth, selectedYear, daysInMonth, reloadKey]);

  // Mapa operator_code -> { dayNum: { secs, hhmm, rawHMS, isCompliant, missingHMS } }
  const hoursByOperator = useMemo(() => {
    const map = new Map();
    hoursRows.forEach((r) => {
      const code = String(r.operator_code || '').trim().toUpperCase();
      if (!code) return;
      const parts = String(r.work_date || '').split('-');
      const dayNum = parts.length === 3 ? parseInt(parts[2], 10) : 0;
      if (dayNum < 1 || dayNum > 31) return;

      const secs = parseTimeToSeconds(r.total_time);
      if (secs <= 0) return;

      if (!map.has(code)) map.set(code, {});
      const opDays = map.get(code);
      opDays[dayNum] = {
        secs,
        hhmm: formatSecondsToHHMM(secs),
        rawHMS: r.total_time || formatSecondsToHMS(secs),
        isCompliant: secs >= EIGHT_HOURS_SECONDS,
        missingHMS:
          secs < EIGHT_HOURS_SECONDS
            ? formatSecondsToHMS(EIGHT_HOURS_SECONDS - secs)
            : '',
      };
    });
    return map;
  }, [hoursRows]);

  // Construir filas combinando operadores activos de BD2 + horas del mes
  const tableRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const rows = operatorDirectoryList
      .filter((op) => {
        if (selectedTL !== 'Todos' && op.teamLeader !== selectedTL) return false;
        if (q) {
          const matchName = String(op.operador || '').toLowerCase().includes(q);
          const matchCode = String(op.usuario || '').toLowerCase().includes(q);
          const matchTl = String(op.teamLeader || '').toLowerCase().includes(q);
          if (!matchName && !matchCode && !matchTl) return false;
        }
        return true;
      })
      .map((op) => {
        const codeUpper = String(op.usuario || '').trim().toUpperCase();
        const dayMap = hoursByOperator.get(codeUpper) || {};

        let totalSeconds = 0;
        let workedDays = 0;
        let deficientDays = 0;

        for (let d = 1; d <= daysInMonth; d++) {
          const cell = dayMap[d];
          if (cell && cell.secs > 0) {
            totalSeconds += cell.secs;
            workedDays += 1;
            if (!cell.isCompliant) deficientDays += 1;
          }
        }

        return {
          usuario: codeUpper,
          operador: op.operador || codeUpper,
          teamLeader: op.teamLeader || 'Sin asignar',
          descanso: op.descanso || '-',
          descansoAbbr: normalizeWeekdayToken(op.descanso),
          dayMap,
          totalSeconds,
          totalHHMM: formatSecondsToHHMM(totalSeconds),
          workedDays,
          deficientDays,
        };
      });

    return [...rows].sort((a, b) => {
      if (
        sortField === 'operador' ||
        sortField === 'usuario' ||
        sortField === 'descanso'
      ) {
        const cmp = String(a[sortField]).localeCompare(String(b[sortField]), 'es', {
          sensitivity: 'base',
        });
        return sortDir === 'asc' ? cmp : -cmp;
      }

      if (sortField.startsWith('day_')) {
        const dayNum = parseInt(sortField.slice(4), 10);
        const secsA = a.dayMap[dayNum]?.secs || 0;
        const secsB = b.dayMap[dayNum]?.secs || 0;
        const diff = secsA - secsB;
        if (diff !== 0) return sortDir === 'asc' ? diff : -diff;
        return b.totalSeconds - a.totalSeconds;
      }

      const diff = (Number(a[sortField]) || 0) - (Number(b[sortField]) || 0);
      if (diff !== 0) return sortDir === 'asc' ? diff : -diff;
      return b.totalSeconds - a.totalSeconds;
    });
  }, [
    operatorDirectoryList,
    hoursByOperator,
    selectedTL,
    searchQuery,
    daysInMonth,
    sortField,
    sortDir,
  ]);

  const handleSort = (field) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortField(field);
      setSortDir(
        field === 'operador' || field === 'usuario' || field === 'descanso'
          ? 'asc'
          : 'desc'
      );
    }
  };

  const renderSortIcon = (field) => {
    if (sortField !== field) return null;
    return sortDir === 'asc' ? (
      <ArrowUp size={12} style={{ marginLeft: '3px', verticalAlign: 'middle' }} />
    ) : (
      <ArrowDown size={12} style={{ marginLeft: '3px', verticalAlign: 'middle' }} />
    );
  };

  // KPIs y totales por día
  const summary = useMemo(() => {
    let totalSeconds = 0;
    let totalWorkedDays = 0;
    let totalDeficientDays = 0;
    const dayTotals = {};
    DAYS_ARRAY.forEach((d) => {
      dayTotals[d] = 0;
    });

    tableRows.forEach((r) => {
      totalSeconds += r.totalSeconds;
      totalWorkedDays += r.workedDays;
      totalDeficientDays += r.deficientDays;
      DAYS_ARRAY.forEach((d) => {
        if (r.dayMap[d]?.secs) {
          dayTotals[d] += r.dayMap[d].secs;
        }
      });
    });

    const avgDailySeconds =
      totalWorkedDays > 0 ? totalSeconds / totalWorkedDays : 0;

    return {
      activeCount: tableRows.length,
      totalHHMM: formatSecondsToHHMM(totalSeconds),
      avgDailyHHMM: formatSecondsToHHMM(avgDailySeconds),
      totalDeficientDays,
      dayTotals,
    };
  }, [tableRows]);

  if (userRole === 'operador') {
    return (
      <div className="gtl-card">
        <strong style={{ color: 'var(--badge-red-text)' }}>
          Acceso restringido: esta vista es exclusiva para Team Leaders y Administradores.
        </strong>
      </div>
    );
  }

  return (
    <>
      {/* CABECERA Y CONTROLES */}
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
                letterSpacing: '0.03em',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <Clock size={18} color="var(--accent-Warm)" />
              <span>Planilla de Horas — {monthLabel} {selectedYear}</span>
            </strong>
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '3px' }}>
              Control mensual de horas conectadas (formato hh:mm • jornada mínima 08:00).
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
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

            <button
              type="button"
              className="gtl-btn-primary"
              onClick={() => setShowImportModal(true)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <Upload size={15} />
              <span>Cargar Horas (BI-844)</span>
            </button>
          </div>
        </div>

        {/* BARRA DE FILTROS */}
        <div className="gtl-controls-bar" style={{ marginBottom: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <Crown size={15} color="var(--accent-Warm)" />
            <select
              className="gtl-select"
              style={{ minWidth: '220px' }}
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

          <div className="gtl-input-icon-wrap" style={{ flex: '1 1 240px', maxWidth: '340px' }}>
            <Search size={15} className="gtl-input-icon" />
            <input
              type="text"
              className="gtl-input gtl-input-with-icon"
              placeholder="Buscar asesor o código PEROP1AM..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* 4 TARJETAS KPI */}
      <div className="gtl-kpi-grid">
        <div className="gtl-kpi-card">
          <div className="gtl-kpi-label" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Users size={14} color="var(--accent-Warm)" />
            <span>Asesores en Planilla</span>
          </div>
          <div className="gtl-kpi-value" style={{ color: 'var(--accent-Warm)' }}>
            {summary.activeCount}
          </div>
          <div className="gtl-kpi-sub">Operadores activos en BD2</div>
        </div>

        <div className="gtl-kpi-card">
          <div className="gtl-kpi-label" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Clock size={14} color="var(--badge-green-text)" />
            <span>Total Horas Acumuladas</span>
          </div>
          <div className="gtl-kpi-value" style={{ fontFamily: 'monospace', color: 'var(--badge-green-text)' }}>
            {summary.totalHHMM}
          </div>
          <div className="gtl-kpi-sub">Formato hh:mm ({monthLabel})</div>
        </div>

        <div className="gtl-kpi-card">
          <div className="gtl-kpi-label" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Timer size={14} color="#60A5FA" />
            <span>Promedio Diario</span>
          </div>
          <div className="gtl-kpi-value" style={{ fontFamily: 'monospace', color: '#60A5FA' }}>
            {summary.avgDailyHHMM}
          </div>
          <div className="gtl-kpi-sub">Jornada mínima: 08:00</div>
        </div>

        <div className="gtl-kpi-card">
          <div className="gtl-kpi-label" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <AlertTriangle size={14} color="var(--badge-red-text)" />
            <span>Jornadas Deficientes (&lt; 08:00)</span>
          </div>
          <div
            className="gtl-kpi-value"
            style={{
              color:
                summary.totalDeficientDays > 0
                  ? 'var(--badge-red-text)'
                  : 'var(--badge-green-text)',
            }}
          >
            {summary.totalDeficientDays}
          </div>
          <div className="gtl-kpi-sub">Días por debajo de 8 horas</div>
        </div>
      </div>

      {/* TABLA ESTILO PLANILLA */}
      <div className="gtl-card">
        {loadError && (
          <div
            style={{
              marginBottom: '12px',
              padding: '10px 14px',
              borderRadius: '8px',
              background: 'var(--badge-red-bg)',
              color: 'var(--badge-red-text)',
              fontSize: '13px',
              fontWeight: 700,
            }}
          >
            {loadError}
          </div>
        )}

        <div className="gtl-table-scroll-20">
          <table className="gtl-table gtl-ventas-mes-table">
            <thead>
              <tr>
                <th
                  className="gtl-sticky-col"
                  style={{ left: 0, minWidth: '210px', width: '210px', textAlign: 'left', cursor: 'pointer', zIndex: 8 }}
                  onClick={() => handleSort('operador')}
                >
                  Asesor {renderSortIcon('operador')}
                </th>
                <th
                  className="gtl-sticky-col"
                  style={{ left: '210px', minWidth: '135px', width: '135px', textAlign: 'center', cursor: 'pointer', zIndex: 8 }}
                  onClick={() => handleSort('usuario')}
                >
                  Código {renderSortIcon('usuario')}
                </th>
                <th
                  className="gtl-sticky-col"
                  style={{ left: '345px', minWidth: '105px', width: '105px', textAlign: 'center', cursor: 'pointer', zIndex: 8 }}
                  onClick={() => handleSort('descanso')}
                >
                  Descanso {renderSortIcon('descanso')}
                </th>
                <th
                  className="gtl-sticky-col"
                  style={{ left: '450px', minWidth: '95px', width: '95px', textAlign: 'center', cursor: 'pointer', zIndex: 8 }}
                  onClick={() => handleSort('totalSeconds')}
                >
                  Total Mes {renderSortIcon('totalSeconds')}
                </th>
                <th
                  className="gtl-sticky-col gtl-sticky-edge"
                  style={{ left: '545px', minWidth: '72px', width: '72px', textAlign: 'center', cursor: 'pointer', zIndex: 8 }}
                  onClick={() => handleSort('deficientDays')}
                  title="Días con menos de 08:00 horas"
                >
                  &lt; 8H {renderSortIcon('deficientDays')}
                </th>

                {dayColumns.map((col) => (
                  <th
                    key={col.day}
                    onClick={() => handleSort(`day_${col.day}`)}
                    style={{
                      textAlign: 'center',
                      minWidth: '64px',
                      padding: '6px 4px',
                      cursor: 'pointer',
                      opacity: col.isValidDay ? 1 : 0.45,
                    }}
                    title={`Ordenar por día ${col.dayPadded} (${col.abbr})`}
                  >
                    <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', lineHeight: 1.1 }}>
                      {col.abbr}
                    </div>
                    <div style={{ fontSize: '12px', fontWeight: 800, lineHeight: 1.2 }}>
                      {col.dayPadded} {renderSortIcon(`day_${col.day}`)}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={36} style={{ textAlign: 'center', padding: '28px', color: 'var(--text-secondary)' }}>
                    Cargando planilla mensual de horas...
                  </td>
                </tr>
              ) : tableRows.length === 0 ? (
                <tr>
                  <td colSpan={36} style={{ textAlign: 'center', padding: '28px', color: 'var(--text-secondary)' }}>
                    No se encontraron asesores para el filtro seleccionado.
                  </td>
                </tr>
              ) : (
                tableRows.map((row) => (
                  <tr key={row.usuario}>
                    <td
                      className="gtl-sticky-col"
                      style={{
                        left: 0,
                        minWidth: '210px',
                        width: '210px',
                        textAlign: 'left',
                        whiteSpace: 'nowrap',
                        fontWeight: 700,
                      }}
                    >
                      <div>{row.operador}</div>
                      {selectedTL === 'Todos' && (
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>
                          {row.teamLeader}
                        </div>
                      )}
                    </td>

                    <td
                      className="gtl-sticky-col"
                      style={{
                        left: '210px',
                        minWidth: '135px',
                        width: '135px',
                        textAlign: 'center',
                        fontFamily: 'monospace',
                        fontSize: '12px',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {row.usuario}
                    </td>

                    <td
                      className="gtl-sticky-col"
                      style={{
                        left: '345px',
                        minWidth: '105px',
                        width: '105px',
                        textAlign: 'center',
                        fontSize: '12px',
                        fontWeight: 700,
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {row.descanso || '-'}
                    </td>

                    <td
                      className="gtl-sticky-col"
                      style={{
                        left: '450px',
                        minWidth: '95px',
                        width: '95px',
                        textAlign: 'center',
                        fontFamily: 'monospace',
                        fontWeight: 800,
                        color: 'var(--accent-Warm)',
                      }}
                    >
                      {row.totalHHMM}
                    </td>

                    <td
                      className="gtl-sticky-col gtl-sticky-edge"
                      style={{
                        left: '545px',
                        minWidth: '72px',
                        width: '72px',
                        textAlign: 'center',
                      }}
                    >
                      <span
                        className={`gtl-badge ${
                          row.deficientDays > 0 ? 'gtl-badge-red' : 'gtl-badge-green'
                        }`}
                      >
                        {row.deficientDays}
                      </span>
                    </td>

                    {dayColumns.map((col) => {
                      if (!col.isValidDay) {
                        return (
                          <td
                            key={col.day}
                            style={{ textAlign: 'center', padding: '8px 4px', opacity: 0.3 }}
                          />
                        );
                      }

                      const cell = row.dayMap[col.day];
                      if (!cell) {
                        const isRestDay =
                          row.descansoAbbr && row.descansoAbbr === col.abbr;
                        return (
                          <td
                            key={col.day}
                            style={{ textAlign: 'center', padding: '8px 4px' }}
                          >
                            {isRestDay ? (
                              <span
                                style={{
                                  fontSize: '10px',
                                  fontWeight: 700,
                                  padding: '2px 5px',
                                  borderRadius: '4px',
                                  background: 'rgba(148, 163, 184, 0.14)',
                                  color: 'var(--text-muted)',
                                }}
                                title={`Día de descanso (${row.descanso})`}
                              >
                                OFF
                              </span>
                            ) : null}
                          </td>
                        );
                      }

                      return (
                        <td
                          key={col.day}
                          title={
                            cell.isCompliant
                              ? `Día ${col.dayPadded}: Jornada completa (${cell.rawHMS})`
                              : `Tiempo deficiente (${cell.rawHMS}): faltaron ${cell.missingHMS} para 08:00:00`
                          }
                          style={{
                            textAlign: 'center',
                            padding: '8px 4px',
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
                ))
              )}
            </tbody>

            <tfoot>
              <tr>
                <td
                  className="gtl-sticky-col"
                  style={{ left: 0, textAlign: 'left', fontWeight: 800 }}
                >
                  TOTALES ({summary.activeCount})
                </td>
                <td className="gtl-sticky-col" style={{ left: '210px' }} />
                <td className="gtl-sticky-col" style={{ left: '345px' }} />
                <td
                  className="gtl-sticky-col"
                  style={{
                    left: '450px',
                    textAlign: 'center',
                    fontFamily: 'monospace',
                    fontWeight: 800,
                    color: 'var(--accent-Warm)',
                  }}
                >
                  {summary.totalHHMM}
                </td>
                <td
                  className="gtl-sticky-col gtl-sticky-edge"
                  style={{
                    left: '545px',
                    textAlign: 'center',
                    fontWeight: 800,
                    color: 'var(--badge-red-text)',
                  }}
                >
                  {summary.totalDeficientDays}
                </td>
                {dayColumns.map((col) => {
                  const daySecs = summary.dayTotals[col.day] || 0;
                  return (
                    <td
                      key={col.day}
                      style={{
                        textAlign: 'center',
                        padding: '8px 4px',
                        fontFamily: 'monospace',
                        fontSize: '11px',
                        fontWeight: 700,
                      }}
                    >
                      {col.isValidDay && daySecs > 0
                        ? formatSecondsToHHMM(daySecs)
                        : ''}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {showImportModal && (
        <ImportBi844HoursModal
          defaultYear={selectedYear}
          defaultMonth={selectedMonth}
          onClose={() => setShowImportModal(false)}
          onImported={() => setReloadKey((k) => k + 1)}
        />
      )}
    </>
  );
}
