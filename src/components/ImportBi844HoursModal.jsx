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

function parseBi844MultiDay(text, fallbackDate) {
  if (!text || !text.trim()) return [];
  const lines = text.split(/\r?\n/);
  const dedup = new Map();
  let currentDate = fallbackDate;

  for (const rawLine of lines) {
    if (!rawLine.trim()) continue;
    const cols = rawLine.split('\t').map((c) => c.trim());

    const dateMatch = rawLine.match(/\b(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/);
    if (dateMatch) {
      currentDate = dateMatch[0];
      continue;
    }

    if (cols.some((c) => c.startsWith('~'))) continue;

    let opIdx = -1;
    let code = '';
    for (let c = 0; c < Math.min(cols.length, 2); c++) {
      const found = cleanOpCode(cols[c]);
      if (found) {
        opIdx = c;
        code = found;
        break;
      }
    }
    if (!code) continue;

    const totalTime = normalizeHMS(cols[opIdx + 1]);
    if (!totalTime || totalTime === '00:00:00') continue;

    const saveTime = normalizeHMS(cols[opIdx + 6]) || '00:00:00';

    const key = `${code}__${currentDate}`;
    dedup.set(key, {
      operator_code: code,
      work_date: currentDate,
      total_time: totalTime,
      save_time: saveTime,
    });
  }

  return Array.from(dedup.values());
}

export default function ImportBi844HoursModal({ onClose, onImported }) {
  const [fallbackDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [rawText, setRawText] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const parsedRows = useMemo(
    () => parseBi844MultiDay(rawText, fallbackDate),
    [rawText, fallbackDate]
  );

  const previewMeta = useMemo(() => {
    const dates = Array.from(new Set(parsedRows.map((r) => r.work_date))).sort();
    return {
      count: parsedRows.length,
      daysCount: dates.length,
      minDate: dates[0] || '',
      maxDate: dates[dates.length - 1] || '',
    };
  }, [parsedRows]);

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
              <span>Cargar Horas (BI-844 Multi-día)</span>
            </strong>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '3px' }}>
              Pega directamente la tabla de BI-844 (1 día o rango completo de fechas YYYY-MM-DD).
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
              ? `Detectados ${previewMeta.count} registros en ${previewMeta.daysCount} días (del ${previewMeta.minDate} al ${previewMeta.maxDate})`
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
