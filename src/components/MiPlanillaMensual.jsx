import { useEffect, useMemo, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { supabase } from '../utils/supabaseClient';

const DAYS_01_31 = Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0'));

function getDayCellBadgeStyle(rawVal) {
  const val = String(rawVal || '').trim();
  const upper = val.toUpperCase();
  if (!val || val === '-') {
    return { bg: 'transparent', color: 'var(--text-muted)', border: '1px solid transparent' };
  }
  if (upper === '9' || upper === '8') {
    return {
      bg: 'var(--badge-green-bg)',
      color: 'var(--badge-green-text)',
      border: '1px solid rgba(16, 185, 129, 0.25)',
    };
  }
  if (/^[1-7]$/.test(upper)) {
    return {
      bg: 'var(--badge-amber-bg)',
      color: 'var(--badge-amber-text)',
      border: '1px solid rgba(245, 158, 11, 0.25)',
    };
  }
  if (upper === 'OFF') {
    return {
      bg: 'rgba(148, 163, 184, 0.16)',
      color: 'var(--text-secondary)',
      border: '1px solid rgba(148, 163, 184, 0.28)',
    };
  }
  if (upper === 'FA') {
    return {
      bg: 'var(--badge-red-bg)',
      color: 'var(--badge-red-text)',
      border: '1px solid rgba(244, 63, 94, 0.35)',
    };
  }
  return {
    bg: 'rgba(99, 102, 241, 0.18)',
    color: '#818CF8',
    border: '1px solid rgba(99, 102, 241, 0.32)',
  };
}

function summarizeDays(daysObj = {}) {
  let workedDays = 0;
  let totalHours = 0;
  let offDays = 0;
  let absences = 0;
  let permits = 0;

  DAYS_01_31.forEach((d) => {
    const val = String(daysObj[d] || '').trim();
    if (!val) return;
    const upper = val.toUpperCase();
    if (/^\d+(\.\d+)?$/.test(upper)) {
      const n = parseFloat(upper);
      if (n > 0) {
        workedDays += 1;
        totalHours += n;
      }
    } else if (upper === 'OFF') {
      offDays += 1;
    } else if (upper === 'FA') {
      absences += 1;
    } else if (['DM', 'VA', 'LM', 'FE', 'S'].includes(upper)) {
      permits += 1;
    }
  });

  return { workedDays, totalHours, offDays, absences, permits };
}

export default function MiPlanillaMensual({
  operatorCode = '',
  planillaSheetData = [],
}) {
  const [selectedSnapshotMonth, setSelectedSnapshotMonth] = useState('live');
  const [archivedMonths, setArchivedMonths] = useState([]);
  const [snapshotRow, setSnapshotRow] = useState(null);
  const [loadingSnapshot, setLoadingSnapshot] = useState(false);

  const cleanCode = String(operatorCode || '').trim().toUpperCase();

  useEffect(() => {
    if (!supabase) return;
    let mounted = true;
    supabase
      .from('planilla_monthly_snapshots')
      .select('period_month')
      .order('period_month', { ascending: false })
      .then(({ data, error }) => {
        if (!mounted || error || !Array.isArray(data)) return;
        const unique = Array.from(
          new Set(data.map((r) => r.period_month).filter(Boolean))
        ).sort((a, b) => b.localeCompare(a));
        setArchivedMonths(unique);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (selectedSnapshotMonth === 'live' || !supabase || !cleanCode) {
      setSnapshotRow(null);
      return;
    }

    let mounted = true;
    setLoadingSnapshot(true);
    supabase
      .from('planilla_monthly_snapshots')
      .select('*')
      .eq('period_month', selectedSnapshotMonth)
      .eq('operator_code', cleanCode)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!mounted) return;
        setSnapshotRow(!error && data ? data : null);
        setLoadingSnapshot(false);
      });

    return () => {
      mounted = false;
    };
  }, [selectedSnapshotMonth, cleanCode]);

  const record = useMemo(() => {
    if (!cleanCode) return null;
    if (selectedSnapshotMonth === 'live') {
      const found = planillaSheetData.find(
        (r) => String(r.operatorCode || '').trim().toUpperCase() === cleanCode
      );
      if (!found) return null;
      return {
        operatorCode: found.operatorCode,
        asesor: found.asesor,
        teamLeader: found.teamLeader,
        descanso: found.descanso,
        horario: found.horario,
        days: found.days || {},
        summary: summarizeDays(found.days || {}),
      };
    }

    if (!snapshotRow) return null;
    return {
      operatorCode: snapshotRow.operator_code,
      asesor: snapshotRow.operator_name,
      teamLeader: snapshotRow.team_leader,
      descanso: snapshotRow.descanso,
      horario: snapshotRow.horario,
      days: snapshotRow.days_data || {},
      summary: summarizeDays(snapshotRow.days_data || {}),
    };
  }, [cleanCode, selectedSnapshotMonth, planillaSheetData, snapshotRow]);

  return (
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
        <strong
          style={{
            fontSize: '14px',
            textTransform: 'uppercase',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '7px',
          }}
        >
          <CalendarDays size={16} color="var(--accent-Warm)" />
          <span>Mi Planilla Mensual</span>
        </strong>

        <select
          className="gtl-select"
          style={{ width: 'auto', minWidth: '220px', fontWeight: 700 }}
          value={selectedSnapshotMonth}
          onChange={(e) => setSelectedSnapshotMonth(e.target.value)}
        >
          <option value="live">Mes Actual</option>
          {archivedMonths.map((m) => (
            <option key={m} value={m}>
              {m} (Respaldado)
            </option>
          ))}
        </select>
      </div>

      {loadingSnapshot ? (
        <div style={{ textAlign: 'center', padding: '26px', color: 'var(--text-secondary)' }}>
          Cargando planilla mensual...
        </div>
      ) : !record ? (
        <div
          style={{
            textAlign: 'center',
            padding: '28px 16px',
            color: 'var(--text-secondary)',
            background: 'var(--bg-elevated)',
            borderRadius: '10px',
            border: '1px dashed var(--border-color)',
            fontWeight: 600,
          }}
        >
          No hay registros de planilla para tu usuario en este mes
        </div>
      ) : (
        <>
          <div className="gtl-kpi-grid" style={{ marginBottom: '16px', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))' }}>
            <div className="gtl-kpi-card">
              <div className="gtl-kpi-label">Días Trabajados</div>
              <div className="gtl-kpi-value" style={{ color: 'var(--badge-green-text)' }}>
                {record.summary.workedDays}
              </div>
              <div className="gtl-kpi-sub">Con horas registradas</div>
            </div>
            <div className="gtl-kpi-card">
              <div className="gtl-kpi-label">Total Horas</div>
              <div className="gtl-kpi-value" style={{ color: 'var(--accent-Warm)' }}>
                {record.summary.totalHours}h
              </div>
              <div className="gtl-kpi-sub">Acumulado mensual</div>
            </div>
            <div className="gtl-kpi-card">
              <div className="gtl-kpi-label">Descansos (OFF)</div>
              <div className="gtl-kpi-value" style={{ color: 'var(--text-secondary)' }}>
                {record.summary.offDays}
              </div>
              <div className="gtl-kpi-sub">Días libres</div>
            </div>
            <div className="gtl-kpi-card">
              <div className="gtl-kpi-label">Faltas (Fa)</div>
              <div
                className="gtl-kpi-value"
                style={{
                  color:
                    record.summary.absences > 0
                      ? 'var(--badge-red-text)'
                      : 'var(--badge-green-text)',
                }}
              >
                {record.summary.absences}
              </div>
              <div className="gtl-kpi-sub">Inasistencias</div>
            </div>
            <div className="gtl-kpi-card">
              <div className="gtl-kpi-label">Permisos</div>
              <div className="gtl-kpi-value" style={{ color: '#818CF8' }}>
                {record.summary.permits}
              </div>
              <div className="gtl-kpi-sub">DM / VA / LM / Fe</div>
            </div>
          </div>

          <div
            style={{
              padding: '14px',
              borderRadius: '10px',
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-color)',
            }}
          >
            <strong
              style={{
                display: 'block',
                fontSize: '13px',
                textTransform: 'uppercase',
                marginBottom: '12px',
              }}
            >
              Detalle Diario (01 al 31)
            </strong>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(74px, 1fr))',
                gap: '8px',
              }}
            >
              {DAYS_01_31.map((d) => {
                const val = record.days?.[d] || '';
                const st = getDayCellBadgeStyle(val);
                return (
                  <div
                    key={d}
                    style={{
                      borderRadius: '10px',
                      padding: '8px 6px',
                      textAlign: 'center',
                      background: val ? st.bg : 'var(--bg-input)',
                      border: val ? st.border : '1px solid var(--border-color)',
                    }}
                  >
                    <div style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)' }}>
                      Día {d}
                    </div>
                    <div
                      style={{
                        fontSize: '15px',
                        fontWeight: 800,
                        marginTop: '4px',
                        color: val ? st.color : 'var(--text-muted)',
                      }}
                    >
                      {val || '-'}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
