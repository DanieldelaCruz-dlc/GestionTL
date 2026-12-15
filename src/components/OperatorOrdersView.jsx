import { useMemo, useState } from 'react';
import { Flag } from 'lucide-react';
import OrderIdButton from './OrderIdButton';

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

const SUB_STATUS_DICTIONARY = {
  // REJECT
  '501': 'Muy caro',
  '503': 'Contraindicaciones médicas',
  '505': 'Auto desviation',
  '508': 'Críticas negativas',
  '517': 'Auto reject',
  '527': 'Colgó y no responde más',
  '534': 'Pensará / consultará',
  '535': 'Hará otro pedido más tarde',
  // TRASH
  '601': 'Número no existe',
  '602': 'Duplicado de orden',
  '607': 'Entrega no disponible',
  '612': 'Fuera de zona de entrega',
  '613': 'Consulta sobre pedido no entregado',
  '614': 'Spam / No es cliente / Menor de edad',
  '616': 'Mala publicidad',
};

const CATEGORY_ORDER_PRIORITY = {
  approve: 1,
  reject: 2,
  trash: 3,
  pending: 4,
};

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function getFlag(countryName) {
  const clean = String(countryName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  return COUNTRY_FLAGS[clean] || '🌎';
}

function formatUnixToDDMMYY(unixValue) {
  const cleaned = String(unixValue ?? '').trim();
  if (!cleaned || cleaned === '-' || isNaN(Number(cleaned))) {
    return '-';
  }
  const num = Number(cleaned);
  if (num <= 0) return '-';

  const date = new Date(num * 1000);
  const day = String(date.getUTCDate()).padStart(2, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const year = String(date.getUTCFullYear()).slice(-2);

  return `${day}-${month}-${year}`;
}

function formatOrderStatusLabel(rec) {
  if (rec.category === 'approve') {
    return 'APPROVE';
  }

  const rawSub = String(rec.rawSubStatus || '').trim();
  const codeMatch = rawSub.match(/\d{3}/);
  const code = codeMatch ? codeMatch[0] : rawSub;
  const description = SUB_STATUS_DICTIONARY[code];

  const prefix =
    rec.category === 'reject'
      ? 'REJECT'
      : rec.category === 'trash'
      ? 'TRASH'
      : String(rec.rawStatus || '').toUpperCase();

  if (description) {
    return `${prefix} • ${code} - ${description}`;
  }
  if (rawSub && rawSub !== '-' && rawSub !== '0') {
    return `${prefix} (${rawSub})`;
  }
  return prefix;
}

export default function OperatorOrdersView({
  operatorCode,
  operatorMeta = null,
  stats: providedStats = null,
  records = [],
  userRole = 'operador',
  onBack,
  backLabel = '← Volver a la Tabla General de Operadores',
  onReportOrder,
}) {
  const isOperador = String(userRole || '').toLowerCase() === 'operador';
  const [opOrderSearch, setOpOrderSearch] = useState('');
  const [opOrderCategory, setOpOrderCategory] = useState('all'); // 'all' | 'approve' | 'reject' | 'trash'
  const [opOrderSortField, setOpOrderSortField] = useState('statusPriority');
  const [opOrderSortDir, setOpOrderSortDir] = useState('asc');
  const [showCommentCol, setShowCommentCol] = useState(false);
  const [defaultOrderAction, setDefaultOrderAction] = useState('llenado');
  const [rowOrderActions, setRowOrderActions] = useState({});

  const computedStats = useMemo(() => {
    if (providedStats) return providedStats;

    let ventas = 0;
    let rechazos = 0;
    let trash = 0;
    let sumApprovedUsd = 0;
    const countriesSet = new Set();

    records.forEach((r) => {
      if (r.country) countriesSet.add(r.country);
      if (r.category === 'approve') {
        ventas += 1;
        sumApprovedUsd += Number(r.priceUsd) || 0;
      } else if (r.category === 'reject') {
        rechazos += 1;
      } else if (r.category === 'trash') {
        trash += 1;
      }
    });

    const leads = records.length;
    const checkUsd = ventas > 0 ? sumApprovedUsd / ventas : 0;
    const approvalPct = leads > 0 ? (ventas / leads) * 100 : 0;
    const rejectPct = leads > 0 ? (rechazos / leads) * 100 : 0;
    const trashPct = leads > 0 ? (trash / leads) * 100 : 0;
    const countries = Array.from(countriesSet);
    if (countries.length === 0 && operatorMeta?.campana) {
      countries.push(operatorMeta.campana);
    }

    return {
      usuario: operatorCode,
      operador: operatorMeta?.operador || records[0]?.operador || operatorCode,
      teamLeader: operatorMeta?.teamLeader || records[0]?.teamLeader || 'Sin asignar',
      country: countries[0] || operatorMeta?.campana || '-',
      countries,
      leads,
      ventas,
      rechazos,
      trash,
      checkUsd,
      approvalPct,
      rejectPct,
      trashPct,
    };
  }, [providedStats, records, operatorCode, operatorMeta]);

  const handleOpOrderSort = (field) => {
    if (opOrderSortField === field) {
      setOpOrderSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setOpOrderSortField(field);
      setOpOrderSortDir(
        field === 'country' || field === 'statusPriority' ? 'asc' : 'desc'
      );
    }
  };

  const open2wCallOrder = (rawOrderNum, actionMode) => {
    const cleanId = String(rawOrderNum || '').replace(/[^\d]/g, '').trim();
    if (!cleanId) return;
    const targetUrl =
      actionMode === 'escuchar'
        ? `https://panel.2wcall.com/order/index/view/${cleanId}#call_records`
        : `https://panel.2wcall.com/order/change/${cleanId}`;
    window.open(targetUrl, '_blank', 'noopener,noreferrer');
  };

  const filteredOpOrders = useMemo(() => {
    const q = normalizeText(opOrderSearch);
    return records.filter((rec) => {
      if (opOrderCategory !== 'all' && rec.category !== opOrderCategory) {
        return false;
      }
      if (q) {
        const statusLabel = formatOrderStatusLabel(rec);
        const matchId = normalizeText(rec.orderNumber).includes(q);
        const matchCountry = normalizeText(rec.country).includes(q);
        const matchProd = normalizeText(rec.products).includes(q);
        const matchStatus = normalizeText(statusLabel).includes(q);
        const matchComment = normalizeText(rec.comment).includes(q);
        return matchId || matchCountry || matchProd || matchStatus || matchComment;
      }
      return true;
    });
  }, [records, opOrderCategory, opOrderSearch]);

  const sortedOpOrders = useMemo(() => {
    return [...filteredOpOrders].sort((a, b) => {
      const prioA = CATEGORY_ORDER_PRIORITY[a.category] || 99;
      const prioB = CATEGORY_ORDER_PRIORITY[b.category] || 99;

      if (opOrderSortField === 'statusPriority') {
        if (prioA !== prioB) {
          return opOrderSortDir === 'asc' ? prioA - prioB : prioB - prioA;
        }
        const idA = parseInt(String(a.orderNumber || '').replace(/[^\d]/g, ''), 10) || 0;
        const idB = parseInt(String(b.orderNumber || '').replace(/[^\d]/g, ''), 10) || 0;
        return idB - idA;
      }

      if (opOrderSortField === 'country') {
        const cmp = String(a.country || '').localeCompare(String(b.country || ''), 'es', {
          sensitivity: 'base',
        });
        if (cmp !== 0) return opOrderSortDir === 'asc' ? cmp : -cmp;
        return prioA - prioB;
      }

      if (opOrderSortField === 'orderNumber') {
        if (prioA !== prioB) return prioA - prioB;
        const numA = parseInt(String(a.orderNumber || '').replace(/[^\d]/g, ''), 10) || 0;
        const numB = parseInt(String(b.orderNumber || '').replace(/[^\d]/g, ''), 10) || 0;
        return opOrderSortDir === 'asc' ? numA - numB : numB - numA;
      }

      const valA = a.category === 'approve' ? Number(a[opOrderSortField]) || 0 : 0;
      const valB = b.category === 'approve' ? Number(b[opOrderSortField]) || 0 : 0;
      if (valA !== valB) return opOrderSortDir === 'asc' ? valA - valB : valB - valA;
      return prioA - prioB;
    });
  }, [filteredOpOrders, opOrderSortField, opOrderSortDir]);

  const shownCounts = useMemo(() => {
    return sortedOpOrders.reduce(
      (acc, r) => {
        acc.total += 1;
        if (r.category === 'approve') {
          acc.ventas += 1;
          acc.sumApprovedUsd += r.priceUsd;
        } else if (r.category === 'reject') {
          acc.rechazos += 1;
        } else if (r.category === 'trash') {
          acc.trash += 1;
        }
        return acc;
      },
      { total: 0, ventas: 0, rechazos: 0, trash: 0, sumApprovedUsd: 0 }
    );
  }, [sortedOpOrders]);

  const shownAvgCheckUsd =
    shownCounts.ventas > 0 ? shownCounts.sumApprovedUsd / shownCounts.ventas : 0;

  return (
    <div>
      <button
        type="button"
        className="gtl-btn-secondary"
        style={{ marginBottom: '18px', padding: '10px 16px', fontSize: '13px', fontWeight: 700 }}
        onClick={onBack}
      >
        {backLabel}
      </button>

      {/* Encabezado del Operador */}
      <div
        className="gtl-card"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px',
        }}
      >
        <div>
          <span
            className="gtl-pill"
            style={{ fontSize: '11px', marginBottom: '8px', display: 'inline-block' }}
          >
            USUARIO: {computedStats.usuario}
          </span>
          <h2 style={{ margin: '6px 0 4px', fontSize: '24px', fontWeight: 800 }}>
            {computedStats.operador}
          </h2>
          <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-secondary)' }}>
            Team Leader: <strong>{computedStats.teamLeader}</strong> | Países tocados:{' '}
            <strong>
              {(computedStats.countries && computedStats.countries.length > 0
                ? computedStats.countries
                : [computedStats.country]
              )
                .filter(Boolean)
                .map((c) => `${getFlag(c)} ${c}`)
                .join(' • ') || '-'}
            </strong>
          </p>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div
            style={{
              fontSize: '11px',
              fontWeight: 700,
              color: 'var(--text-secondary)',
              textTransform: 'uppercase',
            }}
          >
            Check Promedio del Operador
          </div>
          <div style={{ fontSize: '30px', fontWeight: 800, color: 'var(--accent-Warm)' }}>
            ${computedStats.checkUsd.toFixed(2)} USD
          </div>
        </div>
      </div>

      {/* Tarjetas KPI del Operador */}
      <div className="gtl-kpi-grid">
        <div className="gtl-kpi-card">
          <div className="gtl-kpi-label">Total Leads</div>
          <div className="gtl-kpi-value">{computedStats.leads}</div>
          <div className="gtl-kpi-sub">Órdenes asignadas</div>
        </div>
        <div className="gtl-kpi-card">
          <div className="gtl-kpi-label">Ventas (Approve)</div>
          <div className="gtl-kpi-value" style={{ color: 'var(--badge-green-text)' }}>
            {computedStats.ventas}
          </div>
          <div className="gtl-kpi-sub">
            {computedStats.approvalPct.toFixed(1)}% de conversión
          </div>
        </div>
        <div className="gtl-kpi-card">
          <div className="gtl-kpi-label">Rechazos (Reject)</div>
          <div className="gtl-kpi-value" style={{ color: 'var(--badge-red-text)' }}>
            {computedStats.rechazos}
          </div>
          <div className="gtl-kpi-sub">
            {computedStats.rejectPct.toFixed(1)}% del total
          </div>
        </div>
        <div className="gtl-kpi-card">
          <div className="gtl-kpi-label">Trash / Basura</div>
          <div className="gtl-kpi-value" style={{ color: 'var(--badge-amber-text)' }}>
            {computedStats.trash}
          </div>
          <div className="gtl-kpi-sub">
            {computedStats.trashPct.toFixed(1)}% del total
          </div>
        </div>
        <div className="gtl-kpi-card">
          <div className="gtl-kpi-label">Check Promedio (USD)</div>
          <div className="gtl-kpi-value" style={{ color: 'var(--accent-Warm)' }}>
            ${computedStats.checkUsd.toFixed(2)}
          </div>
          <div className="gtl-kpi-sub">Ticket promedio en dólares</div>
        </div>
      </div>

      {/* Cuadros Gráficos del Operador */}
      <div className="gtl-charts-grid" style={{ marginTop: 0, marginBottom: '20px' }}>
        <div className="gtl-card" style={{ marginBottom: 0 }}>
          <strong
            style={{
              display: 'block',
              fontSize: '14px',
              textTransform: 'uppercase',
              marginBottom: '14px',
            }}
          >
            📊 Proporción de Resultados de {computedStats.operador}
          </strong>
          <div className="gtl-bar-track" style={{ height: '24px', marginBottom: '12px' }}>
            <div
              className="gtl-bar-fill-approve"
              style={{ width: `${computedStats.approvalPct}%` }}
              title={`Approve: ${computedStats.ventas}`}
            />
            <div
              className="gtl-bar-fill-reject"
              style={{ width: `${computedStats.rejectPct}%` }}
              title={`Reject: ${computedStats.rechazos}`}
            />
            <div
              className="gtl-bar-fill-trash"
              style={{ width: `${computedStats.trashPct}%` }}
              title={`Trash: ${computedStats.trash}`}
            />
          </div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '10px',
              fontSize: '12px',
              fontWeight: 700,
            }}
          >
            <span style={{ color: 'var(--badge-green-text)' }}>
              🟢 Approve: {computedStats.ventas} ({computedStats.approvalPct.toFixed(1)}%)
            </span>
            <span style={{ color: 'var(--badge-red-text)' }}>
              🔴 Reject: {computedStats.rechazos} ({computedStats.rejectPct.toFixed(1)}%)
            </span>
            <span style={{ color: 'var(--badge-amber-text)' }}>
              🟤 Trash: {computedStats.trash} ({computedStats.trashPct.toFixed(1)}%)
            </span>
          </div>
        </div>

        <div className="gtl-card" style={{ marginBottom: 0 }}>
          <strong
            style={{
              display: 'block',
              fontSize: '14px',
              textTransform: 'uppercase',
              marginBottom: '14px',
            }}
          >
            📈 Desglose por Categoría
          </strong>
          <div className="gtl-bar-row">
            <div className="gtl-bar-label">🟢 Ventas (Approve)</div>
            <div className="gtl-bar-track">
              <div
                className="gtl-bar-fill-approve"
                style={{ width: `${computedStats.approvalPct}%` }}
              />
            </div>
            <div style={{ textAlign: 'right', fontWeight: 700 }}>{computedStats.ventas}</div>
          </div>
          <div className="gtl-bar-row">
            <div className="gtl-bar-label">🔴 Rechazos (Reject)</div>
            <div className="gtl-bar-track">
              <div
                className="gtl-bar-fill-reject"
                style={{ width: `${computedStats.rejectPct}%` }}
              />
            </div>
            <div style={{ textAlign: 'right', fontWeight: 700 }}>{computedStats.rechazos}</div>
          </div>
          <div className="gtl-bar-row">
            <div className="gtl-bar-label">🟤 Trash / Basura</div>
            <div className="gtl-bar-track">
              <div
                className="gtl-bar-fill-trash"
                style={{ width: `${computedStats.trashPct}%` }}
              />
            </div>
            <div style={{ textAlign: 'right', fontWeight: 700 }}>{computedStats.trash}</div>
          </div>
        </div>
      </div>

      {/* Tabla de Órdenes del Operador */}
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
          <strong style={{ fontSize: '14px', textTransform: 'uppercase' }}>
            📋 ÓRDENES TOCADAS POR EL OPERADOR {computedStats.operador} ({sortedOpOrders.length} DE{' '}
            {records.length} ÓRDENES)
          </strong>

          {!isOperador && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                flexWrap: 'wrap',
                fontSize: '12px',
              }}
            >
              <span style={{ color: 'var(--text-secondary)', fontWeight: 700 }}>
                Acción por defecto al tocar ID:
              </span>
              <select
                className="gtl-select"
                style={{ width: 'auto', padding: '6px 10px', fontWeight: 700 }}
                value={defaultOrderAction}
                onChange={(e) => {
                  setDefaultOrderAction(e.target.value);
                  setRowOrderActions({});
                }}
              >
                <option value="llenado">📝 Ver llenado (Default)</option>
                <option value="escuchar">🎧 Escuchar llamada</option>
              </select>
            </div>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '10px',
            alignItems: 'center',
            marginBottom: '12px',
          }}
        >
          <button
            type="button"
            className={`gtl-btn-secondary ${opOrderCategory === 'all' ? 'active' : ''}`}
            onClick={() => setOpOrderCategory('all')}
          >
            Todas ({records.length})
          </button>
          <button
            type="button"
            className={`gtl-btn-secondary ${opOrderCategory === 'approve' ? 'active' : ''}`}
            onClick={() => setOpOrderCategory('approve')}
          >
            🟢 Solo Ventas / Approve ({computedStats.ventas})
          </button>
          <button
            type="button"
            className={`gtl-btn-secondary ${opOrderCategory === 'reject' ? 'active' : ''}`}
            onClick={() => setOpOrderCategory('reject')}
          >
            🔴 Solo Rechazos / Reject ({computedStats.rechazos})
          </button>
          <button
            type="button"
            className={`gtl-btn-secondary ${opOrderCategory === 'trash' ? 'active' : ''}`}
            onClick={() => setOpOrderCategory('trash')}
          >
            🟤 Solo Trash ({computedStats.trash})
          </button>

          <div style={{ flex: 1, minWidth: '220px' }}>
            <input
              type="text"
              className="gtl-input"
              placeholder="🔍 Buscar por ID, sub-estatus (ej. 501, Muy caro), comentario o producto..."
              value={opOrderSearch}
              onChange={(e) => setOpOrderSearch(e.target.value)}
            />
          </div>
        </div>

        {/* Barra superior de Ordenamiento + Botón único Comentario */}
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
            Ordenar órdenes por:
          </span>

          <button
            type="button"
            className={`gtl-btn-secondary ${opOrderSortField === 'statusPriority' ? 'active' : ''}`}
            onClick={() => handleOpOrderSort('statusPriority')}
          >
            Estatus (Ventas → Rechazos → Trash){' '}
            {opOrderSortField === 'statusPriority' ? (opOrderSortDir === 'asc' ? '↓' : '↑') : ''}
          </button>

          <button
            type="button"
            className={`gtl-btn-secondary ${opOrderSortField === 'orderNumber' ? 'active' : ''}`}
            onClick={() => handleOpOrderSort('orderNumber')}
          >
            N° Orden{' '}
            {opOrderSortField === 'orderNumber'
              ? opOrderSortDir === 'desc'
                ? '↓ Recientes'
                : '↑ Antiguas'
              : ''}
          </button>

          <button
            type="button"
            className={`gtl-btn-secondary ${opOrderSortField === 'priceUsd' ? 'active' : ''}`}
            onClick={() => handleOpOrderSort('priceUsd')}
          >
            Check (USD){' '}
            {opOrderSortField === 'priceUsd'
              ? opOrderSortDir === 'desc'
                ? '↓ Mayor a menor'
                : '↑ Menor a mayor'
              : ''}
          </button>

          <button
            type="button"
            className={`gtl-btn-secondary ${opOrderSortField === 'finalPriceLocal' ? 'active' : ''}`}
            onClick={() => handleOpOrderSort('finalPriceLocal')}
          >
            Precio Local{' '}
            {opOrderSortField === 'finalPriceLocal'
              ? opOrderSortDir === 'desc'
                ? '↓ Mayor a menor'
                : '↑ Menor a mayor'
              : ''}
          </button>

          <button
            type="button"
            className={`gtl-btn-secondary ${opOrderSortField === 'country' ? 'active' : ''}`}
            onClick={() => handleOpOrderSort('country')}
          >
            País (A-Z){' '}
            {opOrderSortField === 'country'
              ? opOrderSortDir === 'asc'
                ? '↑ A-Z'
                : '↓ Z-A'
              : ''}
          </button>

          <button
            type="button"
            className={`gtl-btn-secondary ${showCommentCol ? 'active' : ''}`}
            style={{ marginLeft: 'auto' }}
            onClick={() => setShowCommentCol((v) => !v)}
            title="Mostrar u ocultar la columna de Comentarios de las órdenes"
          >
            💬 {showCommentCol ? 'Ocultar Comentario' : 'Comentario'}
          </button>
        </div>

        <div className="gtl-table-scroll-20">
          <table className="gtl-table">
            <thead>
              <tr>
                <th style={{ width: '55px', textAlign: 'center' }}>N°</th>
                <th style={{ textAlign: 'center' }}>ID</th>
                <th style={{ textAlign: 'center' }}>PAÍS</th>
                {showCommentCol && <th style={{ textAlign: 'center' }}>COMENTARIO</th>}
                <th style={{ textAlign: 'center', padding: 0, minWidth: '155px' }}>
                  <div style={{ padding: '6px 8px', borderBottom: '1px solid var(--border-color)' }}>
                    FECHA DE ENTREGA
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', fontSize: '11px' }}>
                    <span style={{ padding: '4px 6px', borderRight: '1px solid var(--border-color)' }}>
                      TO
                    </span>
                    <span style={{ padding: '4px 6px' }}>FROM</span>
                  </div>
                </th>
                <th style={{ textAlign: 'center' }}>PRODUCTO</th>
                <th style={{ textAlign: 'center' }}>ESTATUS</th>
                <th style={{ textAlign: 'center' }}>CHECK (USD)</th>
              </tr>
            </thead>
            <tbody>
              {sortedOpOrders.map((rec, idx) => {
                const orderId = String(rec.orderNumber || '').trim();
                const rowKey = `${orderId}_${idx}`;
                const selectedMode = rowOrderActions[rowKey] || defaultOrderAction;
                const statusLabel = formatOrderStatusLabel(rec);

                const toFormatted = formatUnixToDDMMYY(rec.to);
                const fromFormatted = formatUnixToDDMMYY(rec.from);
                const isDateMismatch = toFormatted !== fromFormatted;

                return (
                  <tr key={rowKey}>
                    <td style={{ textAlign: 'center', fontWeight: 800, color: 'var(--text-muted)' }}>
                      {idx + 1}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '8px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <OrderIdButton
                          orderId={orderId || `#${idx + 1}`}
                          userRole={userRole}
                          actionMode={selectedMode}
                          style={{ padding: '5px 10px', fontSize: '13px' }}
                        />

                        {onReportOrder && orderId && (
                          <button
                            type="button"
                            className="gtl-btn-secondary"
                            title="Reportar esta orden"
                            onClick={() =>
                              onReportOrder({
                                orderId,
                                campaign: rec.country || '',
                              })
                            }
                            style={{
                              padding: '5px 7px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              color: '#F43F5E',
                              borderColor: 'rgba(244, 63, 94, 0.3)',
                            }}
                          >
                            <Flag size={13} />
                          </button>
                        )}

                        {!isOperador && (
                          <select
                            value={selectedMode}
                            onChange={(e) => {
                              const newMode = e.target.value;
                              setRowOrderActions((prev) => ({
                                ...prev,
                                [rowKey]: newMode,
                              }));
                            }}
                            style={{
                              background: 'var(--bg-input)',
                              color: 'var(--text-secondary)',
                              border: '1px solid var(--border-color)',
                              borderRadius: '6px',
                              padding: '4px 8px',
                              fontSize: '11px',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            <option value="llenado">📝 Ver llenado</option>
                            <option value="escuchar">🎧 Escuchar</option>
                          </select>
                        )}
                      </div>
                    </td>
                    <td style={{ whiteSpace: 'nowrap', textAlign: 'center' }}>
                      {getFlag(rec.country)} {rec.country}
                    </td>

                    {showCommentCol && (
                      <td
                        style={{
                          maxWidth: '340px',
                          minWidth: '220px',
                          fontSize: '12px',
                          lineHeight: '1.4',
                          color: 'var(--text-primary)',
                          whiteSpace: 'normal',
                          wordBreak: 'break-word',
                          textAlign: 'center',
                        }}
                      >
                        {rec.comment || (
                          <span style={{ color: 'var(--text-muted)' }}>Sin comentario</span>
                        )}
                      </td>
                    )}

                    <td
                      style={{
                        padding: 0,
                        fontSize: '12px',
                        whiteSpace: 'nowrap',
                        background: isDateMismatch ? 'var(--badge-red-bg)' : 'transparent',
                        color: isDateMismatch ? 'var(--badge-red-text)' : 'inherit',
                        fontWeight: isDateMismatch ? 700 : 400,
                      }}
                      title={
                        isDateMismatch
                          ? `⚠️ Error: La fecha TO (${toFormatted}) no coincide con FROM (${fromFormatted})`
                          : ''
                      }
                    >
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '1fr 1fr',
                          textAlign: 'center',
                        }}
                      >
                        <span
                          style={{
                            padding: '8px 6px',
                            borderRight: `1px solid ${
                              isDateMismatch ? 'var(--badge-red-text)' : 'var(--border-color)'
                            }`,
                          }}
                        >
                          {toFormatted}
                        </span>
                        <span style={{ padding: '8px 6px' }}>{fromFormatted}</span>
                      </div>
                    </td>

                    <td
                      style={{
                        maxWidth: '280px',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        textAlign: 'center',
                      }}
                      title={rec.products}
                    >
                      {rec.products || '-'}
                    </td>

                    <td style={{ textAlign: 'center' }}>
                      <span
                        className={`gtl-badge ${
                          rec.category === 'approve'
                            ? 'gtl-badge-green'
                            : rec.category === 'reject'
                            ? 'gtl-badge-red'
                            : 'gtl-badge-amber'
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </td>

                    <td className="gtl-check-cell" style={{ textAlign: 'center' }}>
                      ${rec.category === 'approve' ? rec.priceUsd.toFixed(2) : '0.00'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={showCommentCol ? 5 : 4} style={{ textAlign: 'center' }}>
                  TOTAL ÓRDENES MOSTRADAS: {shownCounts.total}
                </td>
                <td colSpan={2} style={{ textAlign: 'center' }}>
                  🟢 Ventas: {shownCounts.ventas} &nbsp;|&nbsp; 🔴 Rechazos:{' '}
                  {shownCounts.rechazos} &nbsp;|&nbsp; 🟤 Trash: {shownCounts.trash}
                </td>
                <td className="gtl-check-cell" style={{ textAlign: 'center' }}>
                  ${shownAvgCheckUsd.toFixed(2)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
