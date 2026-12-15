import { useMemo } from 'react';
import { Calendar } from 'lucide-react';
import OrderIdButton from './OrderIdButton';

const AREA_STYLES = {
  gestion: {
    label: 'Gestión / Auditoría',
    borderColor: '#F43F5E',
    badgeBg: 'var(--badge-red-bg)',
    badgeText: 'var(--badge-red-text)',
  },
  tipificacion: {
    label: 'Tipificación',
    borderColor: '#F59E0B',
    badgeBg: 'var(--badge-amber-bg)',
    badgeText: 'var(--badge-amber-text)',
  },
  verificacion: {
    label: 'Verificación',
    borderColor: '#06B6D4',
    badgeBg: 'rgba(6, 182, 212, 0.16)',
    badgeText: '#06B6D4',
  },
};

export default function ResponsiveErrorCards({
  items = [],
  userRole = 'operador',
  emptyMessage = 'Sin fallos registrados.',
}) {
  const groupedByDate = useMemo(() => {
    const dateMap = new Map();

    items.forEach((item) => {
      const dateKey = item.formattedDate || item.fecha || '-';
      if (!dateMap.has(dateKey)) {
        dateMap.set(dateKey, {
          dateLabel: dateKey,
          totalCount: 0,
          areasMap: new Map(),
        });
      }
      const dateGroup = dateMap.get(dateKey);
      dateGroup.totalCount += 1;

      const areaKey = item.categoria || 'gestion';
      if (!dateGroup.areasMap.has(areaKey)) {
        const cfg = AREA_STYLES[areaKey] || AREA_STYLES.gestion;
        dateGroup.areasMap.set(areaKey, {
          areaKey,
          areaLabel: item.categoriaLabel || cfg.label,
          style: cfg,
          items: [],
        });
      }
      dateGroup.areasMap.get(areaKey).items.push(item);
    });

    return Array.from(dateMap.values()).map((d) => ({
      ...d,
      areas: Array.from(d.areasMap.values()),
    }));
  }, [items]);

  if (groupedByDate.length === 0) {
    return (
      <div
        className="gtl-mobile-error-cards"
        style={{
          textAlign: 'center',
          padding: '22px 12px',
          color: 'var(--text-secondary)',
          fontSize: '13px',
          fontWeight: 600,
        }}
      >
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="gtl-mobile-error-cards">
      {groupedByDate.map((dateGroup) => (
        <div
          key={dateGroup.dateLabel}
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          {/* Nivel 1: Encabezado por Fecha */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
              padding: '6px 10px',
              borderRadius: '8px',
              background: 'rgba(6, 182, 212, 0.1)',
              border: '1px solid rgba(6, 182, 212, 0.25)',
              fontSize: '13px',
              fontWeight: 800,
              color: 'var(--text-primary)',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Calendar size={14} color="var(--accent-Warm)" />
              <span>{dateGroup.dateLabel}</span>
            </span>
            <span style={{ fontSize: '12px', color: 'var(--accent-Warm)' }}>
              {dateGroup.totalCount} {dateGroup.totalCount === 1 ? 'fallo' : 'fallos'}
            </span>
          </div>

          {/* Nivel 2: Cajas agrupadas por Área */}
          {dateGroup.areas.map((areaGroup) => (
            <div
              key={`${dateGroup.dateLabel}_${areaGroup.areaKey}`}
              style={{
                borderRadius: '10px',
                border: '1px solid var(--border-color)',
                borderLeft: `4px solid ${areaGroup.style.borderColor}`,
                background: 'var(--bg-elevated)',
                padding: '10px 12px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
              }}
            >
              <div>
                <span
                  className="gtl-badge"
                  style={{
                    background: areaGroup.style.badgeBg,
                    color: areaGroup.style.badgeText,
                    fontSize: '12px',
                    fontWeight: 800,
                  }}
                >
                  {areaGroup.areaLabel} ({areaGroup.items.length})
                </span>
              </div>

              {areaGroup.items.map((item, idx) => (
                <div
                  key={item.id || `${item.orderId}_${idx}`}
                  style={{
                    paddingTop: idx > 0 ? '10px' : 0,
                    borderTop: idx > 0 ? '1px solid var(--border-color)' : 'none',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '8px',
                    }}
                  >
                    <OrderIdButton orderId={item.orderId} userRole={userRole} />
                    <span
                      style={{
                        fontSize: '13px',
                        fontWeight: 700,
                        color: 'var(--text-primary)',
                        whiteSpace: 'normal',
                        wordBreak: 'break-word',
                      }}
                    >
                      {item.detalleFallo || item.tipoFallo || '-'}
                    </span>
                  </div>

                  <div
                    style={{
                      width: '100%',
                      fontSize: '13px',
                      color: 'var(--text-secondary)',
                      whiteSpace: 'normal',
                      wordBreak: 'break-word',
                      lineHeight: 1.45,
                    }}
                  >
                    {item.explicacion || item.detalleFallo || '-'}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
