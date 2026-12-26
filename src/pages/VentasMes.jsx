import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  TrendingUp,
  DollarSign,
  Percent,
  Users,
  ShieldAlert,
  Upload,
  Search,
  Crown,
  Eye,
  EyeOff,
  ExternalLink,
} from 'lucide-react';
import { supabase } from '../utils/supabaseClient';
import { getFlag } from './Operators';
import ImportMonthlyModal from '../components/ImportMonthlyModal';
import { usePersistedState } from '../hooks/usePersistedState';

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

function getApproveBadgeClass(pct) {
  if (pct >= 30) return 'gtl-badge-green';
  if (pct >= 20) return 'gtl-badge-amber';
  return 'gtl-badge-red';
}

function getDailyCellStyle(val) {
  if (val === undefined || val === null) return {};
  if (val <= 5) {
    return {
      background: 'var(--badge-red-bg)',
      color: 'var(--badge-red-text)',
      fontWeight: 700,
    };
  }
  if (val >= 16) {
    return {
      background: 'var(--badge-green-bg)',
      color: 'var(--badge-green-text)',
      fontWeight: 800,
    };
  }
  return {
    background: 'var(--badge-amber-bg)',
    color: 'var(--badge-amber-text)',
    fontWeight: 700,
  };
}

export default function VentasMes({
  userRole = 'operador',
  currentOperatorCode = '',
  defaultTeamLeader = 'Todos',
  operatorDirectoryList = [],
  teamLeadersList = [],
  onMonthlySummaryUpdated,
}) {
  const userKey = String(currentOperatorCode || userRole || 'anon').trim().toUpperCase();
  const tlStorageKey = `gtl_${userKey}_ventas_tl`;
  const hasSavedTLRef = useRef(
    typeof localStorage !== 'undefined' && localStorage.getItem(tlStorageKey) !== null
  );
  const [selectedMonth, setSelectedMonth] = usePersistedState(
    `gtl_${userKey}_ventas_month`,
    () => new Date().getMonth() + 1
  );
  const [selectedYear, setSelectedYear] = usePersistedState(
    `gtl_${userKey}_ventas_year`,
    () => new Date().getFullYear()
  );
  const [selectedTL, setSelectedTL] = usePersistedState(
    tlStorageKey,
    defaultTeamLeader || 'Todos'
  );
  const [selectedCampaign, setSelectedCampaign] = usePersistedState(
    `gtl_${userKey}_ventas_campaign`,
    'Todas'
  );
  const [searchQuery, setSearchQuery] = usePersistedState(
    `gtl_${userKey}_ventas_search`,
    ''
  );
  const [showRealApprove, setShowRealApprove] = usePersistedState(
    `gtl_${userKey}_ventas_real_approve`,
    false
  );
  const [showImportModal, setShowImportModal] = useState(false);

  const [sortField, setSortField] = useState('totalMes');
  const [sortDir, setSortDir] = useState('desc');

  const [bi4Rows, setBi4Rows] = useState([]);
  const [dailyRows, setDailyRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const userChangedTLRef = useRef(false);

  const canManageMonthly = userRole === 'admin' || userRole === 'tl';
  const effectiveShowReal = canManageMonthly && showRealApprove;

  useEffect(() => {
    if (!hasSavedTLRef.current && !userChangedTLRef.current && defaultTeamLeader) {
      setSelectedTL(defaultTeamLeader);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultTeamLeader]);

  const periodKey = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
  const monthLabel =
    MONTHS.find((m) => m.value === Number(selectedMonth))?.label || 'MES';
  const periodLabel = `${monthLabel} ${selectedYear}`;

  const fetchMonthlyData = async () => {
    if (!supabase) return;
    setLoading(true);
    try {
      const fetchAllDaily = async () => {
        let allDaily = [];
        let from = 0;
        const pageSize = 1000;
        while (true) {
          const { data, error } = await supabase
            .from('monthly_daily_sales')
            .select('operator_code, day_num, sales_count')
            .eq('period_key', periodKey)
            .order('day_num', { ascending: true })
            .order('operator_code', { ascending: true })
            .range(from, from + pageSize - 1);

          if (error) throw error;
          if (!data || data.length === 0) break;
          allDaily = allDaily.concat(data);
          if (data.length < pageSize) break;
          from += pageSize;
        }
        return allDaily;
      };

      const [bi4Res, allDaily] = await Promise.all([
        supabase
          .from('monthly_bi4_summary')
          .select('*')
          .eq('period_key', periodKey),
        fetchAllDaily().catch((err) => {
          console.error('Error cargando monthly_daily_sales:', err);
          return [];
        }),
      ]);

      if (bi4Res.error) console.error('Error cargando monthly_bi4_summary:', bi4Res.error);

      setBi4Rows(bi4Res.data || []);
      setDailyRows(allDaily);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMonthlyData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodKey]);

  const bi4Map = useMemo(() => {
    const map = new Map();
    bi4Rows.forEach((r) => {
      const code = String(r.operator_code || '').trim().toUpperCase();
      if (code) map.set(code, r);
    });
    return map;
  }, [bi4Rows]);

  const dailyMap = useMemo(() => {
    const map = new Map();
    dailyRows.forEach((r) => {
      const code = String(r.operator_code || '').trim().toUpperCase();
      if (!code) return;
      if (!map.has(code)) map.set(code, {});
      map.get(code)[Number(r.day_num)] = Number(r.sales_count) || 0;
    });
    return map;
  }, [dailyRows]);

  // Construir filas unificadas únicamente para operadores activos en BD2
  const allOperatorRows = useMemo(() => {
    return operatorDirectoryList.map((op) => {
      const code = String(op.usuario || '').trim().toUpperCase();
      const bi4 = bi4Map.get(code);
      const days = dailyMap.get(code) || {};

      const sumDays = DAYS_ARRAY.reduce((s, d) => s + (days[d] || 0), 0);
      const hasDaily = Object.keys(days).length > 0;

      const totalLeads = Number(bi4?.total_leads) || 0;
      const approveCount = Number(bi4?.approve_count) || 0;
      const approvePct = Number(bi4?.approve_pct) || 0;
      const autoRejectCount = Number(bi4?.auto_reject_count) || 0;
      const autoRejectPct = totalLeads > 0 ? (autoRejectCount / totalLeads) * 100 : 0;
      const avgCheckUsd = Number(bi4?.avg_check_usd) || 0;

      const realDenom = totalLeads - autoRejectCount;
      const realApprovePct =
        realDenom > 0 ? (approveCount / realDenom) * 100 : 0;
      const realDiffPct = realApprovePct - approvePct;

      const totalMes = hasDaily ? sumDays : approveCount;

      return {
        usuario: code,
        operador: op.operador || code,
        teamLeader: op.teamLeader || 'Sin asignar',
        campana: String(op.campaign || '').trim().toUpperCase(),
        totalLeads,
        approveCount,
        approvePct,
        autoRejectCount,
        autoRejectPct,
        realApprovePct,
        realDiffPct,
        avgCheckUsd,
        totalMes,
        days,
      };
    });
  }, [operatorDirectoryList, bi4Map, dailyMap]);

  const rowsForSelectedTL = useMemo(() => {
    if (!selectedTL || selectedTL === 'Todos') return allOperatorRows;
    const tlNorm = selectedTL.trim().toLowerCase();
    return allOperatorRows.filter(
      (r) => String(r.teamLeader || '').trim().toLowerCase() === tlNorm
    );
  }, [allOperatorRows, selectedTL]);

  const campaignsList = useMemo(() => {
    const set = new Set(rowsForSelectedTL.map((r) => r.campana).filter(Boolean));
    return ['Todas', ...Array.from(set).sort((a, b) => a.localeCompare(b, 'es'))];
  }, [rowsForSelectedTL]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rowsForSelectedTL.filter((r) => {
      if (selectedCampaign !== 'Todas' && r.campana !== selectedCampaign) {
        return false;
      }
      if (q) {
        return (
          r.operador.toLowerCase().includes(q) ||
          r.usuario.toLowerCase().includes(q) ||
          r.teamLeader.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [rowsForSelectedTL, selectedCampaign, searchQuery]);

  const sortedRows = useMemo(() => {
    return [...filteredRows].sort((a, b) => {
      if (sortField === 'operador' || sortField === 'usuario') {
        const cmp = String(a[sortField]).localeCompare(String(b[sortField]), 'es', {
          sensitivity: 'base',
        });
        return sortDir === 'asc' ? cmp : -cmp;
      }
      const valA = Number(a[sortField]) || 0;
      const valB = Number(b[sortField]) || 0;
      if (valA !== valB) return sortDir === 'asc' ? valA - valB : valB - valA;
      return b.totalMes - a.totalMes;
    });
  }, [filteredRows, sortField, sortDir]);

  const handleSort = (field) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortField(field);
      setSortDir(field === 'operador' || field === 'usuario' ? 'asc' : 'desc');
    }
  };

  const renderSortArrow = (field) => {
    if (sortField !== field) return null;
    return sortDir === 'asc' ? ' ▲' : ' ▼';
  };

  // Totales y KPIs del grupo filtrado
  const totals = useMemo(() => {
    let totalVentas = 0;
    let totalLeads = 0;
    let totalApproveCount = 0;
    let totalAutoReject = 0;
    let weightedCheckSum = 0;
    let simpleCheckSum = 0;
    let checkCount = 0;
    const dayTotals = {};
    DAYS_ARRAY.forEach((d) => {
      dayTotals[d] = 0;
    });

    filteredRows.forEach((r) => {
      totalVentas += r.totalMes;
      totalLeads += r.totalLeads;
      totalApproveCount += r.approveCount;
      totalAutoReject += r.autoRejectCount;

      if (r.avgCheckUsd > 0) {
        simpleCheckSum += r.avgCheckUsd;
        checkCount += 1;
        if (r.approveCount > 0) {
          weightedCheckSum += r.avgCheckUsd * r.approveCount;
        }
      }

      DAYS_ARRAY.forEach((d) => {
        if (r.days[d]) dayTotals[d] += r.days[d];
      });
    });

    const avgCheckUsd =
      totalApproveCount > 0 && weightedCheckSum > 0
        ? weightedCheckSum / totalApproveCount
        : checkCount > 0
          ? simpleCheckSum / checkCount
          : 0;

    const avgApprovePct =
      totalLeads > 0 ? (totalApproveCount / totalLeads) * 100 : 0;

    const realDenom = totalLeads - totalAutoReject;
    const avgRealApprovePct =
      realDenom > 0 ? (totalApproveCount / realDenom) * 100 : 0;

    return {
      totalVentas,
      avgCheckUsd,
      avgApprovePct,
      avgRealApprovePct,
      totalAutoReject,
      activeCount: filteredRows.length,
      dayTotals,
    };
  }, [filteredRows]);

  const totalMesLeft = effectiveShowReal ? 835 : 585;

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
              <CalendarDays size={18} color="var(--accent-Warm)" />
              <span>Ventas Mensuales — {periodLabel}</span>
            </strong>
            <div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '3px' }}>
              Estadísticas mensuales actualizadas (días 1–31).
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

            {canManageMonthly && (
              <>
                <button
                  type="button"
                  className={`gtl-btn-secondary ${showRealApprove ? 'active' : ''}`}
                  onClick={() => setShowRealApprove((v) => !v)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  {showRealApprove ? <EyeOff size={15} /> : <Eye size={15} />}
                  <span>Mostrar Aprobado Real (Sin Auto-reject)</span>
                </button>

                <button
                  type="button"
                  className="gtl-btn-primary"
                  onClick={() => setShowImportModal(true)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <Upload size={15} />
                  <span>Cargar Data Mensual</span>
                </button>
              </>
            )}

            <a
              href="https://bi.2wcall.com/l/1W"
              target="_blank"
              rel="noopener noreferrer"
              className="gtl-btn-secondary"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                textDecoration: 'none',
                whiteSpace: 'nowrap',
              }}
            >
              <span>📊 Estadísticas Mensuales (BI)</span>
              <ExternalLink size={14} />
            </a>

            <a
              href="https://bi.2wcall.com/l/6c"
              target="_blank"
              rel="noopener noreferrer"
              className="gtl-btn-secondary"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                textDecoration: 'none',
                whiteSpace: 'nowrap',
              }}
            >
              <span>📅 Ventas Diarias — Día Anterior (BI)</span>
              <ExternalLink size={14} />
            </a>
          </div>
        </div>

        {/* Filtros de TL, Campaña y Buscador */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: '10px',
            alignItems: 'center',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Crown size={15} color="var(--accent-Warm)" />
            <select
              className="gtl-select"
              value={selectedTL}
              onChange={(e) => {
                userChangedTLRef.current = true;
                setSelectedTL(e.target.value);
                setSelectedCampaign('Todas');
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
            value={selectedCampaign}
            onChange={(e) => setSelectedCampaign(e.target.value)}
          >
            {campaignsList.map((c) => (
              <option key={c} value={c}>
                {c === 'Todas' ? 'Todas las campañas' : c}
              </option>
            ))}
          </select>

          <div className="gtl-input-icon-wrap">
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

      {/* 4 TARJETAS KPI SUPERIORES */}
      <div className="gtl-kpi-grid">
        <div className="gtl-kpi-card">
          <div
            className="gtl-kpi-label"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
          >
            <TrendingUp size={14} color="var(--badge-green-text)" />
            <span>Total Ventas del Mes</span>
          </div>
          <div className="gtl-kpi-value" style={{ color: 'var(--badge-green-text)' }}>
            {totals.totalVentas}
          </div>
          <div className="gtl-kpi-sub">{periodLabel}</div>
        </div>

        <div className="gtl-kpi-card">
          <div
            className="gtl-kpi-label"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
          >
            <DollarSign size={14} color="var(--accent-Warm)" />
            <span>Check Promedio Mensual</span>
          </div>
          <div className="gtl-kpi-value" style={{ color: 'var(--accent-Warm)' }}>
            ${totals.avgCheckUsd.toFixed(2)}
          </div>
          <div className="gtl-kpi-sub">Check promedio (USD)</div>
        </div>

        <div className="gtl-kpi-card">
          <div
            className="gtl-kpi-label"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
          >
            <Percent size={14} color="var(--accent-Warm)" />
            <span>Aprobado Mensual</span>
          </div>
          <div className="gtl-kpi-value">
            {totals.avgApprovePct.toFixed(1)}%
          </div>
          <div className="gtl-kpi-sub">
            {effectiveShowReal
              ? `Real sin Auto-reject: ${totals.avgRealApprovePct.toFixed(1)}%`
              : 'Estándar BI-4'}
          </div>
        </div>

        <div className="gtl-kpi-card">
          <div
            className="gtl-kpi-label"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
          >
            {effectiveShowReal ? (
              <ShieldAlert size={14} color="var(--badge-amber-text)" />
            ) : (
              <Users size={14} color="var(--accent-Warm)" />
            )}
            <span>{effectiveShowReal ? 'Auto-reject Total' : 'Asesores Activos'}</span>
          </div>
          <div
            className="gtl-kpi-value"
            style={{
              color: effectiveShowReal ? 'var(--badge-amber-text)' : 'var(--text-primary)',
            }}
          >
            {effectiveShowReal ? totals.totalAutoReject : totals.activeCount}
          </div>
          <div className="gtl-kpi-sub">
            {effectiveShowReal ? 'Leads auto-rechazados' : 'Activos en BD2'}
          </div>
        </div>
      </div>

      {/* TABLA MENSUAL PRINCIPAL CON COLUMNAS STICKY + DÍAS 1..31 */}
      <div className="gtl-card">
        {loading && (
          <div style={{ fontSize: '12px', color: 'var(--accent-Warm)', fontWeight: 700, marginBottom: '10px' }}>
            Cargando datos mensuales de Supabase...
          </div>
        )}

        <div className="gtl-table-scroll-20">
          <table className="gtl-table gtl-ventas-mes-table">
            <thead>
              <tr>
                <th
                  className="gtl-sticky-col"
                  style={{ left: 0, minWidth: '230px', width: '230px', textAlign: 'left', cursor: 'pointer', zIndex: 8 }}
                  onClick={() => handleSort('operador')}
                >
                  Asesor{renderSortArrow('operador')}
                </th>
                <th
                  className="gtl-sticky-col"
                  style={{ left: '230px', minWidth: '145px', width: '145px', textAlign: 'center', cursor: 'pointer', zIndex: 8 }}
                  onClick={() => handleSort('usuario')}
                >
                  PEROP1AM{renderSortArrow('usuario')}
                </th>
                <th
                  className="gtl-sticky-col"
                  style={{ left: '375px', minWidth: '105px', width: '105px', textAlign: 'center', cursor: 'pointer', zIndex: 8 }}
                  onClick={() => handleSort('avgCheckUsd')}
                >
                  Check (USD){renderSortArrow('avgCheckUsd')}
                </th>
                <th
                  className="gtl-sticky-col"
                  style={{ left: '480px', minWidth: '105px', width: '105px', textAlign: 'center', cursor: 'pointer', zIndex: 8 }}
                  onClick={() => handleSort('approvePct')}
                >
                  % Approve{renderSortArrow('approvePct')}
                </th>

                {effectiveShowReal && (
                  <>
                    <th
                      className="gtl-sticky-col"
                      style={{ left: '585px', minWidth: '115px', width: '115px', textAlign: 'center', cursor: 'pointer', zIndex: 8 }}
                      onClick={() => handleSort('autoRejectCount')}
                    >
                      Auto-reject{renderSortArrow('autoRejectCount')}
                    </th>
                    <th
                      className="gtl-sticky-col"
                      style={{ left: '700px', minWidth: '135px', width: '135px', textAlign: 'center', cursor: 'pointer', zIndex: 8 }}
                      onClick={() => handleSort('realApprovePct')}
                    >
                      % Approve Real{renderSortArrow('realApprovePct')}
                    </th>
                  </>
                )}

                <th
                  className="gtl-sticky-col gtl-sticky-edge"
                  style={{ left: `${totalMesLeft}px`, minWidth: '95px', width: '95px', textAlign: 'center', cursor: 'pointer', zIndex: 8 }}
                  onClick={() => handleSort('totalMes')}
                >
                  Total Mes{renderSortArrow('totalMes')}
                </th>

                {DAYS_ARRAY.map((d) => (
                  <th
                    key={d}
                    style={{ textAlign: 'center', minWidth: '44px', padding: '10px 6px' }}
                  >
                    {d}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sortedRows.map((row) => {
                const isOwnRow =
                  userRole === 'operador' &&
                  currentOperatorCode &&
                  row.usuario === String(currentOperatorCode).toUpperCase();

                return (
                  <tr key={row.usuario} className="clickable-row">
                    <td
                      className="gtl-sticky-col"
                      style={{
                        left: 0,
                        minWidth: '230px',
                        width: '230px',
                        textAlign: 'left',
                        whiteSpace: 'nowrap',
                        fontWeight: 700,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span>{row.operador}</span>
                        {row.campana && (
                          <span style={{ fontSize: '12px' }} title={row.campana}>
                            {getFlag(row.campana)}
                          </span>
                        )}
                        {isOwnRow && (
                          <span
                            style={{
                              fontSize: '10px',
                              fontWeight: 800,
                              padding: '1px 6px',
                              borderRadius: '999px',
                              background: 'var(--accent-Warm)',
                              color: '#06121F',
                            }}
                          >
                            TÚ
                          </span>
                        )}
                      </div>
                      {selectedTL === 'Todos' && row.teamLeader !== 'Sin asignar' && (
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>
                          TL: {row.teamLeader}
                        </div>
                      )}
                    </td>

                    <td
                      className="gtl-sticky-col"
                      style={{
                        left: '230px',
                        minWidth: '145px',
                        width: '145px',
                        textAlign: 'center',
                        whiteSpace: 'nowrap',
                        fontFamily: 'monospace',
                        fontSize: '13px',
                        color: isOwnRow ? 'var(--accent-Warm)' : 'var(--text-secondary)',
                      }}
                    >
                      {row.usuario}
                    </td>

                    <td
                      className="gtl-sticky-col gtl-check-cell"
                      style={{
                        left: '375px',
                        minWidth: '105px',
                        width: '105px',
                        textAlign: 'center',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      ${row.avgCheckUsd.toFixed(2)}
                    </td>

                    <td
                      className="gtl-sticky-col"
                      style={{
                        left: '480px',
                        minWidth: '105px',
                        width: '105px',
                        textAlign: 'center',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <span className={`gtl-badge ${getApproveBadgeClass(row.approvePct)}`}>
                        {row.approvePct.toFixed(1)}%
                      </span>
                    </td>

                    {effectiveShowReal && (
                      <>
                        <td
                          className="gtl-sticky-col"
                          style={{
                            left: '585px',
                            minWidth: '115px',
                            width: '115px',
                            textAlign: 'center',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          <span className="gtl-badge gtl-badge-amber">
                            {row.autoRejectCount} ({row.autoRejectPct.toFixed(0)}%)
                          </span>
                        </td>

                        <td
                          className="gtl-sticky-col"
                          style={{
                            left: '700px',
                            minWidth: '135px',
                            width: '135px',
                            textAlign: 'center',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          <span className={`gtl-badge ${getApproveBadgeClass(row.realApprovePct)}`}>
                            {row.realApprovePct.toFixed(1)}%
                          </span>
                          {row.realDiffPct > 0.05 && (
                            <span
                              style={{
                                marginLeft: '4px',
                                fontSize: '11px',
                                fontWeight: 800,
                                color: 'var(--badge-green-text)',
                              }}
                            >
                              +{row.realDiffPct.toFixed(1)}%
                            </span>
                          )}
                        </td>
                      </>
                    )}

                    <td
                      className="gtl-sticky-col gtl-sticky-edge"
                      style={{
                        left: `${totalMesLeft}px`,
                        minWidth: '95px',
                        width: '95px',
                        textAlign: 'center',
                        fontWeight: 800,
                        color: 'var(--accent-Warm)',
                      }}
                    >
                      {row.totalMes}
                    </td>

                    {DAYS_ARRAY.map((d) => {
                      const val = row.days[d];
                      return (
                        <td
                          key={d}
                          style={{
                            textAlign: 'center',
                            padding: '8px 5px',
                            fontFamily: 'monospace',
                            ...getDailyCellStyle(val),
                          }}
                        >
                          {val !== undefined ? val : ''}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td
                  colSpan={2}
                  className="gtl-sticky-col"
                  style={{ left: 0, textAlign: 'left', zIndex: 8 }}
                >
                  TOTALES ({sortedRows.length} Asesores)
                </td>
                <td
                  className="gtl-sticky-col gtl-check-cell"
                  style={{ left: '375px', textAlign: 'center', zIndex: 8 }}
                >
                  ${totals.avgCheckUsd.toFixed(2)}
                </td>
                <td
                  className="gtl-sticky-col"
                  style={{ left: '480px', textAlign: 'center', color: 'var(--accent-Warm)', zIndex: 8 }}
                >
                  {totals.avgApprovePct.toFixed(1)}%
                </td>
                {effectiveShowReal && (
                  <>
                    <td
                      className="gtl-sticky-col"
                      style={{ left: '585px', textAlign: 'center', color: 'var(--badge-amber-text)', zIndex: 8 }}
                    >
                      {totals.totalAutoReject}
                    </td>
                    <td
                      className="gtl-sticky-col"
                      style={{ left: '700px', textAlign: 'center', color: 'var(--badge-green-text)', zIndex: 8 }}
                    >
                      {totals.avgRealApprovePct.toFixed(1)}%
                    </td>
                  </>
                )}
                <td
                  className="gtl-sticky-col gtl-sticky-edge"
                  style={{ left: `${totalMesLeft}px`, textAlign: 'center', color: 'var(--badge-green-text)', zIndex: 8 }}
                >
                  {totals.totalVentas}
                </td>
                {DAYS_ARRAY.map((d) => (
                  <td key={d} style={{ textAlign: 'center', padding: '10px 5px' }}>
                    {totals.dayTotals[d] > 0 ? totals.dayTotals[d] : ''}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {showImportModal && canManageMonthly && (
        <ImportMonthlyModal
          periodKey={periodKey}
          periodLabel={periodLabel}
          onClose={() => setShowImportModal(false)}
          onImported={async () => {
            await fetchMonthlyData();
            if (onMonthlySummaryUpdated) onMonthlySummaryUpdated();
          }}
        />
      )}
    </>
  );
}
