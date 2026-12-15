import { useMemo, useState } from 'react';
import { X, ClipboardPaste, CheckCircle2, AlertCircle, Clock } from 'lucide-react';
import { supabase } from '../utils/supabaseClient';

const OP_CODE_REGEX = /(PEROP1AM|CO-OPERATOR|VE-OPERATOR|PERHR1AM)[A-Z0-9-]*-\d+/i;

function cleanOpCode(rawCell) {
  const str = String(rawCell || '').replace(/\s+/g, '').trim().toUpperCase();
  const match = str.match(OP_CODE_REGEX);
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

function normalizeHMS(rawVal) {
  const str = String(rawVal ?? '').trim();
  if (!str || str === '-' || str === '0') return '';
  const match = str.match(/^(\d{1,3}):(\d{1,2})(?::(\d{1,2}))?$/);
  if (!match) return '';
  const h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  const s = match[3] !== undefined ? parseInt(match[3], 10) : 0;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function parseBi844Rows(text, importMode, selectedDateIso) {
  if (!text || !text.trim()) return [];
  const lines = text.split(/\r?\n/);
  const dedup = new Map();
  let currentDate = selectedDateIso;

  for (const rawLine of lines) {
    if (!rawLine.trim()) continue;
    const cols = rawLine.includes('\t')
      ? rawLine.split('\t').map((c) => c.trim())
      : rawLine.trim().split(/\s{2,}/).map((c) => c.trim());

    // 1. Detectar fecha YYYY-MM-DD en cualquier columna (NO hacer continue todavía)
    const dateMatch = rawLine.match(
      /(\b20\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])\b)/
    );
    if (dateMatch) {
      currentDate = dateMatch[1];
    }

    // 2. Detectar código de operador en las primeras 3 columnas (0, 1 o 2)
    let opIdx = -1;
    let code = '';
    for (let c = 0; c < Math.min(cols.length, 3); c++) {
      const found = cleanOpCode(cols[c]);
      if (found) {
        opIdx = c;
        code = found;
        break;
      }
    }
    if (!code) continue;

    // 3. Extraer total_time (inmediatamente a la derecha) y save_time (+6 si existe)
    const totalTime = normalizeHMS(cols[opIdx + 1]);
    if (!totalTime || totalTime === '00:00:00') continue;

    const saveTime = normalizeHMS(cols[opIdx + 6]) || '';

    // 4. Asignar fecha según modo
    const workDate = importMode === 'single' ? selectedDateIso : currentDate;
    if (!workDate) continue;

    // 5. Deduplicar quedándonos con el último registro por (operator_code, work_date)
    const key = `${code}__${workDate}`;
    dedup.set(key, {
      operator_code: code,
      work_date: workDate,
      total_time: totalTime,
      save_time: saveTime,
    });
  }

  return Array.from(dedup.values());
}

const DAYS_OPTIONS = Array.from({ length: 31 }, (_, i) => i + 1);

export default function ImportBi844HoursModal({
  onClose,
  onImported,
  defaultYear,
  defaultMonth,
}) {
  const [importMode, setImportMode] = useState('single'); // 'single' | 'multi'
  const [selectedDay, setSelectedDay] = useState(() => new Date().getDate());
  const [rawText, setRawText] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const targetYear = defaultYear || new Date().getFullYear();
  const targetMonth = defaultMonth || new Date().getMonth() + 1;
  const maxDaysInMonth = new Date(targetYear, targetMonth, 0).getDate();
  const clampedDay = Math.min(selectedDay, maxDaysInMonth);
  const selectedDateIso = `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(
    clampedDay
  ).padStart(2, '0')}`;

  const parsedRows = useMemo(
    () => parseBi844Rows(rawText, importMode, selectedDateIso),
    [rawText, importMode, selectedDateIso]
  );

  const previewMeta = useMemo(() => {
    const dates = Array.from(new Set(parsedRows.map((r) => r.work_date))).sort();
    return {
      count: parsedRows.length,
      daysCount: dates.length,
      minDate: dates[0] || selectedDateIso,
      maxDate: dates[dates.length - 1] || selectedDateIso,
    };
  }, [parsedRows, selectedDateIso]);

  const handleSave = async () => {
    if (!supabase || parsedRows.length === 0) return;
    setSaving(true);
    setFeedback({ type: '', text: '' });

    try {
      const batchSize = 500;
      for (let i = 0; i < parsedRows.length; i += batchSize) {
        const chunk = parsedRows.slice(i, i + batchSize);
        const { error } = await supabase
          .from('operator_hours')
          .upsert(chunk, { onConflict: 'operator_code,work_date' });
        if (error) throw error;
      }

      setFeedback({
        type: 'success',
        text: `Se guardaron ${previewMeta.count} registros en ${previewMeta.daysCount} días (${previewMeta.minDate} al ${previewMeta.maxDate}).`,
      });
      setRawText('');
      if (onImported) await onImported();
    } catch (err) {
      console.error('Error guardando BI-844 en operator_hours:', err);
      setFeedback({
        type: 'error',
        text: err?.message || 'Error al guardar horas en Supabase.',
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
          maxWidth: '760px',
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
            marginBottom: '14px',
          }}
        >
          <div>
            <strong
              style={{
                fontSize: '16px',
                textTransform: 'uppercase',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <Clock size={17} color="var(--accent-Warm)" />
              <span>Cargar Horas (BI-844)</span>
            </strong>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '3px' }}>
              Pega directamente la tabla de BI-844 (día a día o rango completo de fechas).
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

        {/* Selector de Modo y Día del mes */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '10px',
            marginBottom: '12px',
          }}
        >
          <select
            className="gtl-select"
            style={{ flex: '1 1 260px', fontWeight: 700 }}
            value={importMode}
            onChange={(e) => setImportMode(e.target.value)}
          >
            <option value="single">Modo A: Un solo día (Día a día BI-844)</option>
            <option value="multi">Modo B: Varios días de corrido (Rango BI-844)</option>
          </select>

          {importMode === 'single' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)' }}>
                Día del mes:
              </span>
              <select
                className="gtl-select"
                style={{ width: 'auto', fontWeight: 700 }}
                value={clampedDay}
                onChange={(e) => setSelectedDay(Number(e.target.value))}
              >
                {DAYS_OPTIONS.filter((d) => d <= maxDaysInMonth).map((d) => (
                  <option key={d} value={d}>
                    Día {d}
                  </option>
                ))}
              </select>
              <span className="gtl-pill" style={{ fontSize: '11px', fontFamily: 'monospace' }}>
                {selectedDateIso}
              </span>
            </div>
          )}
        </div>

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
          <span>Pega aquí con Ctrl+V las filas de BI-844</span>
        </label>

        <textarea
          rows={9}
          className="gtl-input"
          style={{ fontFamily: 'monospace', fontSize: '12px', resize: 'vertical' }}
          placeholder="2026-12-01&#9;~&#10;&#9;PEROP1AM-24039&#9;07:25:59&#9;...&#9;00:12:10"
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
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
            {previewMeta.count > 0
              ? importMode === 'single'
                ? `Detectados ${previewMeta.count} operadores para el ${selectedDateIso} — Listo para guardar`
                : `Detectados ${previewMeta.count} registros en ${previewMeta.daysCount} días (del ${previewMeta.minDate} al ${previewMeta.maxDate}) — Listo para guardar`
              : 'Pega las filas de BI-844 para previsualizar'}
          </span>

          <button
            type="button"
            className="gtl-btn-primary"
            disabled={saving || parsedRows.length === 0}
            onClick={handleSave}
          >
            {saving ? 'Guardando...' : 'Guardar Horas en Supabase'}
          </button>
        </div>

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
