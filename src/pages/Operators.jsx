import { useState, useMemo } from 'react';
import OperatorOrdersView from '../components/OperatorOrdersView';

const COUNTRY_FLAGS = {
  CHILE: '🇨🇱',
  COLOMBIA: '🇨🇴',
  'COSTA RICA': '🇨🇷',
  ECUADOR: '🇪🇨',
  MEXICO: '🇲🇽',
  PSMEXICO: '🇲🇽',
  PARAGUAY: '🇵🇾',
  PERU: '🇵🇪',
  URUGUAY: '🇺🇾',
};

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function getFlag(countryName) {
  const clean = String(countryName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  return COUNTRY_FLAGS[clean] || '🌎';
}

export default function Operators({
  enrichedRecords,
  selectedOperatorCode,
  setSelectedOperatorCode,
  userRole = 'admin',
  onReportOrder,
}) {
  // Estados de filtros y ordenamiento de la vista general de Operadores
  const [selectedCountry, setSelectedCountry] = useState('Todos los países');
  const [selectedTLFilter, setSelectedTLFilter] = useState('Todos los Team Leaders');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState('ventas');
  const [sortOrder, setSortOrder] = useState('desc');

  const handleSortClick = (field) => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortField(field);
      setSortOrder(field === 'operador' || field === 'teamLeader' ? 'asc' : 'desc');
    }
  };

  // Listas desplegables
  const countriesList = useMemo(() => {
    const unique = new Set(enrichedRecords.map((r) => r.country).filter(Boolean));
    return ['Todos los países', ...Array.from(unique)];
  }, [enrichedRecords]);

  const teamLeadersList = useMemo(() => {
    const unique = new Set(enrichedRecords.map((r) => r.teamLeader).filter(Boolean));
    return ['Todos los Team Leaders', ...Array.from(unique)];
  }, [enrichedRecords]);

  // Filtrar registros según selectores y búsqueda
  const filteredRecords = useMemo(() => {
    const q = normalizeText(searchQuery);
    return enrichedRecords.filter((rec) => {
      if (selectedCountry !== 'Todos los países' && rec.country !== selectedCountry) {
        return false;
      }
      if (
        selectedTLFilter !== 'Todos los Team Leaders' &&
        rec.teamLeader !== selectedTLFilter
      ) {
        return false;
      }
      if (q) {
        const matchUser = normalizeText(rec.usuario).includes(q);
        const matchOp = normalizeText(rec.operador).includes(q);
        const matchTL = normalizeText(rec.teamLeader).includes(q);
        const matchCountry = normalizeText(rec.country).includes(q);
        return matchUser || matchOp || matchTL || matchCountry;
      }
      return true;
    });
  }, [enrichedRecords, selectedCountry, selectedTLFilter, searchQuery]);

  // Agrupación por Operador (con Check = 0 si ventas === 0 y todos los países que toca)
  const operatorStats = useMemo(() => {
    const map = new Map();

    filteredRecords.forEach((rec) => {
      if (!map.has(rec.usuario)) {
        map.set(rec.usuario, {
          teamLeader: rec.teamLeader,
          operador: rec.operador,
          usuario: rec.usuario,
          country: rec.country,
          countriesSet: new Set(),
          leads: 0,
          ventas: 0,
          rechazos: 0,
          trash: 0,
          pending: 0,
          sumApprovedUsd: 0,
        });
      }
      const item = map.get(rec.usuario);
      if (rec.country) {
        item.countriesSet.add(rec.country);
      }
      item.leads += 1;

      if (rec.category === 'approve') {
        item.ventas += 1;
        item.sumApprovedUsd += rec.priceUsd;
      } else if (rec.category === 'reject') {
        item.rechazos += 1;
      } else if (rec.category === 'trash') {
        item.trash += 1;
      } else {
        item.pending += 1;
      }
    });

    const list = Array.from(map.values()).map((item) => {
      const checkUsd = item.ventas > 0 ? item.sumApprovedUsd / item.ventas : 0;
      const approvalPct = item.leads > 0 ? (item.ventas / item.leads) * 100 : 0;
      const rejectPct = item.leads > 0 ? (item.rechazos / item.leads) * 100 : 0;
      const trashPct = item.leads > 0 ? (item.trash / item.leads) * 100 : 0;
      const countries = Array.from(item.countriesSet);

      return {
        ...item,
        countries,
        countriesDisplay: countries.join(', '),
        checkUsd,
        approvalPct,
        rejectPct,
        trashPct,
      };
    });

    return [...list].sort((a, b) => {
      const valA = a[sortField];
      const valB = b[sortField];
      if (typeof valA === 'string' || typeof valB === 'string') {
        const cmp = String(valA || '').localeCompare(String(valB || ''), 'es', {
          sensitivity: 'base',
        });
        return sortOrder === 'asc' ? cmp : -cmp;
      }
      const numA = Number(valA) || 0;
      const numB = Number(valB) || 0;
      if (numA === numB) return (b.ventas || 0) - (a.ventas || 0);
      return sortOrder === 'asc' ? numA - numB : numB - numA;
    });
  }, [filteredRecords, sortField, sortOrder]);

  // Totales de las tarjetas superiores de esta vista
  const viewTotals = useMemo(() => {
    let leads = 0;
    let ventas = 0;
    let rechazos = 0;
    let trash = 0;
    let pending = 0;
    let sumApprovedUsd = 0;
    const opsSet = new Set();
    const tlSet = new Set();

    filteredRecords.forEach((r) => {
      leads += 1;
      opsSet.add(r.usuario);
      if (r.teamLeader !== 'Sin asignar') tlSet.add(r.teamLeader);

      if (r.category === 'approve') {
        ventas += 1;
        sumApprovedUsd += r.priceUsd;
      } else if (r.category === 'reject') {
        rechazos += 1;
      } else if (r.category === 'trash') {
        trash += 1;
      } else {
        pending += 1;
      }
    });

    const checkUsd = ventas > 0 ? sumApprovedUsd / ventas : 0;
    const approvalPct = leads > 0 ? (ventas / leads) * 100 : 0;
    const rejectPct = leads > 0 ? (rechazos / leads) * 100 : 0;
    const trashPct = leads > 0 ? (trash / leads) * 100 : 0;

    return {
      leads,
      ventas,
      rechazos,
      trash,
      pending,
      checkUsd,
      approvalPct,
      rejectPct,
      trashPct,
      operadores: opsSet.size,
      teamLeaders: tlSet.size,
    };
  }, [filteredRecords]);

  // Datos para los gráficos inferiores
  const chartItems = useMemo(() => operatorStats.slice(0, 20), [operatorStats]);
  const maxLeadsInChart = useMemo(
    () => Math.max(...chartItems.map((i) => i.leads || 1), 1),
    [chartItems]
  );
  const maxCheckInChart = useMemo(
    () => Math.max(...chartItems.map((i) => i.checkUsd || 1), 100),
    [chartItems]
  );

  // Detalle cuando se selecciona un operador (Drill-down)
  const activeOperatorDetail = useMemo(() => {
    if (!selectedOperatorCode) return null;
    const stats = operatorStats.find((o) => o.usuario === selectedOperatorCode);
    const records = enrichedRecords.filter((r) => r.usuario === selectedOperatorCode);
    return { stats, records };
  }, [selectedOperatorCode, operatorStats, enrichedRecords]);

  // ====================================================================
  // RENDERIZADO 1: VISTA DRILL-DOWN DE UN OPERADOR ESPECÍFICO
  // ====================================================================
  if (selectedOperatorCode && activeOperatorDetail?.stats) {
    return (
      <OperatorOrdersView
        operatorCode={selectedOperatorCode}
        stats={activeOperatorDetail.stats}
        records={activeOperatorDetail.records}
        userRole={userRole}
        onBack={() => setSelectedOperatorCode(null)}
        backLabel="← Volver a la Tabla General de Operadores"
        onReportOrder={onReportOrder}
      />
    );
  }

  // ====================================================================
  // RENDERIZADO 2: VISTA GENERAL DE OPERADORES (SIN COLUMNA DE FECHA)
  // ====================================================================
  return (
    <>
      {/* 1. TARJETAS DE INDICADORES CLAVE (KPIs) */}
      <div className="gtl-kpi-grid">
        <div className="gtl-kpi-card">
          <div className="gtl-kpi-label">Total Leads</div>
          <div className="gtl-kpi-value">{viewTotals.leads}</div>
          <div className="gtl-kpi-sub">
            {viewTotals.operadores} operadores | {viewTotals.teamLeaders} TLs
          </div>
        </div>

        <div className="gtl-kpi-card">
          <div className="gtl-kpi-label">Ventas (Approve)</div>
          <div className="gtl-kpi-value" style={{ color: 'var(--badge-green-text)' }}>
            {viewTotals.ventas}
          </div>
          <div className="gtl-kpi-sub">
            {viewTotals.approvalPct.toFixed(1)}% de conversión
          </div>
        </div>

        <div className="gtl-kpi-card">
          <div className="gtl-kpi-label">Rechazos (Reject)</div>
          <div className="gtl-kpi-value" style={{ color: 'var(--badge-red-text)' }}>
            {viewTotals.rechazos}
          </div>
          <div className="gtl-kpi-sub">
            {viewTotals.rejectPct.toFixed(1)}% del total
          </div>
        </div>

        <div className="gtl-kpi-card">
          <div className="gtl-kpi-label">Trash / Basura</div>
          <div className="gtl-kpi-value" style={{ color: 'var(--badge-amber-text)' }}>
            {viewTotals.trash}
          </div>
          <div className="gtl-kpi-sub">
            {viewTotals.trashPct.toFixed(1)}% del total
          </div>
        </div>

        <div className="gtl-kpi-card">
          <div className="gtl-kpi-label">Check Promedio (USD)</div>
          <div className="gtl-kpi-value" style={{ color: 'var(--accent-Warm)' }}>
            ${viewTotals.checkUsd.toFixed(2)}
          </div>
          <div className="gtl-kpi-sub">Ticket promedio en dólares</div>
        </div>
      </div>

      {/* 2. FILTROS, ORDENAMIENTO Y TABLA DE OPERADORES */}
      <div className="gtl-card">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px', marginBottom: '14px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-secondary)', marginBottom: '4px', fontWeight: 700 }}>
              CAMPAÑA / PAÍS
            </label>
            <select
              className="gtl-select"
              value={selectedCountry}
              onChange={(e) => setSelectedCountry(e.target.value)}
            >
              {countriesList.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-secondary)', marginBottom: '4px', fontWeight: 700 }}>
              FILTRAR POR TEAM LEADER
            </label>
            <select
              className="gtl-select"
              value={selectedTLFilter}
              onChange={(e) => setSelectedTLFilter(e.target.value)}
            >
              {teamLeadersList.map((tl) => (
                <option key={tl} value={tl}>
                  {tl}
                </option>
              ))}
            </select>
          </div>

          <div style={{ gridColumn: 'span 2' }}>
            <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-secondary)', marginBottom: '4px', fontWeight: 700 }}>
              BUSCAR OPERADOR, USUARIO (PEROP1AM-...) O TEAM LEADER
            </label>
            <input
              type="text"
              className="gtl-input"
              placeholder="Escribe un nombre, código de usuario o Team Leader..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '8px',
            padding: '10px 12px',
            background: 'var(--bg-elevated)',
            borderRadius: '8px',
            marginBottom: '14px',
          }}
        >
          <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', marginRight: '4px' }}>
            Ordenar por:
          </span>

          <button
            className={`gtl-btn-secondary ${sortField === 'ventas' ? 'active' : ''}`}
            onClick={() => handleSortClick('ventas')}
          >
            Ventas (Approve) {sortField === 'ventas' ? (sortOrder === 'desc' ? '↓ Mayor a menor' : '↑ Menor a mayor') : ''}
          </button>

          <button
            className={`gtl-btn-secondary ${sortField === 'checkUsd' ? 'active' : ''}`}
            onClick={() => handleSortClick('checkUsd')}
          >
            Check (USD) {sortField === 'checkUsd' ? (sortOrder === 'desc' ? '↓ Mayor a menor' : '↑ Menor a mayor') : ''}
          </button>

          <button
            className={`gtl-btn-secondary ${sortField === 'operador' ? 'active' : ''}`}
            onClick={() => handleSortClick('operador')}
          >
            Nombre (A-Z) {sortField === 'operador' ? (sortOrder === 'asc' ? '↑ A-Z' : '↓ Z-A') : ''}
          </button>

          <button
            className={`gtl-btn-secondary ${sortField === 'teamLeader' ? 'active' : ''}`}
            onClick={() => handleSortClick('teamLeader')}
          >
            Team Leader (A-Z) {sortField === 'teamLeader' ? (sortOrder === 'asc' ? '↑ A-Z' : '↓ Z-A') : ''}
          </button>

          <button
            className={`gtl-btn-secondary ${sortField === 'rechazos' ? 'active' : ''}`}
            onClick={() => handleSortClick('rechazos')}
          >
            Rechazos {sortField === 'rechazos' ? (sortOrder === 'desc' ? '↓' : '↑') : ''}
          </button>

          <button
            className={`gtl-btn-secondary ${sortField === 'trash' ? 'active' : ''}`}
            onClick={() => handleSortClick('trash')}
          >
            Trash {sortField === 'trash' ? (sortOrder === 'desc' ? '↓' : '↑') : ''}
          </button>

          <span style={{ marginLeft: 'auto', fontSize: '12px', color: 'var(--text-muted)' }}>
            💡 Haz clic en cualquier operador para ver su detalle individual
          </span>
        </div>

        <div className="gtl-table-scroll-20">
          <table className="gtl-table">
            <thead>
              <tr>
                <th style={{ textAlign: 'center' }}>Team Leader</th>
                <th style={{ textAlign: 'center' }}>Operador</th>
                <th style={{ textAlign: 'center' }}>Usuario</th>
                <th style={{ textAlign: 'center' }}>País</th>
                <th style={{ textAlign: 'center' }}>Leads</th>
                <th style={{ textAlign: 'center' }}>Approve (Ventas)</th>
                <th style={{ textAlign: 'center' }}>% Aprob.</th>
                <th style={{ textAlign: 'center' }}>Reject (Rechazos)</th>
                <th style={{ textAlign: 'center' }}>Trash</th>
                <th style={{ textAlign: 'center' }}>Check (USD)</th>
              </tr>
            </thead>
            <tbody>
              {operatorStats.map((row) => (
                <tr
                  key={row.usuario}
                  className="clickable-row"
                  onClick={() => {
                    setSelectedOperatorCode(row.usuario);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                >
                  <td
                    style={{
                      fontWeight: 700,
                      textAlign: 'center',
                      color: row.teamLeader === 'Sin asignar' ? 'var(--badge-red-text)' : 'var(--text-primary)',
                    }}
                  >
                    {row.teamLeader}
                  </td>
                  <td
                    style={{
                      fontWeight: 700,
                      textAlign: 'center',
                      textDecoration: 'underline',
                      textDecorationColor: 'var(--accent-Warm)',
                    }}
                  >
                    {row.operador}
                  </td>
                  <td
                    style={{
                      fontFamily: 'monospace',
                      fontSize: '12px',
                      textAlign: 'center',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {row.usuario}
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <div style={{ display: 'inline-flex', flexWrap: 'wrap', justifyContent: 'center', gap: '4px', alignItems: 'center' }}>
                      {(row.countries && row.countries.length > 0 ? row.countries : [row.country]).map((c) => (
                        <span
                          key={c}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            background: 'var(--bg-elevated)',
                            border: '1px solid var(--border-color)',
                            padding: '2px 7px',
                            borderRadius: '6px',
                            fontSize: '11px',
                            fontWeight: 600,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {getFlag(c)} {c}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td style={{ fontWeight: 600, textAlign: 'center' }}>{row.leads}</td>
                  <td style={{ textAlign: 'center' }}>
                    <span className="gtl-badge gtl-badge-green">{row.ventas}</span>
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <span
                      className={`gtl-badge ${
                        row.approvalPct >= 30
                          ? 'gtl-badge-green'
                          : row.approvalPct >= 15
                          ? 'gtl-badge-amber'
                          : 'gtl-badge-red'
                      }`}
                    >
                      {row.approvalPct.toFixed(1)}%
                    </span>
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    {row.rechazos > 0 ? (
                      <span className="gtl-badge gtl-badge-red">
                        {row.rechazos} ({row.rejectPct.toFixed(0)}%)
                      </span>
                    ) : (
                      <span style={{ color: 'var(--text-muted)' }}>0 (0%)</span>
                    )}
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    {row.trash > 0 ? (
                      <span className="gtl-badge gtl-badge-amber">
                        {row.trash} ({row.trashPct.toFixed(0)}%)
                      </span>
                    ) : (
                      <span style={{ color: 'var(--text-muted)' }}>0 (0%)</span>
                    )}
                  </td>
                  <td className="gtl-check-cell" style={{ textAlign: 'center' }}>
                    ${row.checkUsd.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={4} style={{ textAlign: 'center' }}>
                  GRAND TOTAL ({operatorStats.length} Operadores)
                </td>
                <td style={{ textAlign: 'center' }}>{viewTotals.leads}</td>
                <td style={{ textAlign: 'center' }}>{viewTotals.ventas}</td>
                <td style={{ textAlign: 'center' }}>{viewTotals.approvalPct.toFixed(1)}%</td>
                <td style={{ textAlign: 'center' }}>
                  {viewTotals.rechazos} ({viewTotals.rejectPct.toFixed(0)}%)
                </td>
                <td style={{ textAlign: 'center' }}>
                  {viewTotals.trash} ({viewTotals.trashPct.toFixed(0)}%)
                </td>
                <td className="gtl-check-cell" style={{ textAlign: 'center' }}>
                  ${viewTotals.checkUsd.toFixed(2)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* 3. GRÁFICOS VISUALES EN LA PARTE BAJA */}
      {chartItems.length > 0 && (
        <div className="gtl-charts-grid">
          <div className="gtl-card" style={{ marginBottom: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
              <strong style={{ fontSize: '14px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                📊 Distribución: Ventas vs Rechazos y Trash (Top 20)
              </strong>
              <div style={{ display: 'flex', gap: '10px', fontSize: '11px' }}>
                <span>🟢 Approve</span>
                <span>🔴 Reject</span>
                <span>🟤 Trash</span>
              </div>
            </div>

            {chartItems.map((item) => {
              const wApprove = (item.ventas / maxLeadsInChart) * 100;
              const wReject = (item.rechazos / maxLeadsInChart) * 100;
              const wTrash = (item.trash / maxLeadsInChart) * 100;

              return (
                <div
                  className="gtl-bar-row"
                  key={item.usuario}
                  style={{ cursor: 'pointer' }}
                  onClick={() => {
                    setSelectedOperatorCode(item.usuario);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                >
                  <div className="gtl-bar-label" title={item.operador}>
                    {item.operador}
                  </div>
                  <div className="gtl-bar-track">
                    <div
                      className="gtl-bar-fill-approve"
                      style={{ width: `${wApprove}%` }}
                      title={`Ventas: ${item.ventas}`}
                    />
                    <div
                      className="gtl-bar-fill-reject"
                      style={{ width: `${wReject}%` }}
                      title={`Rechazos: ${item.rechazos}`}
                    />
                    <div
                      className="gtl-bar-fill-trash"
                      style={{ width: `${wTrash}%` }}
                      title={`Trash: ${item.trash}`}
                    />
                  </div>
                  <div style={{ textAlign: 'right', fontWeight: 700 }}>
                    {item.ventas}{' '}
                    <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                      / {item.leads}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="gtl-card" style={{ marginBottom: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
              <strong style={{ fontSize: '14px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                💵 Comparativa de Check Promedio (USD)
              </strong>
              <span style={{ fontSize: '11px', color: 'var(--accent-Warm)', fontWeight: 700 }}>
                Global: ${viewTotals.checkUsd.toFixed(2)}
              </span>
            </div>

            {chartItems.map((item) => {
              const wCheck = Math.min((item.checkUsd / maxCheckInChart) * 100, 100);

              return (
                <div
                  className="gtl-bar-row"
                  key={item.usuario}
                  style={{ cursor: 'pointer' }}
                  onClick={() => {
                    setSelectedOperatorCode(item.usuario);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                >
                  <div className="gtl-bar-label" title={item.operador}>
                    {item.operador}
                  </div>
                  <div className="gtl-bar-track">
                    <div className="gtl-bar-fill-check" style={{ width: `${wCheck}%` }} />
                  </div>
                  <div style={{ textAlign: 'right', fontWeight: 800, color: 'var(--accent-Warm)' }}>
                    ${item.checkUsd.toFixed(2)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}