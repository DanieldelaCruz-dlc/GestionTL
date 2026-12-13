import { useMemo, useState } from 'react';
import { X, ClipboardPaste, CheckCircle2, AlertCircle, Calendar, BarChart2 } from 'lucide-react';
import { supabase } from '../utils/supabaseClient';

const BI4_CODE_REGEX = /^(PEROP1AM|CO-OPERATOR|VE-OPERATOR|PERHR1AM)[A-Z0-9-]*-\d+/i;
const ANY_OP_CODE_REGEX = /(PEROP1AM|CO-OPERATOR|VE-OPERATOR|PERHR1AM)[A-Z0-9-]*-\d+/i;

function cleanBi4Code(rawCell) {
  const str = String(rawCell || '').replace(/\s+/g, '').trim().toUpperCase();
  const match = str.match(BI4_CODE_REGEX) || str.match(ANY_OP_CODE_REGEX);
  if (!match) return '';
  let code = match[0].toUpperCase();
  if (code.startsWith('CO-OPERATOR-')) {
    const inner = code.slice('CO-OPERATOR-'.length);
    if (/^(PEROP1AM|PERHR1AM)[A-Z0-9]*-\d+$/i.test(inner)) {
      code = inner;
    }
  }
  return code;
}

function parseEuroUsd(rawVal) {
  if (typeof rawVal === 'number') return Number.isFinite(rawVal) ? rawVal : 0;
  if (rawVal === null || rawVal === undefined) return 0;
  // Elimina $, espacios de miles (ej. "$4 729,26" -> "4729,26") y %
  let str = String(rawVal).replace(/[$%\s\u00A0]/g, '').trim();
  if (!str || str === '-') return 0;

  if (/,\d{1,2}$/.test(str)) {
    str = str.replace(/\./g, '').replace(',', '.');
  } else if (str.includes(',') && str.includes('.')) {
    if (str.lastIndexOf(',') > str.lastIndexOf('.')) {
      str = str.replace(/\./g, '').replace(',', '.');
    } else {
      str = str.replace(/,/g, '');
    }
  } else if (str.includes(',')) {
    str = str.replace(',', '.');
  }

  const num = parseFloat(str.replace(/[^\d.-]/g, ''));
  return Number.isFinite(num) ? num : 0;
}

function parseIntSafe(rawVal) {
  const str = String(rawVal ?? '').replace(/[\s\u00A0.,]/g, '').trim();
  if (!str || str === '-') return 0;
  const n = parseInt(str.replace(/[^\d-]/g, ''), 10);
  return Number.isFinite(n) ? n : 0;
}

function parseBi4Rows(text, periodKey) {
  if (!text || !text.trim()) return [];
  const lines = text.split(/\r?\n/);
  const map = new Map();

  for (const line of lines) {
    if (!line.trim()) continue;
    const cols = line.split('\t').map((c) => c.trim());
    const code = cleanBi4Code(cols[0]);
    if (!code) continue;

    // Columnas BI-4:
    // 0: operator_code, 1: total_leads, 8: approve_count, 9: approve_pct,
    // 10: reject_count, 12: auto_reject_count, 14: trash_count,
    // 16: avg_check_usd, 17: approved_income_usd
    const totalLeads = parseIntSafe(cols[1]);
    const approveCount = parseIntSafe(cols[8]);
    const approvePct = parseEuroUsd(cols[9]);
    const rejectCount = parseIntSafe(cols[10]);
    const autoRejectCount = parseIntSafe(cols[12]);
    const trashCount = parseIntSafe(cols[14]);

    // Buscar primera columna con $ a partir de col 16 (por si hay desplazamiento mínimo)
    let avgCheckUsd = parseEuroUsd(cols[16]);
    let approvedIncomeUsd = parseEuroUsd(cols[17]);
    if (!String(cols[16] || '').includes('$')) {
      const dollarIdx = cols.findIndex((c, idx) => idx >= 14 && String(c || '').includes('$'));
      if (dollarIdx !== -1) {
        avgCheckUsd = parseEuroUsd(cols[dollarIdx]);
        approvedIncomeUsd = parseEuroUsd(cols[dollarIdx + 1]);
      }
    }

    map.set(code, {
      period_key: periodKey,
      operator_code: code,
      total_leads: totalLeads,
      approve_count: approveCount,
      approve_pct: Number(approvePct.toFixed(2)),
      reject_count: rejectCount,
      auto_reject_count: autoRejectCount,
      trash_count: trashCount,
      avg_check_usd: Number(avgCheckUsd.toFixed(2)),
      approved_income_usd: Number(approvedIncomeUsd.toFixed(2)),
    });
  }

  return Array.from(map.values());
}

function parseVerticalBi97OrSimple(text, periodKey, defaultDay) {
  const rawLines = text.split(/\r?\n/);
  const dedup = new Map();
  let currentPeriod = periodKey;
  let currentDay = Number(defaultDay) || 1;

  for (const rawLine of rawLines) {
    if (!rawLine.trim()) continue;
    const cols = rawLine.split('\t').map((c) => c.trim());

    // Detectar fila de fecha YYYY-MM-DD (ej. "2026-12-01")
    const dateMatch = rawLine.match(/\b(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/);
    if (dateMatch) {
      currentPeriod = `${dateMatch[1]}-${dateMatch[2]}`;
      currentDay = parseInt(dateMatch[3], 10);
      if (cols.some((c) => c.includes('~'))) {
        continue;
      }
    }

    if (cols.some((c) => c.startsWith('~'))) continue;

    let opIdx = -1;
    let code = '';
    for (let c = 0; c < Math.min(cols.length, 2); c++) {
      const found = cleanBi4Code(cols[c]);
      if (found) {
        opIdx = c;
        code = found;
        break;
      }
    }
    if (!code) continue;

    let salesCount = null;
    if (cols.length >= 18) {
      const rawApprove = String(cols[opIdx + 17] ?? '').replace(/[\s\u00A0]/g, '').trim();
      if (/^-?\d+$/.test(rawApprove)) {
        salesCount = Math.max(0, parseInt(rawApprove, 10));
      }
    } else {
      for (let c = cols.length - 1; c > opIdx; c--) {
        const raw = String(cols[c] ?? '').replace(/[\s\u00A0]/g, '').trim();
        if (!raw || raw === '-') continue;
        if (/^-?\d+$/.test(raw)) {
          salesCount = Math.max(0, parseInt(raw, 10));
          break;
        }
      }
    }

    if (salesCount === null) continue;

    const key = `${currentPeriod}__${code}__${currentDay}`;
    dedup.set(key, {
      period_key: currentPeriod,
      operator_code: code,
      day_num: currentDay,
      sales_count: salesCount,
    });
  }

  return Array.from(dedup.values());
}

function parseDailySalesRows(text, periodKey, dailyMode, singleDay) {
  if (!text || !text.trim()) return [];

  // Protección: si tiene fechas YYYY-MM-DD o símbolos % (típico de BI-97),
  // nunca procesarlo como matriz horizontal 1..31; usar parser vertical BI-97.
  const looksLikeBi97 =
    /\b20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/.test(text) ||
    text.includes('%');

  if (dailyMode === 'single' || looksLikeBi97) {
    return parseVerticalBi97OrSimple(text, periodKey, singleDay);
  }

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.split('\t').map((c) => c.trim()))
    .filter((row) => row.some((c) => c !== ''));

  const dedup = new Map();

  // Modo B: Matriz horizontal de varios días (1..31)
  let dayMap = null;
  let startRow = 0;

  for (let r = 0; r < Math.min(lines.length, 4); r++) {
    const candidate = {};
    let count = 0;
    for (let c = 0; c < lines[r].length; c++) {
      const cell = lines[r][c];
      if (/^(0?[1-9]|[12]\d|3[01])$/.test(cell)) {
        candidate[c] = parseInt(cell, 10);
        count += 1;
      }
    }
    if (count >= 3) {
      dayMap = candidate;
      startRow = r + 1;
      break;
    }
  }

  for (let r = startRow; r < lines.length; r++) {
    const cols = lines[r];
    let opIdx = -1;
    let code = '';
    for (let c = 0; c < Math.min(cols.length, 4); c++) {
      const found = cleanBi4Code(cols[c]);
      if (found) {
        opIdx = c;
        code = found;
        break;
      }
    }
    if (!code) continue;

    for (let c = opIdx + 1; c < cols.length; c++) {
      const dayNum = dayMap ? dayMap[c] : c - opIdx;
      if (!dayNum || dayNum < 1 || dayNum > 31) continue;
      const raw = cols[c];
      if (!raw || raw === '-') continue;
      if (!/^\d+$/.test(raw.replace(/\s+/g, ''))) continue;

      const salesCount = parseInt(raw.replace(/\s+/g, ''), 10);
      const key = `${periodKey}__${code}__${dayNum}`;
      dedup.set(key, {
        period_key: periodKey,
        operator_code: code,
        day_num: dayNum,
        sales_count: salesCount,
      });
    }
  }

  return Array.from(dedup.values());
}

export default function ImportMonthlyModal({
  periodKey,
  periodLabel,
  onClose,
  onImported,
}) {
  const [activeTab, setActiveTab] = useState('bi4'); // 'bi4' | 'daily'
  const [bi4Text, setBi4Text] = useState('');
  const [dailyMode, setDailyMode] = useState('single'); // 'single' | 'matrix'
  const [singleDay, setSingleDay] = useState(() => new Date().getDate());
  const [dailyText, setDailyText] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const parsedBi4 = useMemo(
    () => parseBi4Rows(bi4Text, periodKey),
    [bi4Text, periodKey]
  );

  const parsedDaily = useMemo(
    () => parseDailySalesRows(dailyText, periodKey, dailyMode, singleDay),
    [dailyText, periodKey, dailyMode, singleDay]
  );

  const detectedDays = useMemo(() => {
    const set = new Set(parsedDaily.map((r) => r.day_num));
    return Array.from(set).sort((a, b) => a - b);
  }, [parsedDaily]);

  const handleSaveBi4 = async () => {
    if (!supabase || parsedBi4.length === 0) return;
    setSaving(true);
    setFeedback({ type: '', text: '' });

    try {
      const batchSize = 500;
      for (let i = 0; i < parsedBi4.length; i += batchSize) {
        const chunk = parsedBi4.slice(i, i + batchSize);
        const { error } = await supabase
          .from('monthly_bi4_summary')
          .upsert(chunk, { onConflict: 'period_key,operator_code' });
        if (error) throw error;
      }

      setFeedback({
        type: 'success',
        text: `Se guardaron ${parsedBi4.length} resúmenes mensuales de BI-4 para ${periodLabel}.`,
      });
      setBi4Text('');
      if (onImported) await onImported();
    } catch (err) {
      console.error('Error guardando monthly_bi4_summary:', err);
      setFeedback({
        type: 'error',
        text: err?.message || 'Error al guardar BI-4 mensual en Supabase.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDailyTextChange = (nextText) => {
    setDailyText(nextText);
    if (dailyMode === 'single' && nextText) {
      const dateMatch = nextText.match(/\b20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/);
      if (dateMatch) {
        const detectedDay = parseInt(dateMatch[2], 10);
        if (detectedDay >= 1 && detectedDay <= 31) {
          setSingleDay(detectedDay);
        }
      }
    }
  };

  const handleSaveDaily = async () => {
    if (!supabase || parsedDaily.length === 0) return;
    setSaving(true);
    setFeedback({ type: '', text: '' });

    try {
      const batchSize = 500;
      for (let i = 0; i < parsedDaily.length; i += batchSize) {
        const chunk = parsedDaily.slice(i, i + batchSize);
        const { error } = await supabase
          .from('monthly_daily_sales')
          .upsert(chunk, { onConflict: 'period_key,operator_code,day_num' });
        if (error) throw error;
      }

      setFeedback({
        type: 'success',
        text: `Se guardaron ${parsedDaily.length} registros diarios en ${detectedDays.length} día(s) (${detectedDays.join(', ')}) para ${periodLabel}.`,
      });
      setDailyText('');
      if (onImported) await onImported();
    } catch (err) {
      console.error('Error guardando monthly_daily_sales:', err);
      setFeedback({
        type: 'error',
        text: err?.message || 'Error al guardar ventas diarias en Supabase.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: 'rgba(2, 6, 23, 0.72)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px',
      }}
      onClick={onClose}
    >
      <div
        className="gtl-card"
        style={{
          width: '100%',
          maxWidth: '780px',
          maxHeight: '90vh',
          overflowY: 'auto',
          marginBottom: 0,
          borderColor: 'var(--accent-Warm)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            marginBottom: '16px',
          }}
        >
          <div>
            <strong style={{ fontSize: '16px', textTransform: 'uppercase' }}>
              Cargar Data Mensual — {periodLabel}
            </strong>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
              Pega directamente desde BI-4 o Google Sheets (separado por tabulaciones).
            </div>
          </div>

          <button
            type="button"
            className="gtl-btn-secondary"
            onClick={onClose}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
          >
            <X size={15} />
            <span>Cerrar</span>
          </button>
        </div>

        {/* Pestañas */}
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px' }}>
          <button
            type="button"
            className={`gtl-btn-secondary ${activeTab === 'bi4' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('bi4');
              setFeedback({ type: '', text: '' });
            }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <BarChart2 size={15} />
            <span>1. Pegar BI-4 Mensual (Current month)</span>
          </button>

          <button
            type="button"
            className={`gtl-btn-secondary ${activeTab === 'daily' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('daily');
              setFeedback({ type: '', text: '' });
            }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <Calendar size={15} />
            <span>2. Pegar Ventas Diarias (Días 1–31)</span>
          </button>
        </div>

        {activeTab === 'bi4' && (
          <div>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '12px',
                fontWeight: 700,
                color: 'var(--text-secondary)',
                marginBottom: '8px',
              }}
            >
              <ClipboardPaste size={14} color="var(--accent-Warm)" />
              <span>Pega aquí la tabla copiada de BI-4 (Lead Statuses Statistics - Current month)</span>
            </label>
            <textarea
              rows={8}
              className="gtl-input"
              style={{ fontFamily: 'monospace', fontSize: '12px', resize: 'vertical' }}
              placeholder="PEROP1AM-24039	120	...	54	45,00%	20	...	5	...	12	...	$82,97	$4 480,38"
              value={bi4Text}
              onChange={(e) => setBi4Text(e.target.value)}
            />

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px',
                marginTop: '14px',
              }}
            >
              <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--accent-Warm)' }}>
                Detectados {parsedBi4.length} operadores listos para guardar
              </span>
              <button
                type="button"
                className="gtl-btn-primary"
                disabled={saving || parsedBi4.length === 0}
                onClick={handleSaveBi4}
              >
                {saving ? 'Guardando...' : 'Guardar BI-4 en Supabase'}
              </button>
            </div>
          </div>
        )}

        {activeTab === 'daily' && (
          <div>
            <div
              style={{
                display: 'flex',
                gap: '10px',
                flexWrap: 'wrap',
                alignItems: 'center',
                marginBottom: '12px',
              }}
            >
              <select
                className="gtl-select"
                style={{ width: 'auto', fontWeight: 700 }}
                value={dailyMode}
                onChange={(e) => setDailyMode(e.target.value)}
              >
                <option value="single">Modo A: Un solo día (Corte diario BDM)</option>
                <option value="matrix">Modo B: Matriz de varios días (Ventas_Mes)</option>
              </select>

              {dailyMode === 'single' && (
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)' }}>
                    Día del mes:
                  </span>
                  <select
                    className="gtl-select"
                    style={{ width: 'auto', fontWeight: 700 }}
                    value={singleDay}
                    onChange={(e) => setSingleDay(Number(e.target.value))}
                  >
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                      <option key={d} value={d}>
                        Día {d}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <textarea
              rows={8}
              className="gtl-input"
              style={{ fontFamily: 'monospace', fontSize: '12px', resize: 'vertical' }}
              placeholder={
                dailyMode === 'single'
                  ? 'PEROP1AM-24039\t18\nPEROP1AM-40593\t14'
                  : 'PEROP1AM\t1\t2\t3\t4...\nPEROP1AM-24039\t12\t15\t18\t10...'
              }
              value={dailyText}
              onChange={(e) => handleDailyTextChange(e.target.value)}
            />

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px',
                marginTop: '14px',
              }}
            >
              <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--accent-Warm)' }}>
                {parsedDaily.length > 0
                  ? `Detectados ${parsedDaily.length} registros en ${detectedDays.length} día(s) (Días: ${detectedDays.join(', ')}) — Listo para guardar`
                  : 'Pega los datos de BI-97 o de Ventas_Mes para previsualizar'}
              </span>
              <button
                type="button"
                className="gtl-btn-primary"
                disabled={saving || parsedDaily.length === 0}
                onClick={handleSaveDaily}
              >
                {saving ? 'Guardando...' : 'Guardar Ventas Diarias'}
              </button>
            </div>
          </div>
        )}

        {feedback.text && (
          <div
            style={{
              marginTop: '14px',
              padding: '10px 14px',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              background:
                feedback.type === 'error' ? 'var(--badge-red-bg)' : 'var(--badge-green-bg)',
              color:
                feedback.type === 'error' ? 'var(--badge-red-text)' : 'var(--badge-green-text)',
            }}
          >
            {feedback.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
            <span>{feedback.text}</span>
          </div>
        )}
      </div>
    </div>
  );
}
