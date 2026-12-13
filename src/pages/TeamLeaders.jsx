import { useState, useMemo, useEffect } from 'react';
import { getFlag } from './Operators';

const DIMENSIONS = {
  teamLeader: {
    key: 'teamLeader',
    label: 'Team Leader',
    icon: '👑',
    getKey: (r) => r.teamLeader || 'Sin asignar',
    getLabel: (val) => val,
  },
  country: {
    key: 'country',
    label: 'País',
    icon: '🌎',
    getKey: (r) => r.country || 'Sin país',
    getLabel: (val) => `${getFlag(val)} ${val}`,
  },
  operator: {
    key: 'operator',
    label: 'Operador',
    icon: '🎧',
    getKey: (r) => r.usuario || 'SIN_USUARIO',
    getLabel: (val, sampleRec) => {
      if (sampleRec?.operador && sampleRec.operador !== val) {
        return sampleRec.operador;
      }
      return val;
    },
  },
};

const ALL_DIMENSION_KEYS = ['teamLeader', 'country', 'operator'];

const QUICK_PRESETS = [
  { label: 'Solo Team Leader', dims: ['teamLeader'] },
  { label: 'Solo País', dims: ['country'] },
  { label: 'TL → País', dims: ['teamLeader', 'country'] },
  { label: 'TL → País → Operador', dims: ['teamLeader', 'country', 'operator'] },
  { label: 'País → Operador', dims: ['country', 'operator'] },
];

function computeMetrics(records) {
  let leads = records.length;
  let ventas = 0;
  let rechazos = 0;
  let trash = 0;
  let pending = 0;
  let sumApprovedUsd = 0;

  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (r.category === 'approve') {
      ventas += 1;
      sumApprovedUsd += Number(r.priceUsd) || 0;
    } else if (r.category === 'reject') {
      rechazos += 1;
    } else if (r.category === 'trash') {
      trash += 1;
    } else {
      pending += 1;
    }
  }

  return {
    leads,
    ventas,
    rechazos,
    trash,
    pending,
    approvalPct: leads > 0 ? (ventas / leads) * 100 : 0,
    rejectPct: leads > 0 ? (rechazos / leads) * 100 : 0,
    trashPct: leads > 0 ? (trash / leads) * 100 : 0,
    checkUsd: ventas > 0 ? sumApprovedUsd / ventas : 0,
  };
}

function compareNodes(a, b, sortField, sortOrder) {
  if (sortField === 'label') {
    const cmp = String(a.label || '').localeCompare(String(b.label || ''), 'es', {
      sensitivity: 'base',
    });
    return sortOrder === 'asc' ? cmp : -cmp;
  }
  const numA = Number(a.metrics[sortField]) || 0;
  const numB = Number(b.metrics[sortField]) || 0;
  if (numA === numB) {
    return (b.metrics.leads || 0) - (a.metrics.leads || 0);
  }
  return sortOrder === 'asc' ? numA - numB : numB - numA;
}

// Construye árbol jerárquico recursivo según el orden exacto de groupBy
function buildHierarchy(records, dims, depth = 0, parentPath = '', parentScope = {}, sortField, sortOrder) {
  const dimKey = dims[depth];
  const dimCfg = DIMENSIONS[dimKey];
  const groups = new Map();

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    const keyVal = dimCfg.getKey(rec);
    if (!groups.has(keyVal)) {
      groups.set(keyVal, []);
    }
    groups.get(keyVal).push(rec);
  }

  const nodes = [];
  groups.forEach((groupRecs, keyVal) => {
    const sample = groupRecs[0];
    const path = parentPath ? `${parentPath}||${dimKey}:${keyVal}` : `${dimKey}:${keyVal}`;
    const label = dimCfg.getLabel(keyVal, sample);

    const scopeFilters = { ...parentScope };
    if (dimKey === 'teamLeader') scopeFilters.teamLeader = keyVal;
    if (dimKey === 'country') scopeFilters.country = keyVal;
    if (dimKey === 'operator') {
      scopeFilters.usuario = keyVal;
      scopeFilters.operador = sample?.operador || keyVal;
    }

    const metrics = computeMetrics(groupRecs);
    const hasNextLevel = depth < dims.length - 1;
    const children = hasNextLevel
      ? buildHierarchy(groupRecs, dims, depth + 1, path, scopeFilters, sortField, sortOrder)
      : [];

    nodes.push({
      id: path,
      depth,
      dimKey,
      rawKey: keyVal,
      label,
      subCode: dimKey === 'operator' && sample?.operador !== keyVal ? keyVal : null,
      metrics,
      records: groupRecs,
      scopeFilters,
      children,
    });
  });

  nodes.sort((a, b) => compareNodes(a, b, sortField, sortOrder));
  return nodes;
}

export default function TeamLeaders({ enrichedRecords, onInspectOrders }) {
  // 1. Selector dinámico Group By (orden e independencia total)
  const [groupBy, setGroupBy] = useState(['teamLeader', 'country']);
  const [dropdownOpen, setDropdownOpen] = useState(false);

  // 2. Filtros independientes (con cascada TL -> Operador)
  const [selectedTL, setSelectedTL] = useState('Todos');
  const [selectedCountry, setSelectedCountry] = useState('Todos');
  const [selectedOperator, setSelectedOperator] = useState('Todos');

  // 3. Ordenamiento y colapsado de nodos
  const [sortField, setSortField] = useState('leads');
  const [sortOrder, setSortOrder] = useState('desc');
  const [collapsedIds, setCollapsedIds] = useState({});

  // Listas de opciones para filtros
  const tlOptions = useMemo(() => {
    const unique = new Set(enrichedRecords.map((r) => r.teamLeader || 'Sin asignar'));
    return Array.from(unique).sort((a, b) => a.localeCompare(b, 'es'));
  }, [enrichedRecords]);

  const countryOptions = useMemo(() => {
    const unique = new Set(enrichedRecords.map((r) => r.country).filter(Boolean));
    return Array.from(unique).sort((a, b) => a.localeCompare(b, 'es'));
  }, [enrichedRecords]);

  // Si se seleccionó un Team Leader (o País), el desplegable de Operador se filtra en base a ello
  const operatorOptions = useMemo(() => {
    const map = new Map();
    enrichedRecords.forEach((r) => {
      if (selectedTL !== 'Todos' && (r.teamLeader || 'Sin asignar') !== selectedTL) return;
      if (selectedCountry !== 'Todos' && r.country !== selectedCountry) return;
      if (!map.has(r.usuario)) {
        map.set(r.usuario, {
          usuario: r.usuario,
          operador: r.operador || r.usuario,
        });
      }
    });
    return Array.from(map.values()).sort((a, b) =>
      a.operador.localeCompare(b.operador, 'es')
    );
  }, [enrichedRecords, selectedTL, selectedCountry]);

  // Limpiar operador seleccionado si ya no pertenece al TL / País activo
  useEffect(() => {
    if (selectedOperator !== 'Todos') {
      const stillValid = operatorOptions.some((o) => o.usuario === selectedOperator);
      if (!stillValid) setSelectedOperator('Todos');
    }
  }, [operatorOptions, selectedOperator]);

  // Aplicar filtros independientes
  const filteredRecords = useMemo(() => {
    return enrichedRecords.filter((r) => {
      if (selectedTL !== 'Todos' && (r.teamLeader || 'Sin asignar') !== selectedTL) {
        return false;
      }
      if (selectedCountry !== 'Todos' && r.country !== selectedCountry) {
        return false;
      }
      if (selectedOperator !== 'Todos' && r.usuario !== selectedOperator) {
        return false;
      }
      return true;
    });
  }, [enrichedRecords, selectedTL, selectedCountry, selectedOperator]);

  // Totales globales de la selección actual
  const grandTotals = useMemo(() => computeMetrics(filteredRecords), [filteredRecords]);

  const activeDimsCount = useMemo(() => {
    const tls = new Set(filteredRecords.map((r) => r.teamLeader || 'Sin asignar'));
    const countries = new Set(filteredRecords.map((r) => r.country).filter(Boolean));
    const ops = new Set(filteredRecords.map((r) => r.usuario));
    return { tls: tls.size, countries: countries.size, ops: ops.size };
  }, [filteredRecords]);

  // Construcción del árbol jerárquico
  const hierarchyTree = useMemo(() => {
    if (groupBy.length === 0) return [];
    return buildHierarchy(filteredRecords, groupBy, 0, '', {}, sortField, sortOrder);
  }, [filteredRecords, groupBy, sortField, sortOrder]);

  // Aplanar el árbol respetando los grupos expandidos/colapsados
  const flatRows = useMemo(() => {
    const result = [];
    const walk = (nodes) => {
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        result.push(node);
        if (node.children.length > 0 && !collapsedIds[node.id]) {
          walk(node.children);
        }
      }
    };
    walk(hierarchyTree);
    return result;
  }, [hierarchyTree, collapsedIds]);

  // Acciones de Group By
  const availableToAdd = ALL_DIMENSION_KEYS.filter((k) => !groupBy.includes(k));

  const addDimension = (dimKey) => {
    if (!groupBy.includes(dimKey)) {
      setGroupBy((prev) => [...prev, dimKey]);
      setCollapsedIds({});
    }
    setDropdownOpen(false);
  };

  const removeDimension = (dimKey) => {
    setGroupBy((prev) => prev.filter((k) => k !== dimKey));
    setCollapsedIds({});
  };

  const moveDimension = (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= groupBy.length) return;
    setGroupBy((prev) => {
      const next = [...prev];
      const temp = next[index];
      next[index] = next[target];
      next[target] = temp;
      return next;
    });
    setCollapsedIds({});
  };

  const toggleCollapse = (id) => {
    setCollapsedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const collapseAll = () => {
    const next = {};
    const mark = (nodes) => {
      nodes.forEach((n) => {
        if (n.children.length > 0) {
          next[n.id] = true;
          mark(n.children);
        }
      });
    };
    mark(hierarchyTree);
    setCollapsedIds(next);
  };

  const expandAll = () => setCollapsedIds({});

  const handleSortClick = (field) => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortField(field);
      setSortOrder(field === 'label' ? 'asc' : 'desc');
    }
  };

  // Disparar navegación hacia la futura vista generalizada de órdenes
  const triggerMetricDrilldown = (e, baseRecords, scopeFilters, category, scopeTitle) => {
    e.stopPropagation();
    const targetRecords =
      category === 'all'
        ? baseRecords
        : baseRecords.filter((r) => r.category === category);

    if (targetRecords.length === 0 || !onInspectOrders) return;

    const categoryLabels = {
      all: 'Total Leads',
      approve: 'Ventas (Approve)',
      reject: 'Rechazos (Reject)',
      trash: 'Trash / Basura',
    };

    onInspectOrders({
      sourceView: 'teamLeaders',
      category,
      categoryLabel: categoryLabels[category] || category,
      scopeTitle,
      scopeFilters: {
        teamLeader: scopeFilters.teamLeader || (selectedTL !== 'Todos' ? selectedTL : null),
        country: scopeFilters.country || (selectedCountry !== 'Todos' ? selectedCountry : null),
        usuario: scopeFilters.usuario || (selectedOperator !== 'Todos' ? selectedOperator : null),
        operador: scopeFilters.operador || null,
      },
      records: targetRecords,
    });
  };

  const renderMetricButton = (count, category, baseRecords, scopeFilters, scopeTitle) => {
    if (!count || count <= 0) {
      return <span className="gtl-metric-zero">0</span>;
    }
    const typeClass = category === 'all' ? 'total' : category;
    return (
      <button
        type="button"
        className={`gtl-metric-link ${typeClass}`}
        onClick={(e) => triggerMetricDrilldown(e, baseRecords, scopeFilters, category, scopeTitle)}
        title={`Ver las ${count} órdenes (${category.toUpperCase()}) de ${scopeTitle}`}
      >
        {count}
      </button>
    );
  };

  const getApprovePillStyle = (pct) => {
    if (pct >= 30) return { background: 'var(--badge-green-bg)', color: 'var(--badge-green-text)' };
    if (pct >= 15) return { background: 'var(--badge-amber-bg)', color: 'var(--badge-amber-text)' };
    return { background: 'var(--badge-red-bg)', color: 'var(--badge-red-text)' };
  };

  const getRiskPillStyle = (pct, warnAt, dangerAt) => {
    if (pct >= dangerAt) return { background: 'var(--badge-red-bg)', color: 'var(--badge-red-text)' };
    if (pct >= warnAt) return { background: 'var(--badge-amber-bg)', color: 'var(--badge-amber-text)' };
    return { background: 'var(--badge-green-bg)', color: 'var(--badge-green-text)' };
  };

  const resetAllFilters = () => {
    setSelectedTL('Todos');
    setSelectedCountry('Todos');
    setSelectedOperator('Todos');
  };

  const hasActiveValueFilters =
    selectedTL !== 'Todos' || selectedCountry !== 'Todos' || selectedOperator !== 'Todos';

  return (
    <>
      {/* 1. TARJETAS KPI GLOBALES DE LA VISTA COMPARATIVA */}
      <div className="gtl-kpi-grid">
        <div className="gtl-kpi-card">
          <div className="gtl-kpi-label">Total Leads Filtrados</div>
          <div className="gtl-kpi-value">{grandTotals.leads}</div>
          <div className="gtl-kpi-sub">
            {activeDimsCount.tls} TLs • {activeDimsCount.countries} países • {activeDimsCount.ops} ops
          </div>
        </div>

        <div className="gtl-kpi-card">
          <div className="gtl-kpi-label">Approve (Ventas)</div>
          <div className="gtl-kpi-value" style={{ color: 'var(--badge-green-text)' }}>
            {grandTotals.ventas}
          </div>
          <div className="gtl-kpi-sub">
            {grandTotals.approvalPct.toFixed(1)}% de aprobación
          </div>
        </div>

        <div className="gtl-kpi-card">
          <div className="gtl-kpi-label">Reject (Rechazos)</div>
          <div className="gtl-kpi-value" style={{ color: 'var(--badge-red-text)' }}>
            {grandTotals.rechazos}
          </div>
          <div className="gtl-kpi-sub">
            {grandTotals.rejectPct.toFixed(1)}% del total
          </div>
        </div>

        <div className="gtl-kpi-card">
          <div className="gtl-kpi-label">Trash / Basura</div>
          <div className="gtl-kpi-value" style={{ color: 'var(--badge-amber-text)' }}>
            {grandTotals.trash}
          </div>
          <div className="gtl-kpi-sub">
            {grandTotals.trashPct.toFixed(1)}% del total
          </div>
        </div>

        <div className="gtl-kpi-card">
          <div className="gtl-kpi-label">Check Promedio (USD)</div>
          <div className="gtl-kpi-value" style={{ color: 'var(--accent-Warm)' }}>
            ${grandTotals.checkUsd.toFixed(2)}
          </div>
          <div className="gtl-kpi-sub">Ticket promedio global</div>
        </div>
      </div>

      {/* 2. PANEL DE CONTROL TECNOLÓGICO: GROUP BY + FILTROS INDEPENDIENTES */}
      <div className="gtl-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' }}>
          <div>
            <strong style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              ⚡ Matriz Comparativa Dinámica (Team Leaders)
            </strong>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
              Combina niveles de agrupación libremente y haz clic en cualquier número para inspeccionar esas órdenes.
            </div>
          </div>

          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {QUICK_PRESETS.map((preset) => {
              const isCurrent =
                preset.dims.length === groupBy.length &&
                preset.dims.every((d, i) => d === groupBy[i]);
              return (
                <button
                  key={preset.label}
                  type="button"
                  className={`gtl-btn-secondary ${isCurrent ? 'active' : ''}`}
                  style={{ fontSize: '11px', padding: '5px 10px' }}
                  onClick={() => {
                    setGroupBy(preset.dims);
                    setCollapsedIds({});
                  }}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* SELECTOR GROUP BY (ESTILO MULTI-TAGS COMO EN LA REFERENCIA) */}
        <div className="gtl-groupby-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
            <label style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-secondary)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
              🧩 Agrupar por (Group By — Independiente y Jerárquico)
            </label>
            {groupBy.length > 1 && (
              <div style={{ display: 'flex', gap: '6px' }}>
                <button type="button" className="gtl-btn-secondary" style={{ fontSize: '11px', padding: '3px 9px' }} onClick={expandAll}>
                  ▾ Expandir todo
                </button>
                <button type="button" className="gtl-btn-secondary" style={{ fontSize: '11px', padding: '3px 9px' }} onClick={collapseAll}>
                  ▸ Contraer todo
                </button>
              </div>
            )}
          </div>

          <div className="gtl-groupby-bar" style={{ position: 'relative' }}>
            {groupBy.map((dimKey, idx) => {
              const cfg = DIMENSIONS[dimKey];
              return (
                <span key={dimKey} className="gtl-chip">
                  <span className="gtl-chip-step">{idx + 1}</span>
                  <span>{cfg.icon} {cfg.label}</span>
                  {idx > 0 && (
                    <button
                      type="button"
                      className="gtl-chip-btn"
                      onClick={() => moveDimension(idx, -1)}
                      title="Mover a la izquierda"
                    >
                      ←
                    </button>
                  )}
                  {idx < groupBy.length - 1 && (
                    <button
                      type="button"
                      className="gtl-chip-btn"
                      onClick={() => moveDimension(idx, 1)}
                      title="Mover a la derecha"
                    >
                      →
                    </button>
                  )}
                  <button
                    type="button"
                    className="gtl-chip-btn gtl-chip-remove"
                    onClick={() => removeDimension(dimKey)}
                    title={`Quitar ${cfg.label}`}
                  >
                    ✕
                  </button>
                </span>
              );
            })}

            {availableToAdd.length > 0 && (
              <div style={{ position: 'relative' }}>
                <button
                  type="button"
                  className="gtl-btn-secondary"
                  style={{ fontSize: '12px', padding: '5px 10px', borderStyle: 'dashed' }}
                  onClick={() => setDropdownOpen((o) => !o)}
                >
                  + Agregar dimensión ▾
                </button>

                {dropdownOpen && (
                  <div
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 6px)',
                      left: 0,
                      zIndex: 30,
                      minWidth: '190px',
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border-color)',
                      borderRadius: '10px',
                      padding: '6px',
                      boxShadow: '0 10px 25px rgba(0, 0, 0, 0.25)',
                    }}
                  >
                    {availableToAdd.map((dimKey) => {
                      const cfg = DIMENSIONS[dimKey];
                      return (
                        <button
                          key={dimKey}
                          type="button"
                          onClick={() => addDimension(dimKey)}
                          style={{
                            width: '100%',
                            textAlign: 'left',
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--text-primary)',
                            padding: '8px 10px',
                            borderRadius: '6px',
                            fontSize: '12px',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(245, 158, 11, 0.14)')}
                          onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                        >
                          <span>{cfg.icon}</span>
                          <span>{cfg.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {groupBy.length === 0 && (
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', paddingLeft: '6px' }}>
                Sin agrupación activa (mostrando resumen global). Agrega Team Leader, País u Operador.
              </span>
            )}
          </div>
        </div>

        {/* FILTROS INDEPENDIENTES DE VALORES (TL, PAÍS, OPERADOR EN CASCADA) */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px', marginBottom: '14px', alignItems: 'end' }}>
          <div>
            <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-secondary)', marginBottom: '4px', fontWeight: 700 }}>
              👑 FILTRAR TEAM LEADER
            </label>
            <select
              className="gtl-select"
              value={selectedTL}
              onChange={(e) => setSelectedTL(e.target.value)}
            >
              <option value="Todos">Todos los Team Leaders ({tlOptions.length})</option>
              {tlOptions.map((tl) => (
                <option key={tl} value={tl}>
                  {tl}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-secondary)', marginBottom: '4px', fontWeight: 700 }}>
              🌎 FILTRAR PAÍS
            </label>
            <select
              className="gtl-select"
              value={selectedCountry}
              onChange={(e) => setSelectedCountry(e.target.value)}
            >
              <option value="Todos">Todos los países ({countryOptions.length})</option>
              {countryOptions.map((c) => (
                <option key={c} value={c}>
                  {getFlag(c)} {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-secondary)', marginBottom: '4px', fontWeight: 700 }}>
              🎧 FILTRAR OPERADOR {selectedTL !== 'Todos' ? `(Equipo de ${selectedTL})` : ''}
            </label>
            <select
              className="gtl-select"
              value={selectedOperator}
              onChange={(e) => setSelectedOperator(e.target.value)}
            >
              <option value="Todos">
                Todos los operadores ({operatorOptions.length})
              </option>
              {operatorOptions.map((op) => (
                <option key={op.usuario} value={op.usuario}>
                  {op.operador} ({op.usuario})
                </option>
              ))}
            </select>
          </div>

          {hasActiveValueFilters && (
            <div>
              <button
                type="button"
                className="gtl-btn-secondary"
                style={{ width: '100%', padding: '9px 12px', fontWeight: 700 }}
                onClick={resetAllFilters}
              >
                ✕ Limpiar filtros
              </button>
            </div>
          )}
        </div>

        {/* BARRA DE ORDENAMIENTO */}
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
          <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)' }}>
            Ordenar tabla por:
          </span>

          <button
            type="button"
            className={`gtl-btn-secondary ${sortField === 'leads' ? 'active' : ''}`}
            onClick={() => handleSortClick('leads')}
          >
            Total Leads {sortField === 'leads' ? (sortOrder === 'desc' ? '↓' : '↑') : ''}
          </button>

          <button
            type="button"
            className={`gtl-btn-secondary ${sortField === 'ventas' ? 'active' : ''}`}
            onClick={() => handleSortClick('ventas')}
          >
            Approve {sortField === 'ventas' ? (sortOrder === 'desc' ? '↓' : '↑') : ''}
          </button>

          <button
            type="button"
            className={`gtl-btn-secondary ${sortField === 'approvalPct' ? 'active' : ''}`}
            onClick={() => handleSortClick('approvalPct')}
          >
            % Approve {sortField === 'approvalPct' ? (sortOrder === 'desc' ? '↓' : '↑') : ''}
          </button>

          <button
            type="button"
            className={`gtl-btn-secondary ${sortField === 'rechazos' ? 'active' : ''}`}
            onClick={() => handleSortClick('rechazos')}
          >
            Reject {sortField === 'rechazos' ? (sortOrder === 'desc' ? '↓' : '↑') : ''}
          </button>

          <button
            type="button"
            className={`gtl-btn-secondary ${sortField === 'trash' ? 'active' : ''}`}
            onClick={() => handleSortClick('trash')}
          >
            Trash {sortField === 'trash' ? (sortOrder === 'desc' ? '↓' : '↑') : ''}
          </button>

          <button
            type="button"
            className={`gtl-btn-secondary ${sortField === 'checkUsd' ? 'active' : ''}`}
            onClick={() => handleSortClick('checkUsd')}
          >
            Check (USD) {sortField === 'checkUsd' ? (sortOrder === 'desc' ? '↓' : '↑') : ''}
          </button>

          <button
            type="button"
            className={`gtl-btn-secondary ${sortField === 'label' ? 'active' : ''}`}
            onClick={() => handleSortClick('label')}
          >
            Nombre (A-Z) {sortField === 'label' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
          </button>
        </div>

        {/* 3. TABLA COMPARATIVA JERÁRQUICA (ENCABEZADO DE 1 FILA COMPATIBLE CON SCROLL STICKY) */}
        <div className="gtl-table-scroll-20">
          <table className="gtl-table">
            <thead>
              <tr>
                {groupBy.length === 0 ? (
                  <th style={{ textAlign: 'left' }}>AGRUPACIÓN</th>
                ) : (
                  groupBy.map((dimKey) => (
                    <th key={dimKey} style={{ textAlign: 'left', minWidth: dimKey === 'country' ? '125px' : '185px' }}>
                      {DIMENSIONS[dimKey].icon} {DIMENSIONS[dimKey].label.toUpperCase()}
                    </th>
                  ))
                )}

                <th style={{ textAlign: 'center', width: '90px' }}>TOTAL</th>

                <th style={{ textAlign: 'center', padding: 0, minWidth: '140px' }}>
                  <div style={{ padding: '6px 8px', borderBottom: '1px solid var(--border-color)', color: 'var(--badge-green-text)' }}>
                    APPROVE (VENTAS)
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', fontSize: '10px' }}>
                    <span style={{ padding: '4px', borderRight: '1px solid var(--border-color)' }}>CANT</span>
                    <span style={{ padding: '4px' }}>%</span>
                  </div>
                </th>

                <th style={{ textAlign: 'center', padding: 0, minWidth: '140px' }}>
                  <div style={{ padding: '6px 8px', borderBottom: '1px solid var(--border-color)', color: 'var(--badge-red-text)' }}>
                    REJECT (RECHAZOS)
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', fontSize: '10px' }}>
                    <span style={{ padding: '4px', borderRight: '1px solid var(--border-color)' }}>CANT</span>
                    <span style={{ padding: '4px' }}>%</span>
                  </div>
                </th>

                <th style={{ textAlign: 'center', padding: 0, minWidth: '140px' }}>
                  <div style={{ padding: '6px 8px', borderBottom: '1px solid var(--border-color)', color: 'var(--badge-amber-text)' }}>
                    TRASH
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', fontSize: '10px' }}>
                    <span style={{ padding: '4px', borderRight: '1px solid var(--border-color)' }}>CANT</span>
                    <span style={{ padding: '4px' }}>%</span>
                  </div>
                </th>

                <th style={{ textAlign: 'center', minWidth: '115px' }}>CHECK (USD)</th>
              </tr>
            </thead>

            <tbody>
              {groupBy.length === 0 ? (
                <tr className="gtl-row-level-0">
                  <td style={{ fontWeight: 800 }}>📊 Resumen Global (Sin agrupación)</td>
                  <td style={{ textAlign: 'center' }}>
                    {renderMetricButton(grandTotals.leads, 'all', filteredRecords, {}, 'Resumen Global')}
                  </td>
                  <td style={{ padding: 0 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', alignItems: 'center', textAlign: 'center' }}>
                      <span style={{ padding: '8px 4px', borderRight: '1px solid var(--border-color)' }}>
                        {renderMetricButton(grandTotals.ventas, 'approve', filteredRecords, {}, 'Resumen Global')}
                      </span>
                      <span style={{ padding: '6px 4px' }}>
                        <span className="gtl-pct-pill" style={getApprovePillStyle(grandTotals.approvalPct)}>
                          {grandTotals.approvalPct.toFixed(1)}%
                        </span>
                      </span>
                    </div>
                  </td>
                  <td style={{ padding: 0 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', alignItems: 'center', textAlign: 'center' }}>
                      <span style={{ padding: '8px 4px', borderRight: '1px solid var(--border-color)' }}>
                        {renderMetricButton(grandTotals.rechazos, 'reject', filteredRecords, {}, 'Resumen Global')}
                      </span>
                      <span style={{ padding: '6px 4px' }}>
                        <span className="gtl-pct-pill" style={getRiskPillStyle(grandTotals.rejectPct, 15, 35)}>
                          {grandTotals.rejectPct.toFixed(1)}%
                        </span>
                      </span>
                    </div>
                  </td>
                  <td style={{ padding: 0 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', alignItems: 'center', textAlign: 'center' }}>
                      <span style={{ padding: '8px 4px', borderRight: '1px solid var(--border-color)' }}>
                        {renderMetricButton(grandTotals.trash, 'trash', filteredRecords, {}, 'Resumen Global')}
                      </span>
                      <span style={{ padding: '6px 4px' }}>
                        <span className="gtl-pct-pill" style={getRiskPillStyle(grandTotals.trashPct, 15, 30)}>
                          {grandTotals.trashPct.toFixed(1)}%
                        </span>
                      </span>
                    </div>
                  </td>
                  <td className="gtl-check-cell" style={{ textAlign: 'center' }}>
                    ${grandTotals.checkUsd.toFixed(2)}
                  </td>
                </tr>
              ) : (
                flatRows.map((node) => {
                  const isParent = node.children.length > 0;
                  const isCollapsed = !!collapsedIds[node.id];
                  const scopeTitle = Object.values(node.scopeFilters)
                    .filter(Boolean)
                    .join(' • ');

                  return (
                    <tr
                      key={node.id}
                      className={`gtl-row-level-${Math.min(node.depth, 2)}`}
                      style={{ cursor: isParent ? 'pointer' : 'default' }}
                      onClick={() => {
                        if (isParent) toggleCollapse(node.id);
                      }}
                    >
                      {/* Renderizar una celda por cada dimensión activa en groupBy */}
                      {groupBy.map((dimKey, colIdx) => {
                        if (colIdx < node.depth) {
                          return (
                            <td
                              key={dimKey}
                              style={{
                                borderRight: '1px dashed var(--border-color)',
                                opacity: 0.35,
                                textAlign: 'center',
                                fontSize: '11px',
                              }}
                            >
                              │
                            </td>
                          );
                        }
                        if (colIdx === node.depth) {
                          return (
                            <td
                              key={dimKey}
                              style={{
                                fontWeight: node.depth === 0 ? 800 : node.depth === 1 ? 700 : 600,
                                color:
                                  node.rawKey === 'Sin asignar'
                                    ? 'var(--badge-red-text)'
                                    : node.depth === 0
                                    ? 'var(--text-primary)'
                                    : 'var(--text-primary)',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              <div style={{ display: 'inline-flex', alignItems: 'center' }}>
                                {isParent && (
                                  <button
                                    type="button"
                                    className="gtl-tree-toggle"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      toggleCollapse(node.id);
                                    }}
                                    title={isCollapsed ? 'Expandir desglose' : 'Contraer desglose'}
                                  >
                                    {isCollapsed ? '▸' : '▾'}
                                  </button>
                                )}
                                <div>
                                  <div>{node.label}</div>
                                  {node.subCode && (
                                    <div style={{ fontFamily: 'monospace', fontSize: '10px', color: 'var(--text-secondary)', fontWeight: 600 }}>
                                      {node.subCode}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                          );
                        }
                        // Columnas a la derecha de una fila padre (indica que es subtotal)
                        return (
                          <td
                            key={dimKey}
                            style={{ fontSize: '11px', color: 'var(--text-muted)', fontStyle: 'italic' }}
                          >
                            {colIdx === node.depth + 1 && isParent
                              ? `Subtotal (${node.children.length})`
                              : ''}
                          </td>
                        );
                      })}

                      {/* TOTAL */}
                      <td style={{ textAlign: 'center' }}>
                        {renderMetricButton(node.metrics.leads, 'all', node.records, node.scopeFilters, scopeTitle)}
                      </td>

                      {/* APPROVE: CANTIDAD + PORCENTAJE */}
                      <td style={{ padding: 0 }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', alignItems: 'center', textAlign: 'center' }}>
                          <span style={{ padding: '8px 4px', borderRight: '1px solid var(--border-color)' }}>
                            {renderMetricButton(node.metrics.ventas, 'approve', node.records, node.scopeFilters, scopeTitle)}
                          </span>
                          <span style={{ padding: '6px 4px' }}>
                            <span className="gtl-pct-pill" style={getApprovePillStyle(node.metrics.approvalPct)}>
                              {node.metrics.approvalPct.toFixed(1)}%
                            </span>
                          </span>
                        </div>
                      </td>

                      {/* REJECT: CANTIDAD + PORCENTAJE */}
                      <td style={{ padding: 0 }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', alignItems: 'center', textAlign: 'center' }}>
                          <span style={{ padding: '8px 4px', borderRight: '1px solid var(--border-color)' }}>
                            {renderMetricButton(node.metrics.rechazos, 'reject', node.records, node.scopeFilters, scopeTitle)}
                          </span>
                          <span style={{ padding: '6px 4px' }}>
                            <span className="gtl-pct-pill" style={getRiskPillStyle(node.metrics.rejectPct, 15, 35)}>
                              {node.metrics.rejectPct.toFixed(1)}%
                            </span>
                          </span>
                        </div>
                      </td>

                      {/* TRASH: CANTIDAD + PORCENTAJE */}
                      <td style={{ padding: 0 }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', alignItems: 'center', textAlign: 'center' }}>
                          <span style={{ padding: '8px 4px', borderRight: '1px solid var(--border-color)' }}>
                            {renderMetricButton(node.metrics.trash, 'trash', node.records, node.scopeFilters, scopeTitle)}
                          </span>
                          <span style={{ padding: '6px 4px' }}>
                            <span className="gtl-pct-pill" style={getRiskPillStyle(node.metrics.trashPct, 15, 30)}>
                              {node.metrics.trashPct.toFixed(1)}%
                            </span>
                          </span>
                        </div>
                      </td>

                      {/* CHECK (USD) */}
                      <td className="gtl-check-cell" style={{ textAlign: 'center' }}>
                        ${node.metrics.checkUsd.toFixed(2)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>

            <tfoot>
              <tr>
                <td colSpan={Math.max(groupBy.length, 1)} style={{ textAlign: 'left', fontWeight: 800 }}>
                  GRAND TOTAL ({filteredRecords.length} Leads)
                </td>
                <td style={{ textAlign: 'center' }}>
                  {renderMetricButton(grandTotals.leads, 'all', filteredRecords, {}, 'Grand Total')}
                </td>
                <td style={{ padding: 0 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', textAlign: 'center', alignItems: 'center' }}>
                    <span style={{ padding: '6px 4px', borderRight: '1px solid var(--border-color)' }}>
                      {renderMetricButton(grandTotals.ventas, 'approve', filteredRecords, {}, 'Grand Total')}
                    </span>
                    <span style={{ padding: '6px 4px', fontWeight: 800 }}>
                      {grandTotals.approvalPct.toFixed(1)}%
                    </span>
                  </div>
                </td>
                <td style={{ padding: 0 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', textAlign: 'center', alignItems: 'center' }}>
                    <span style={{ padding: '6px 4px', borderRight: '1px solid var(--border-color)' }}>
                      {renderMetricButton(grandTotals.rechazos, 'reject', filteredRecords, {}, 'Grand Total')}
                    </span>
                    <span style={{ padding: '6px 4px', fontWeight: 800 }}>
                      {grandTotals.rejectPct.toFixed(1)}%
                    </span>
                  </div>
                </td>
                <td style={{ padding: 0 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', textAlign: 'center', alignItems: 'center' }}>
                    <span style={{ padding: '6px 4px', borderRight: '1px solid var(--border-color)' }}>
                      {renderMetricButton(grandTotals.trash, 'trash', filteredRecords, {}, 'Grand Total')}
                    </span>
                    <span style={{ padding: '6px 4px', fontWeight: 800 }}>
                      {grandTotals.trashPct.toFixed(1)}%
                    </span>
                  </div>
                </td>
                <td className="gtl-check-cell" style={{ textAlign: 'center' }}>
                  ${grandTotals.checkUsd.toFixed(2)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </>
  );
}