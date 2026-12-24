import { useMemo, useState } from 'react';
import { usePersistedState } from '../hooks/usePersistedState';
import {
  AlertTriangle,
  BarChart3,
  Users,
  BookOpen,
  Search,
  Crown,
  UserCircle,
  ShieldAlert,
  ClipboardList,
  X,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import OrderIdButton from '../components/OrderIdButton';
import ResponsiveErrorCards from '../components/ResponsiveErrorCards';
import { parseErrorDate } from '../utils/dateUtils';

function getBonusDiscount(errorCount) {
  const count = Number(errorCount) || 0;
  if (count < 3) return null;
  if (count <= 5) {
    return { label: '-10% bono', color: '#d97706', bg: 'rgba(245, 158, 11, 0.16)' };
  }
  if (count <= 10) {
    return { label: '-25% bono', color: '#ea580c', bg: 'rgba(249, 115, 22, 0.18)' };
  }
  if (count <= 24) {
    return { label: '-50% bono', color: '#c2410c', bg: 'rgba(234, 88, 12, 0.22)' };
  }
  return { label: '-100% (Pérdida total)', color: '#dc2626', bg: 'rgba(220, 38, 38, 0.22)' };
}

const MONTHS = [
  { value: 0, label: 'ENERO' },
  { value: 1, label: 'FEBRERO' },
  { value: 2, label: 'MARZO' },
  { value: 3, label: 'ABRIL' },
  { value: 4, label: 'MAYO' },
  { value: 5, label: 'JUNIO' },
  { value: 6, label: 'JULIO' },
  { value: 7, label: 'AGOSTO' },
  { value: 8, label: 'SEPTIEMBRE' },
  { value: 9, label: 'OCTUBRE' },
  { value: 10, label: 'NOVIEMBRE' },
  { value: 11, label: 'DICIEMBRE' },
];

const DONUT_COLORS = [
  '#06B6D4',
  '#F43F5E',
  '#F59E0B',
  '#3B82F6',
  '#10B981',
  '#8B5CF6',
  '#EC4899',
  '#14B8A6',
  '#F97316',
  '#6366F1',
  '#84CC16',
  '#EAB308',
  '#0EA5E9',
  '#D946EF',
  '#22C55E',
  '#EF4444',
];

const ETAPA_BADGE_COLORS = [
  { bg: 'rgba(6, 182, 212, 0.16)', color: '#22D3EE' },
  { bg: 'rgba(59, 130, 246, 0.16)', color: '#60A5FA' },
  { bg: 'rgba(16, 185, 129, 0.16)', color: '#34D399' },
  { bg: 'rgba(245, 158, 11, 0.16)', color: '#FBBF24' },
  { bg: 'rgba(244, 63, 94, 0.16)', color: '#FB7185' },
  { bg: 'rgba(139, 92, 246, 0.16)', color: '#A78BFA' },
];

function getEtapaStyle(etapaStr) {
  const str = String(etapaStr || '');
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) % ETAPA_BADGE_COLORS.length;
  }
  return ETAPA_BADGE_COLORS[Math.abs(hash) % ETAPA_BADGE_COLORS.length];
}

function getDiscountPct(ratio) {
  if (ratio > 20) return 100;
  if (ratio > 15) return 50;
  if (ratio > 10) return 30;
  if (ratio > 5) return 10;
  return 0;
}

function getDiscountBadgeClass(pct) {
  if (pct >= 50) return 'gtl-badge-red';
  if (pct >= 10) return 'gtl-badge-amber';
  return 'gtl-badge-green';
}

const GLASS_TOOLTIP_STYLE = {
  backgroundColor: 'rgba(15, 23, 42, 0.85)',
  backdropFilter: 'blur(12px)',
  border: '1px solid rgba(255, 255, 255, 0.16)',
  borderRadius: '10px',
  color: '#F8FAFC',
  fontSize: '12px',
  boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
};

export default function Errores({
  fallosRecords = [],
  parametrosAuditoria = [],
  operatorDirectoryList = [],
  teamLeadersList = [],
  userRole = 'operador',
  currentOperatorCode = '',
  onOpenOperatorProfile,
}) {
  const userKey = String(currentOperatorCode || userRole || 'anon').trim().toUpperCase();
  const [selectedMonth, setSelectedMonth] = usePersistedState(
    `gtl_${userKey}_errores_month`,
    () => new Date().getMonth()
  );
  const [selectedYear, setSelectedYear] = usePersistedState(
    `gtl_${userKey}_errores_year`,
    () => new Date().getFullYear()
  );
  const [activeSubView, setActiveSubView] = usePersistedState(
    `gtl_${userKey}_errores_subtab`,
    'resumenTL'
  ); // 'resumenTL' | 'operadores' | 'parametros'

  // Filtros y ordenamiento Resumen TL
  const [tlSortField, setTlSortField] = useState('totalFallos');
  const [tlSortDir, setTlSortDir] = useState('desc');

  // Filtros y ordenamiento Operadores
  const [selectedTL, setSelectedTL] = usePersistedState(`gtl_${userKey}_errores_tl`, 'Todos');
  const [opSearchQuery, setOpSearchQuery] = usePersistedState(`gtl_${userKey}_errores_search`, '');
  const [opSortField, setOpSortField] = useState('totalFallos');
  const [opSortDir, setOpSortDir] = useState('desc');
  const [selectedOpCode, setSelectedOpCode] = useState(null);
  const [opCategoryTab, setOpCategoryTab] = usePersistedState(`gtl_${userKey}_errores_cattab`, 'all'); // 'all' | 'gestion' | 'tipificacion' | 'verificacion'
  const [hoveredDonutIdx, setHoveredDonutIdx] = useState(null);

  // Filtros Parámetros
  const [paramSearch, setParamSearch] = usePersistedState(`gtl_${userKey}_errores_param_search`, '');
  const [paramGestionFilter, setParamGestionFilter] = usePersistedState(
    `gtl_${userKey}_errores_param_gestion`,
    'Todas'
  );

  const monthLabel =
    MONTHS.find((m) => m.value === Number(selectedMonth))?.label || 'MES';

  const yearsList = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const set = new Set([currentYear, 2025, 2026]);
    fallosRecords.forEach((f) => {
      if (f.year) set.add(Number(f.year));
    });
    return Array.from(set).sort((a, b) => b - a);
  }, [fallosRecords]);

  // Set de códigos activos en BD2 para filtrar operadores dados de baja
  const activeOperatorCodesSet = useMemo(() => {
    return new Set(
      operatorDirectoryList.map((o) => String(o.usuario || '').trim().toUpperCase())
    );
  }, [operatorDirectoryList]);

  // Fallos del mes y año seleccionado (solo operadores activos en BD2 si BD2 está cargada)
  const monthFallos = useMemo(() => {
    const hasBd2 = activeOperatorCodesSet.size > 0;
    const targetMonth0Based = Number(selectedMonth);
    const targetYear = Number(selectedYear);
    return fallosRecords.filter((f) => {
      const parsed =
        f.parsedDate || parseErrorDate(f.rawFecha || f.fecha || f.formattedDate);
      if (!parsed) return false;
      if (parsed.month !== targetMonth0Based) return false;
      if (parsed.year !== targetYear) return false;
      if (hasBd2) {
        const code = String(f.usuario || '').trim().toUpperCase();
        if (!activeOperatorCodesSet.has(code)) return false;
      }
      return true;
    });
  }, [fallosRecords, selectedMonth, selectedYear, activeOperatorCodesSet]);

  // 4 KPIs globales compactos
  const globalKpis = useMemo(() => {
    let auditoria = 0;
    let tipificacion = 0;
    let verificacion = 0;
    monthFallos.forEach((f) => {
      if (!f.isError) return;
      if (f.categoria === 'gestion') auditoria += 1;
      else if (f.categoria === 'tipificacion') tipificacion += 1;
      else if (f.categoria === 'verificacion') verificacion += 1;
    });
    return {
      total: auditoria + tipificacion + verificacion,
      auditoria,
      tipificacion,
      verificacion,
    };
  }, [monthFallos]);

  const navigateToTlOperators = (tlName) => {
    if (!tlName) return;
    setSelectedTL(tlName);
    setSelectedOpCode(null);
    setActiveSubView('operadores');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // =========================================================================
  // SUBVISTA 1: RESUMEN TL
  // =========================================================================
  const resumenTLData = useMemo(() => {
    const map = new Map();

    operatorDirectoryList.forEach((op) => {
      const tl = op.teamLeader || 'Sin asignar';
      if (!map.has(tl)) {
        map.set(tl, {
          teamLeader: tl,
          auditoria: 0,
          tipificacion: 0,
          verificacion: 0,
          totalFallos: 0,
          operadoresSet: new Set(),
        });
      }
      map.get(tl).operadoresSet.add(op.usuario);
    });

    monthFallos.forEach((f) => {
      if (!f.isError) return;
      const tl = f.teamLeader || 'Sin asignar';
      if (!map.has(tl)) {
        map.set(tl, {
          teamLeader: tl,
          auditoria: 0,
          tipificacion: 0,
          verificacion: 0,
          totalFallos: 0,
          operadoresSet: new Set(),
        });
      }
      const item = map.get(tl);
      if (f.categoria === 'gestion') item.auditoria += 1;
      else if (f.categoria === 'tipificacion') item.tipificacion += 1;
      else if (f.categoria === 'verificacion') item.verificacion += 1;
      item.totalFallos += 1;
    });

    const list = Array.from(map.values()).map((item) => {
      const totalOperadores = item.operadoresSet.size;
      const ratio = totalOperadores > 0 ? item.totalFallos / totalOperadores : item.totalFallos;
      const descuentoPct = getDiscountPct(ratio);
      return {
        teamLeader: item.teamLeader,
        auditoria: item.auditoria,
        tipificacion: item.tipificacion,
        verificacion: item.verificacion,
        totalFallos: item.totalFallos,
        totalOperadores,
        descuentoPct,
      };
    });

    return [...list].sort((a, b) => {
      if (tlSortField === 'teamLeader') {
        const cmp = a.teamLeader.localeCompare(b.teamLeader, 'es', { sensitivity: 'base' });
        return tlSortDir === 'asc' ? cmp : -cmp;
      }
      const diff = (Number(a[tlSortField]) || 0) - (Number(b[tlSortField]) || 0);
      if (diff !== 0) return tlSortDir === 'asc' ? diff : -diff;
      return b.totalFallos - a.totalFallos;
    });
  }, [operatorDirectoryList, monthFallos, tlSortField, tlSortDir]);

  const resumenTLTotals = useMemo(() => {
    return resumenTLData.reduce(
      (acc, r) => {
        acc.auditoria += r.auditoria;
        acc.tipificacion += r.tipificacion;
        acc.verificacion += r.verificacion;
        acc.totalFallos += r.totalFallos;
        acc.totalOperadores += r.totalOperadores;
        return acc;
      },
      { auditoria: 0, tipificacion: 0, verificacion: 0, totalFallos: 0, totalOperadores: 0 }
    );
  }, [resumenTLData]);

  const handleTlSort = (field) => {
    if (tlSortField === field) {
      setTlSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setTlSortField(field);
      setTlSortDir(field === 'teamLeader' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (currentField, targetField, dir) => {
    if (currentField !== targetField) return null;
    return dir === 'asc' ? (
      <ArrowUp size={12} style={{ marginLeft: '4px', verticalAlign: 'middle' }} />
    ) : (
      <ArrowDown size={12} style={{ marginLeft: '4px', verticalAlign: 'middle' }} />
    );
  };

  // =========================================================================
  // SUBVISTA 2: OPERADORES (SOLO ACTIVOS EN BD2)
  // =========================================================================
  const operatorRanking = useMemo(() => {
    const map = new Map();
    const tlNorm = selectedTL.trim().toLowerCase();

    operatorDirectoryList.forEach((op) => {
      if (selectedTL !== 'Todos' && String(op.teamLeader || '').trim().toLowerCase() !== tlNorm) {
        return;
      }
      const code = String(op.usuario || '').trim().toUpperCase();
      map.set(code, {
        usuario: code,
        operador: op.operador || code,
        teamLeader: op.teamLeader || 'Sin asignar',
        auditoria: 0,
        tipificacion: 0,
        verificacion: 0,
        totalFallos: 0,
        orders: [],
      });
    });

    monthFallos.forEach((f) => {
      const code = String(f.usuario || '').trim().toUpperCase();
      const item = map.get(code);
      if (!item) return; // Descarta dados de baja
      if (f.isError) {
        if (f.categoria === 'gestion') item.auditoria += 1;
        else if (f.categoria === 'tipificacion') item.tipificacion += 1;
        else if (f.categoria === 'verificacion') item.verificacion += 1;
        item.totalFallos += 1;
      }
      item.orders.push(f);
    });

    const q = opSearchQuery.trim().toLowerCase();
    const list = Array.from(map.values()).filter((op) => {
      if (!q) return true;
      return (
        op.operador.toLowerCase().includes(q) ||
        op.usuario.toLowerCase().includes(q) ||
        op.teamLeader.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (opSortField === 'operador' || opSortField === 'usuario') {
        const cmp = String(a[opSortField]).localeCompare(String(b[opSortField]), 'es', {
          sensitivity: 'base',
        });
        return opSortDir === 'asc' ? cmp : -cmp;
      }
      const diff = (Number(a[opSortField]) || 0) - (Number(b[opSortField]) || 0);
      if (diff !== 0) return opSortDir === 'asc' ? diff : -diff;
      return b.totalFallos - a.totalFallos;
    });
  }, [operatorDirectoryList, monthFallos, selectedTL, opSearchQuery, opSortField, opSortDir]);

  const handleOpSort = (field) => {
    if (opSortField === field) {
      setOpSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setOpSortField(field);
      setOpSortDir(field === 'operador' || field === 'usuario' ? 'asc' : 'desc');
    }
  };

  // Todos los operadores con errores (>0) con su nombre real (sin agrupar en "Otros")
  const { donutData, donutTotal } = useMemo(() => {
    const sortedErrors = [...operatorRanking]
      .filter((o) => o.totalFallos > 0)
      .sort((a, b) => b.totalFallos - a.totalFallos);

    const total = sortedErrors.reduce((s, o) => s + o.totalFallos, 0);
    if (total === 0) return { donutData: [], donutTotal: 0 };

    const slices = sortedErrors.map((o) => ({
      name: o.operador,
      usuario: o.usuario,
      value: o.totalFallos,
      pct: (o.totalFallos / total) * 100,
    }));

    return { donutData: slices, donutTotal: total };
  }, [operatorRanking]);

  const selectedOpDetail = useMemo(() => {
    if (!selectedOpCode) return null;
    const found = operatorRanking.find((o) => o.usuario === selectedOpCode);
    if (!found) return null;
    return {
      ...found,
      orders: [...found.orders].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0)),
    };
  }, [selectedOpCode, operatorRanking]);

  // KPIs mostrados: en Operadores respetan estrictamente el filtro activo (TL + búsqueda + mes)
  const displayedKpis = useMemo(() => {
    if (activeSubView === 'operadores') {
      const sums = operatorRanking.reduce(
        (acc, op) => {
          acc.auditoria += op.auditoria;
          acc.tipificacion += op.tipificacion;
          acc.verificacion += op.verificacion;
          acc.total += op.totalFallos;
          return acc;
        },
        { total: 0, auditoria: 0, tipificacion: 0, verificacion: 0 }
      );
      return {
        ...sums,
        scopeLabel: selectedTL !== 'Todos' ? selectedTL : monthLabel,
      };
    }
    return {
      ...globalKpis,
      scopeLabel: monthLabel,
    };
  }, [activeSubView, operatorRanking, selectedTL, monthLabel, globalKpis]);

  // =========================================================================
  // SUBVISTA 3: PARÁMETROS
  // =========================================================================
  const gestionCategories = useMemo(() => {
    const set = new Set(parametrosAuditoria.map((p) => p.gestion).filter(Boolean));
    return ['Todas', ...Array.from(set)];
  }, [parametrosAuditoria]);

  const groupedParametros = useMemo(() => {
    const q = paramSearch.trim().toLowerCase();
    const map = new Map();

    parametrosAuditoria.forEach((p) => {
      if (paramGestionFilter !== 'Todas' && p.gestion !== paramGestionFilter) {
        return;
      }
      if (q) {
        const match =
          p.gestion.toLowerCase().includes(q) ||
          p.etapa.toLowerCase().includes(q) ||
          p.detalleFallo.toLowerCase().includes(q) ||
          p.explicacionFallo.toLowerCase().includes(q);
        if (!match) return;
      }
      if (!map.has(p.gestion)) {
        map.set(p.gestion, []);
      }
      map.get(p.gestion).push(p);
    });

    return Array.from(map.entries());
  }, [parametrosAuditoria, paramGestionFilter, paramSearch]);

  const barChartHeight = Math.max(280, resumenTLData.length * 42);

  return (
    <div className="gtl-errores-shell">
      <div className="gtl-errores-content">
        {/* CABECERA PRINCIPAL + MES/AÑO + 3 PILLS */}
        <div className="gtl-card">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '14px',
              marginBottom: '16px',
            }}
          >
            <div>
              <strong
                style={{
                  fontSize: '17px',
                  textTransform: 'uppercase',
                  letterSpacing: '0.03em',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <AlertTriangle size={19} color="var(--accent-Warm)" />
                <span>Auditoría y Fallos Operativos</span>
              </strong>
              <div
                style={{
                  fontSize: '12px',
                  fontWeight: 700,
                  color: 'var(--accent-Warm)',
                  marginTop: '3px',
                  letterSpacing: '0.06em',
                }}
              >
                CONTROL DE CALIDAD • {monthLabel} {selectedYear}
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', position: 'relative' }}>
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
                {yearsList.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 3 subvistas en pills */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {[
              { id: 'resumenTL', label: 'Resumen TL', icon: BarChart3 },
              { id: 'operadores', label: 'Operadores', icon: Users },
              { id: 'parametros', label: 'Parámetros', icon: BookOpen },
            ].map((sv) => {
              const Icon = sv.icon;
              const isActive = activeSubView === sv.id;
              return (
                <button
                  key={sv.id}
                  type="button"
                  className={`gtl-btn-secondary ${isActive ? 'active' : ''}`}
                  onClick={() => {
                    setActiveSubView(sv.id);
                    if (sv.id !== 'operadores') setSelectedOpCode(null);
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    borderRadius: '999px',
                    padding: '8px 16px',
                  }}
                >
                  <Icon size={15} />
                  <span>{sv.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* ESCALA OFICIAL DE DESCUENTO AL BONO POR ERRORES */}
        <div className="gtl-card" style={{ padding: '12px 16px', marginBottom: '14px' }}>
          <div style={{ fontSize: '13px', fontWeight: 800, marginBottom: '10px', textTransform: 'uppercase' }}>
            ⚠️ Escala de Descuento al Bono — Operadores (Aplica únicamente a errores de Verificación)
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
              gap: '10px',
            }}
          >
            {[
              {
                range: '3 a 5 errores',
                desc: '10% de descuento',
                bg: 'rgba(245, 158, 11, 0.14)',
                border: '#f59e0b',
                accent: '#d97706',
              },
              {
                range: '6 a 10 errores',
                desc: '25% de descuento',
                bg: 'rgba(249, 115, 22, 0.16)',
                border: '#f97316',
                accent: '#ea580c',
              },
              {
                range: '11 a 24 errores',
                desc: '50% de descuento',
                bg: 'rgba(234, 88, 12, 0.20)',
                border: '#ea580c',
                accent: '#c2410c',
              },
              {
                range: '25 o más errores',
                desc: '100% (pérdida total)',
                bg: 'rgba(220, 38, 38, 0.22)',
                border: '#dc2626',
                accent: '#dc2626',
                bold: true,
              },
            ].map((lvl) => (
              <div
                key={lvl.range}
                style={{
                  padding: '8px 12px',
                  borderRadius: '10px',
                  background: lvl.bg,
                  border: `1px solid ${lvl.border}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '2px',
                }}
              >
                <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)' }}>
                  {lvl.range}
                </span>
                <span
                  style={{
                    fontSize: '13px',
                    fontWeight: lvl.bold ? 800 : 700,
                    color: lvl.accent,
                  }}
                >
                  {lvl.desc}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* 4 TARJETAS KPI COMPACTAS (RESPETAN FILTRO ACTIVO) */}
        <div className="gtl-kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
          <div className="gtl-kpi-card" style={{ padding: '12px 14px' }}>
            <div className="gtl-kpi-label">Total Fallos ({displayedKpis.scopeLabel})</div>
            <div className="gtl-kpi-value" style={{ fontSize: '24px', color: 'var(--badge-red-text)' }}>
              {displayedKpis.total}
            </div>
          </div>
          <div className="gtl-kpi-card" style={{ padding: '12px 14px' }}>
            <div className="gtl-kpi-label">Auditoría</div>
            <div className="gtl-kpi-value" style={{ fontSize: '24px', color: '#60A5FA' }}>
              {displayedKpis.auditoria}
            </div>
          </div>
          <div className="gtl-kpi-card" style={{ padding: '12px 14px' }}>
            <div className="gtl-kpi-label">Tipificación</div>
            <div className="gtl-kpi-value" style={{ fontSize: '24px', color: '#FB7185' }}>
              {displayedKpis.tipificacion}
            </div>
          </div>
          <div className="gtl-kpi-card" style={{ padding: '12px 14px' }}>
            <div className="gtl-kpi-label">Verificación</div>
            <div className="gtl-kpi-value" style={{ fontSize: '24px', color: '#FBBF24' }}>
              {displayedKpis.verificacion}
            </div>
          </div>
        </div>

        {/* ===================================================================
            SUBVISTA 1: RESUMEN TL
           =================================================================== */}
        {activeSubView === 'resumenTL' && (
          <>
            <div className="gtl-card">
              <div
                style={{
                  marginBottom: '12px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '8px',
                }}
              >
                <strong style={{ fontSize: '14px', textTransform: 'uppercase' }}>
                  Resumen Mensual por Team Leader ({monthLabel} {selectedYear})
                </strong>
                <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  Haz clic en cualquier encabezado para ordenar o en un TL para ver su equipo
                </span>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table className="gtl-table" style={{ width: '100%', tableLayout: 'auto' }}>
                  <thead>
                    <tr>
                      <th
                        style={{ textAlign: 'left', cursor: 'pointer', width: '24%', minWidth: '170px', padding: '10px 8px' }}
                        onClick={() => handleTlSort('teamLeader')}
                      >
                        Team Leader {renderSortIcon(tlSortField, 'teamLeader', tlSortDir)}
                      </th>
                      <th
                        title="Fallos de Auditoría"
                        style={{ textAlign: 'center', cursor: 'pointer', width: '12.6%', padding: '10px 8px' }}
                        onClick={() => handleTlSort('auditoria')}
                      >
                        Auditoría {renderSortIcon(tlSortField, 'auditoria', tlSortDir)}
                      </th>
                      <th
                        title="Fallos de Tipificación"
                        style={{ textAlign: 'center', cursor: 'pointer', width: '12.6%', padding: '10px 8px' }}
                        onClick={() => handleTlSort('tipificacion')}
                      >
                        Tipif. {renderSortIcon(tlSortField, 'tipificacion', tlSortDir)}
                      </th>
                      <th
                        title="Fallos de Verificación"
                        style={{ textAlign: 'center', cursor: 'pointer', width: '12.6%', padding: '10px 8px' }}
                        onClick={() => handleTlSort('verificacion')}
                      >
                        Verif. {renderSortIcon(tlSortField, 'verificacion', tlSortDir)}
                      </th>
                      <th
                        title="Total de Fallos"
                        style={{ textAlign: 'center', cursor: 'pointer', width: '12.6%', padding: '10px 8px' }}
                        onClick={() => handleTlSort('totalFallos')}
                      >
                        Total {renderSortIcon(tlSortField, 'totalFallos', tlSortDir)}
                      </th>
                      <th
                        title="Total de Operadores"
                        style={{ textAlign: 'center', cursor: 'pointer', width: '12.6%', padding: '10px 8px' }}
                        onClick={() => handleTlSort('totalOperadores')}
                      >
                        Ops {renderSortIcon(tlSortField, 'totalOperadores', tlSortDir)}
                      </th>
                      <th
                        title="% de Descuento"
                        style={{ textAlign: 'center', cursor: 'pointer', width: '12.6%', padding: '10px 8px' }}
                        onClick={() => handleTlSort('descuentoPct')}
                      >
                        Desc. % {renderSortIcon(tlSortField, 'descuentoPct', tlSortDir)}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {resumenTLData.map((row) => (
                      <tr
                        key={row.teamLeader}
                        className="clickable-row"
                        onClick={() => navigateToTlOperators(row.teamLeader)}
                      >
                        <td
                          style={{
                            textAlign: 'left',
                            fontWeight: 700,
                            padding: '10px 8px',
                            width: '24%',
                            minWidth: '170px',
                            textDecoration: 'underline',
                            textDecorationColor: 'var(--accent-Warm)',
                            textUnderlineOffset: '3px',
                          }}
                        >
                          {row.teamLeader}
                        </td>
                        <td style={{ textAlign: 'center', padding: '10px 8px', width: '12.6%' }}>{row.auditoria}</td>
                        <td style={{ textAlign: 'center', padding: '10px 8px', width: '12.6%' }}>{row.tipificacion}</td>
                        <td style={{ textAlign: 'center', padding: '10px 8px', width: '12.6%' }}>{row.verificacion}</td>
                        <td style={{ textAlign: 'center', padding: '10px 8px', width: '12.6%', fontWeight: 800, color: 'var(--badge-red-text)' }}>
                          {row.totalFallos}
                        </td>
                        <td style={{ textAlign: 'center', padding: '10px 8px', width: '12.6%', fontWeight: 700 }}>{row.totalOperadores}</td>
                        <td style={{ textAlign: 'center', padding: '10px 8px', width: '12.6%' }}>
                          <span className={`gtl-badge ${getDiscountBadgeClass(row.descuentoPct)}`}>
                            {row.descuentoPct}%
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td style={{ textAlign: 'left', padding: '10px 8px', width: '24%', minWidth: '170px' }}>
                        TOTAL ({resumenTLData.length} TLs)
                      </td>
                      <td style={{ textAlign: 'center', padding: '10px 8px', width: '12.6%' }}>{resumenTLTotals.auditoria}</td>
                      <td style={{ textAlign: 'center', padding: '10px 8px', width: '12.6%' }}>{resumenTLTotals.tipificacion}</td>
                      <td style={{ textAlign: 'center', padding: '10px 8px', width: '12.6%' }}>{resumenTLTotals.verificacion}</td>
                      <td style={{ textAlign: 'center', padding: '10px 8px', width: '12.6%', color: 'var(--badge-red-text)' }}>
                        {resumenTLTotals.totalFallos}
                      </td>
                      <td style={{ textAlign: 'center', padding: '10px 8px', width: '12.6%' }}>{resumenTLTotals.totalOperadores}</td>
                      <td style={{ textAlign: 'center', padding: '10px 8px', width: '12.6%' }}>-</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Gráfico Comparativo Recharts con barras cliqueables */}
            {resumenTLData.length > 0 && (
              <div className="gtl-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '14px' }}>
                  <strong style={{ fontSize: '14px', textTransform: 'uppercase' }}>
                    Comparativa de Fallos Totales por Team Leader
                  </strong>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                    Haz clic en cualquier barra para ver los operadores de ese TL
                  </span>
                </div>
                <div style={{ width: '100%', height: `${barChartHeight}px` }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={resumenTLData}
                      layout="vertical"
                      margin={{ top: 8, right: 24, left: 16, bottom: 8 }}
                      onClick={(state) => {
                        const tl = state?.activePayload?.[0]?.payload?.teamLeader;
                        if (tl) navigateToTlOperators(tl);
                      }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        horizontal={true}
                        vertical={false}
                        stroke="rgba(148, 163, 184, 0.14)"
                      />
                      <XAxis type="number" axisLine={false} tickLine={false} stroke="#94A3B8" fontSize={12} />
                      <YAxis
                        type="category"
                        dataKey="teamLeader"
                        width={150}
                        axisLine={false}
                        tickLine={false}
                        stroke="#94A3B8"
                        fontSize={12}
                      />
                      <Tooltip contentStyle={GLASS_TOOLTIP_STYLE} cursor={{ fill: 'rgba(6, 182, 212, 0.08)' }} />
                      <Legend />
                      <Bar
                        dataKey="auditoria"
                        name="Auditoría"
                        stackId="a"
                        fill="#3B82F6"
                        radius={[4, 0, 0, 4]}
                        style={{ cursor: 'pointer' }}
                        onClick={(d) => navigateToTlOperators(d?.teamLeader || d?.payload?.teamLeader)}
                      />
                      <Bar
                        dataKey="tipificacion"
                        name="Tipificación"
                        stackId="a"
                        fill="#F43F5E"
                        radius={[0, 0, 0, 0]}
                        style={{ cursor: 'pointer' }}
                        onClick={(d) => navigateToTlOperators(d?.teamLeader || d?.payload?.teamLeader)}
                      />
                      <Bar
                        dataKey="verificacion"
                        name="Verificación"
                        stackId="a"
                        fill="#F59E0B"
                        radius={[0, 6, 6, 0]}
                        style={{ cursor: 'pointer' }}
                        onClick={(d) => navigateToTlOperators(d?.teamLeader || d?.payload?.teamLeader)}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </>
        )}

        {/* ===================================================================
            SUBVISTA 2: OPERADORES
           =================================================================== */}
        {activeSubView === 'operadores' && (
          <>
            {/* Barra superior libre de selección */}
            <div className="gtl-card">
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '10px',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <Crown size={16} color="var(--accent-Warm)" />
                  <select
                    className="gtl-select"
                    style={{ width: 'auto', minWidth: '220px', fontWeight: 700 }}
                    value={selectedTL}
                    onChange={(e) => {
                      setSelectedTL(e.target.value);
                      setSelectedOpCode(null);
                    }}
                  >
                    <option value="Todos">Todos los Team Leaders</option>
                    {teamLeadersList.map((tl) => (
                      <option key={tl} value={tl}>
                        {tl}
                      </option>
                    ))}
                  </select>

                  <select
                    className="gtl-select"
                    style={{ width: 'auto', fontWeight: 700 }}
                    value={selectedMonth}
                    onChange={(e) => {
                      setSelectedMonth(Number(e.target.value));
                      setSelectedOpCode(null);
                    }}
                    title="Cambiar mes"
                  >
                    {MONTHS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>

                  {selectedTL !== 'Todos' && (
                    <button
                      type="button"
                      className="gtl-btn-secondary"
                      onClick={() => {
                        setSelectedTL('Todos');
                        setSelectedOpCode(null);
                      }}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                    >
                      <X size={13} />
                      <span>Ver todos</span>
                    </button>
                  )}
                </div>

                <div className="gtl-input-icon-wrap" style={{ minWidth: '230px', flex: '0 1 320px' }}>
                  <Search size={14} className="gtl-input-icon" />
                  <input
                    type="text"
                    className="gtl-input gtl-input-with-icon"
                    placeholder="Buscar operador o PEROP1AM..."
                    value={opSearchQuery}
                    onChange={(e) => setOpSearchQuery(e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* Layout 2 bloques: Ranking + Donut ejecutivo */}
            <div className="gtl-errores-split-grid">
              <div className="gtl-card" style={{ marginBottom: 0 }}>
                <strong style={{ display: 'block', fontSize: '14px', textTransform: 'uppercase', marginBottom: '12px' }}>
                  Ranking de Operadores ({operatorRanking.length})
                </strong>
                <div className="gtl-table-scroll-20" style={{ maxHeight: '380px' }}>
                  <table className="gtl-table" style={{ minWidth: '500px' }}>
                    <thead>
                      <tr>
                        <th
                          style={{ textAlign: 'left', cursor: 'pointer' }}
                          onClick={() => handleOpSort('operador')}
                        >
                          Operador {renderSortIcon(opSortField, 'operador', opSortDir)}
                        </th>
                        <th
                          style={{ textAlign: 'center', cursor: 'pointer' }}
                          onClick={() => handleOpSort('usuario')}
                        >
                          Código {renderSortIcon(opSortField, 'usuario', opSortDir)}
                        </th>
                        <th
                          style={{ textAlign: 'center', cursor: 'pointer' }}
                          onClick={() => handleOpSort('auditoria')}
                        >
                          Aud. {renderSortIcon(opSortField, 'auditoria', opSortDir)}
                        </th>
                        <th
                          style={{ textAlign: 'center', cursor: 'pointer' }}
                          onClick={() => handleOpSort('tipificacion')}
                        >
                          Tipif. {renderSortIcon(opSortField, 'tipificacion', opSortDir)}
                        </th>
                        <th
                          style={{ textAlign: 'center', cursor: 'pointer' }}
                          onClick={() => handleOpSort('verificacion')}
                        >
                          Verif. {renderSortIcon(opSortField, 'verificacion', opSortDir)}
                        </th>
                        <th
                          style={{ textAlign: 'center', cursor: 'pointer' }}
                          onClick={() => handleOpSort('totalFallos')}
                        >
                          Total {renderSortIcon(opSortField, 'totalFallos', opSortDir)}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {operatorRanking.map((op) => {
                        const isSelected = selectedOpCode === op.usuario;
                        return (
                          <tr
                            key={op.usuario}
                            className="clickable-row"
                            onClick={() => {
                              setSelectedOpCode(op.usuario);
                              setOpCategoryTab('all');
                            }}
                            style={
                              isSelected
                                ? {
                                    background: 'rgba(6, 182, 212, 0.14)',
                                    boxShadow: 'inset 3px 0 0 var(--accent-Warm)',
                                  }
                                : undefined
                            }
                          >
                            <td
                              style={{
                                textAlign: 'left',
                                fontWeight: 700,
                                textDecoration: 'underline',
                                textDecorationColor: 'var(--accent-Warm)',
                              }}
                            >
                              {op.operador}
                            </td>
                            <td style={{ textAlign: 'center', fontFamily: 'monospace', fontSize: '11px' }}>
                              {op.usuario}
                            </td>
                            <td style={{ textAlign: 'center' }}>{op.auditoria}</td>
                            <td style={{ textAlign: 'center' }}>{op.tipificacion}</td>
                            <td style={{ textAlign: 'center' }}>{op.verificacion}</td>
                            <td style={{ textAlign: 'center' }}>
                              {(() => {
                                const bonusDiscount = getBonusDiscount(op.verificacion);
                                return (
                                  <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: '3px' }}>
                                    <span
                                      className={`gtl-badge ${
                                        op.totalFallos > 5
                                          ? 'gtl-badge-red'
                                          : op.totalFallos > 0
                                          ? 'gtl-badge-amber'
                                          : 'gtl-badge-green'
                                      }`}
                                    >
                                      {op.totalFallos}
                                    </span>
                                    {bonusDiscount && (
                                      <span
                                        title={`Basado en ${op.verificacion} errores de Verificación (Auditoría y Tipificación no descuentan al operador)`}
                                        style={{
                                          fontSize: '10px',
                                          fontWeight: 800,
                                          padding: '1px 6px',
                                          borderRadius: '999px',
                                          background: bonusDiscount.bg,
                                          color: bonusDiscount.color,
                                          whiteSpace: 'nowrap',
                                        }}
                                      >
                                        {bonusDiscount.label}
                                      </span>
                                    )}
                                  </div>
                                );
                              })()}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="gtl-card" style={{ marginBottom: 0, display: 'flex', flexDirection: 'column' }}>
                <strong style={{ display: 'block', fontSize: '14px', textTransform: 'uppercase', marginBottom: '12px' }}>
                  Distribución de Errores del Equipo
                </strong>
                {donutData.length === 0 ? (
                  <div
                    style={{
                      flex: 1,
                      minHeight: '280px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'var(--text-secondary)',
                      fontSize: '13px',
                    }}
                  >
                    Sin errores registrados para este filtro en {monthLabel}.
                  </div>
                ) : (
                  <div className="gtl-donut-layout" style={{ flex: 1, alignItems: 'center' }}>
                    {/* Donut sin etiquetas externas + total centrado */}
                    <div style={{ position: 'relative', width: '210px', height: '240px', flexShrink: 0, margin: '0 auto' }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={donutData}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius={64}
                            outerRadius={92}
                            paddingAngle={3}
                            label={false}
                            labelLine={false}
                            onMouseEnter={(_, idx) => setHoveredDonutIdx(idx)}
                            onMouseLeave={() => setHoveredDonutIdx(null)}
                          >
                            {donutData.map((_, idx) => (
                              <Cell
                                key={`cell_${idx}`}
                                fill={DONUT_COLORS[idx % DONUT_COLORS.length]}
                                opacity={
                                  hoveredDonutIdx === null || hoveredDonutIdx === idx ? 1 : 0.4
                                }
                                style={{ cursor: 'pointer', transition: 'opacity 0.15s ease' }}
                              />
                            ))}
                          </Pie>
                          <Tooltip contentStyle={GLASS_TOOLTIP_STYLE} />
                        </PieChart>
                      </ResponsiveContainer>

                      <div
                        style={{
                          position: 'absolute',
                          inset: 0,
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          pointerEvents: 'none',
                        }}
                      >
                        <span style={{ fontSize: '28px', fontWeight: 800, lineHeight: 1.1, color: 'var(--text-primary)' }}>
                          {donutTotal}
                        </span>
                        <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.08em' }}>
                          FALLOS
                        </span>
                      </div>
                    </div>

                    {/* Leyenda vertical limpia y ordenada */}
                    <div
                      className="gtl-donut-legend"
                      style={{ maxHeight: '320px', overflowY: 'auto', paddingRight: '6px' }}
                    >
                      {donutData.map((item, idx) => (
                        <div
                          key={item.usuario || item.name}
                          className={`gtl-donut-legend-item ${hoveredDonutIdx === idx ? 'active' : ''}`}
                          style={{ padding: '4px 6px' }}
                          onMouseEnter={() => setHoveredDonutIdx(idx)}
                          onMouseLeave={() => setHoveredDonutIdx(null)}
                          onClick={() => {
                            if (item.usuario) {
                              setSelectedOpCode(item.usuario);
                              setOpCategoryTab('all');
                            }
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                            <span
                              style={{
                                width: '10px',
                                height: '10px',
                                borderRadius: '50%',
                                background: DONUT_COLORS[idx % DONUT_COLORS.length],
                                flexShrink: 0,
                              }}
                            />
                            <span
                              title={item.name}
                              style={{
                                fontWeight: 600,
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {item.name}
                            </span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, fontFamily: 'monospace' }}>
                            <strong style={{ color: 'var(--text-primary)' }}>{item.value}</strong>
                            <span style={{ color: 'var(--text-muted)', minWidth: '38px', textAlign: 'right' }}>
                              {item.pct.toFixed(0)}%
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Panel de Detalle del Operador Seleccionado */}
            {selectedOpDetail && (
              <div className="gtl-card" style={{ borderColor: 'var(--accent-Warm)' }}>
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
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                    <ShieldAlert size={22} color="var(--accent-Warm)" />
                    <div>
                      <div style={{ fontSize: '16px', fontWeight: 800 }}>
                        {selectedOpDetail.operador}{' '}
                        <span style={{ fontFamily: 'monospace', fontSize: '13px', color: 'var(--accent-Warm)' }}>
                          ({selectedOpDetail.usuario})
                        </span>
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--badge-red-text)', fontWeight: 700 }}>
                        {selectedOpDetail.totalFallos} fallos registrados en {monthLabel} {selectedYear}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {onOpenOperatorProfile && (
                      <button
                        type="button"
                        className="gtl-btn-primary"
                        onClick={() => onOpenOperatorProfile(selectedOpDetail.usuario)}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                      >
                        <UserCircle size={15} />
                        <span>Ver Perfil</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="gtl-btn-secondary"
                      onClick={() => setSelectedOpCode(null)}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                    >
                      <X size={14} />
                      <span>Cerrar</span>
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
                  {[
                    { id: 'all', label: `Todos (${selectedOpDetail.orders.length})` },
                    { id: 'gestion', label: `Auditoría (${selectedOpDetail.auditoria})` },
                    { id: 'tipificacion', label: `Tipificación (${selectedOpDetail.tipificacion})` },
                    { id: 'verificacion', label: `Verificación (${selectedOpDetail.verificacion})` },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      className={`gtl-btn-secondary ${opCategoryTab === tab.id ? 'active' : ''}`}
                      onClick={() => setOpCategoryTab(tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="gtl-desktop-error-table">
                  <div className="gtl-table-scroll-20">
                    <table className="gtl-table">
                      <thead>
                        <tr>
                          <th style={{ textAlign: 'center' }}>Fecha</th>
                          <th style={{ textAlign: 'center' }}>ID / Index</th>
                          <th style={{ textAlign: 'center' }}>Tipo / Substatus</th>
                          <th style={{ textAlign: 'left' }}>Detalle / Explicación / Comentario</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedOpDetail.orders.filter(
                          (o) => opCategoryTab === 'all' || o.categoria === opCategoryTab
                        ).length === 0 ? (
                          <tr>
                            <td colSpan={4} style={{ textAlign: 'center', padding: '20px', color: 'var(--text-secondary)' }}>
                              Sin fallos en esta categoría.
                            </td>
                          </tr>
                        ) : (
                          selectedOpDetail.orders
                            .filter((o) => opCategoryTab === 'all' || o.categoria === opCategoryTab)
                            .map((ord) => (
                              <tr key={ord.id}>
                                <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>{ord.formattedDate || ord.fecha}</td>
                                <td style={{ textAlign: 'center' }}>
                                  <OrderIdButton orderId={ord.orderId} userRole={userRole} />
                                </td>
                                <td style={{ textAlign: 'center' }}>
                                  <span
                                    className={`gtl-badge ${
                                      ord.isError ? 'gtl-badge-red' : 'gtl-badge-green'
                                    }`}
                                  >
                                    {ord.categoriaLabel}
                                  </span>
                                  {ord.detalleFallo && (
                                    <div style={{ fontSize: '11px', fontWeight: 700, marginTop: '4px' }}>
                                      {ord.detalleFallo}
                                    </div>
                                  )}
                                </td>
                                <td style={{ textAlign: 'left', lineHeight: 1.5, color: 'var(--text-secondary)' }}>
                                  {ord.explicacion || ord.detalleFallo || '-'}
                                </td>
                              </tr>
                            ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <ResponsiveErrorCards
                  items={selectedOpDetail.orders.filter(
                    (o) => opCategoryTab === 'all' || o.categoria === opCategoryTab
                  )}
                  userRole={userRole}
                  emptyMessage="Sin fallos en esta categoría."
                />
              </div>
            )}
          </>
        )}

        {/* ===================================================================
            SUBVISTA 3: PARÁMETROS (DISEÑO MODERNO EN TARJETAS)
           =================================================================== */}
        {activeSubView === 'parametros' && (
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
                <strong
                  style={{
                    fontSize: '14px',
                    textTransform: 'uppercase',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                >
                  <ClipboardList size={16} color="var(--accent-Warm)" />
                  <span>Manual de Parámetros de Auditoría</span>
                </strong>

                <div className="gtl-input-icon-wrap" style={{ minWidth: '240px', flex: '0 1 360px' }}>
                  <Search size={14} className="gtl-input-icon" />
                  <input
                    type="text"
                    className="gtl-input gtl-input-with-icon"
                    placeholder="Buscar por etapa, detalle o explicación..."
                    value={paramSearch}
                    onChange={(e) => setParamSearch(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {gestionCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`gtl-btn-secondary ${paramGestionFilter === cat ? 'active' : ''}`}
                    onClick={() => setParamGestionFilter(cat)}
                    style={{ borderRadius: '999px', padding: '6px 14px' }}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {groupedParametros.length === 0 ? (
              <div className="gtl-card" style={{ textAlign: 'center', color: 'var(--text-secondary)', padding: '32px' }}>
                No se encontraron parámetros con el filtro actual.
              </div>
            ) : (
              groupedParametros.map(([gestionName, items]) => (
                <div key={gestionName} className="gtl-card">
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: '14px',
                      paddingBottom: '10px',
                      borderBottom: '1px solid var(--border-color)',
                    }}
                  >
                    <strong style={{ fontSize: '15px', color: 'var(--accent-Warm)', letterSpacing: '0.03em' }}>
                      {gestionName}
                    </strong>
                    <span className="gtl-pill" style={{ fontSize: '11px', padding: '3px 10px' }}>
                      {items.length} reglas
                    </span>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                      gap: '14px',
                    }}
                  >
                    {items.map((p) => {
                      const etapaStyle = getEtapaStyle(p.etapa);
                      return (
                        <div
                          key={p.id}
                          style={{
                            background: 'var(--bg-elevated)',
                            border: '1px solid var(--border-color)',
                            borderRadius: '10px',
                            padding: '14px 16px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '8px',
                          }}
                        >
                          <div>
                            <span
                              className="gtl-badge"
                              style={{
                                background: etapaStyle.bg,
                                color: etapaStyle.color,
                                fontSize: '10px',
                                letterSpacing: '0.05em',
                                textTransform: 'uppercase',
                              }}
                            >
                              {p.etapa}
                            </span>
                          </div>
                          <div style={{ fontWeight: 800, fontSize: '13px', color: 'var(--text-primary)' }}>
                            {p.detalleFallo}
                          </div>
                          <p
                            style={{
                              margin: 0,
                              fontSize: '12px',
                              lineHeight: 1.6,
                              color: 'var(--text-secondary)',
                            }}
                          >
                            {p.explicacionFallo}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </>
        )}
      </div>
    </div>
  );
}
