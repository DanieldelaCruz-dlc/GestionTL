import { useMemo, useState } from 'react';
import { Upload, ClipboardPaste, Database, CheckCircle2, AlertCircle, Calendar } from 'lucide-react';
import { readExcelRawMatrix } from '../utils/readExcel';
import { supabase } from '../utils/supabaseClient';

const OP_CODE_REGEX = /(PEROP|CO-OPERATOR|PERHR)[A-Z0-9-]*-\d+/i;

function normalizeOpCode(rawCell) {
  const str = String(rawCell || '').replace(/\s+/g, '').trim().toUpperCase();
  const match = str.match(OP_CODE_REGEX);
  if (!match) return '';
  let code = match[0].toUpperCase();
  if (code.startsWith('CO-OPERATOR-')) {
    const inner = code.slice('CO-OPERATOR-'.length);
    if (/^(PEROP|PERHR)[A-Z0-9]*-\d+$/i.test(inner)) {
      code = inner;
    }
  }
  return code;
}

function parseTimeToHMS(rawVal) {
  if (typeof rawVal === 'number' && rawVal > 0 && rawVal < 1) {
    const totalSec = Math.round(rawVal * 86400);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  const str = String(rawVal ?? '').trim();
  if (!str || str === '-' || str === '0') return '';
  const match = str.match(/^(\d{1,3}):(\d{1,2})(?::(\d{1,2}))?$/);
  if (!match) return '';
  const h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  const s = match[3] !== undefined ? parseInt(match[3], 10) : 0;
  if (h === 0 && m === 0 && s === 0) return '';
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function parseMatrixFromText(text) {
  if (!text || !text.trim()) return [];
  return text
    .split(/\r?\n/)
    .map((line) => line.split('\t').map((c) => c.trim()))
    .filter((row) => row.some((c) => c !== ''));
}

function detectFormat(rawRows) {
  if (!rawRows || rawRows.length === 0) return 'daily';

  // Revisar si alguna de las primeras 3 filas tiene >= 5 encabezados numéricos de día (1..31)
  for (let r = 0; r < Math.min(rawRows.length, 3); r++) {
    let dayCols = 0;
    for (let c = 0; c < rawRows[r].length; c++) {
      const cell = String(rawRows[r][c] || '').trim();
      if (/^(0?[1-9]|[12]\d|3[01])$/.test(cell)) {
        dayCols += 1;
      }
    }
    if (dayCols >= 5) return 'monthly';
  }

  // O si hay filas de operador con >= 8 valores de tiempo en la misma fila
  for (let r = 0; r < Math.min(rawRows.length, 20); r++) {
    let timeCount = 0;
    for (let c = 0; c < rawRows[r].length; c++) {
      if (parseTimeToHMS(rawRows[r][c])) timeCount += 1;
    }
    if (timeCount >= 8) return 'monthly';
  }

  return 'daily';
}

function parseHoursRows(rawRows, formatMode, dailyDate, monthNum, yearNum) {
  if (!rawRows || rawRows.length === 0) return [];

  const mode = formatMode === 'auto' ? detectFormat(rawRows) : formatMode;
  const dedupMap = new Map();

  if (mode === 'daily') {
    for (let r = 0; r < rawRows.length; r++) {
      const row = rawRows[r];
      let opCol = -1;
      let opCode = '';
      for (let c = 0; c < row.length; c++) {
        const code = normalizeOpCode(row[c]);
        if (code) {
          opCol = c;
          opCode = code;
          break;
        }
      }
      if (!opCode) continue;

      let totalTime = '';
      for (let c = opCol + 1; c < row.length; c++) {
        const hms = parseTimeToHMS(row[c]);
        if (hms) {
          totalTime = hms;
          break;
        }
      }
      if (!totalTime) continue;

      const key = `${opCode}__${dailyDate}`;
      dedupMap.set(key, {
        operator_code: opCode,
        work_date: dailyDate,
        total_time: totalTime,
      });
    }
  } else {
    // Formato B: Matriz mensual (ej. Hrs Rusia)
    // Detectar fila de encabezados con días 01..31 si existe
    let dayMap = null;
    let startRow = 0;
    for (let r = 0; r < Math.min(rawRows.length, 4); r++) {
      const candidate = {};
      let count = 0;
      for (let c = 0; c < rawRows[r].length; c++) {
        const cell = String(rawRows[r][c] || '').trim();
        if (/^(0?[1-9]|[12]\d|3[01])$/.test(cell)) {
          candidate[c] = parseInt(cell, 10);
          count += 1;
        }
      }
      if (count >= 5) {
        dayMap = candidate;
        startRow = r + 1;
        break;
      }
    }

    for (let r = startRow; r < rawRows.length; r++) {
      const row = rawRows[r];
      let opCol = -1;
      let opCode = '';
      for (let c = 0; c < Math.min(row.length, 4); c++) {
        const code = normalizeOpCode(row[c]);
        if (code) {
          opCol = c;
          opCode = code;
          break;
        }
      }
      if (!opCode) continue;

      for (let c = opCol + 1; c < row.length; c++) {
        const dayNum = dayMap ? dayMap[c] : c - opCol;
        if (!dayNum || dayNum < 1 || dayNum > 31) continue;
        const hms = parseTimeToHMS(row[c]);
        if (!hms) continue;

        const workDate = `${yearNum}-${String(monthNum).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
        const key = `${opCode}__${workDate}`;
        dedupMap.set(key, {
          operator_code: opCode,
          work_date: workDate,
          total_time: hms,
        });
      }
    }
  }

  return Array.from(dedupMap.values());
}

export default function ImportHoursCard() {
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);

  const [pastedText, setPastedText] = useState('');
  const [fileMatrix, setFileMatrix] = useState([]);
  const [fileName, setFileName] = useState('');
  const [formatMode, setFormatMode] = useState('auto'); // 'auto' | 'daily' | 'monthly'
  const [dailyDate, setDailyDate] = useState(todayStr);
  const [monthNum, setMonthNum] = useState(now.getMonth() + 1);
  const [yearNum, setYearNum] = useState(now.getFullYear());
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const activeMatrix = useMemo(() => {
    if (pastedText.trim()) return parseMatrixFromText(pastedText);
    return fileMatrix;
  }, [pastedText, fileMatrix]);

  const detectedFormat = useMemo(() => {
    if (formatMode !== 'auto') return formatMode;
    return detectFormat(activeMatrix);
  }, [formatMode, activeMatrix]);

  const parsedRecords = useMemo(() => {
    return parseHoursRows(activeMatrix, formatMode, dailyDate, monthNum, yearNum);
  }, [activeMatrix, formatMode, dailyDate, monthNum, yearNum]);

  const uniqueOperatorsCount = useMemo(() => {
    return new Set(parsedRecords.map((r) => r.operator_code)).size;
  }, [parsedRecords]);

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback({ type: '', text: '' });
    try {
      const matrix = await readExcelRawMatrix(file);
      setFileMatrix(matrix);
      setFileName(file.name);
      setPastedText('');
    } catch (err) {
      setFeedback({
        type: 'error',
        text: `Error al leer ${file.name}: ${err.message}`,
      });
    }
  };

  const handleSaveToSupabase = async () => {
    if (!supabase) {
      setFeedback({ type: 'error', text: 'Supabase no está configurado.' });
      return;
    }
    if (parsedRecords.length === 0) {
      setFeedback({
        type: 'error',
        text: 'No se detectaron registros válidos de horas para guardar.',
      });
      return;
    }

    setSaving(true);
    setFeedback({ type: '', text: '' });

    try {
      const batchSize = 500;
      for (let i = 0; i < parsedRecords.length; i += batchSize) {
        const chunk = parsedRecords.slice(i, i + batchSize);
        const { error } = await supabase
          .from('operator_hours')
          .upsert(chunk, { onConflict: 'operator_code,work_date' });
        if (error) throw error;
      }

      setFeedback({
        type: 'success',
        text: `Se guardaron ${parsedRecords.length} registros de ${uniqueOperatorsCount} operadores correctamente.`,
      });
      setPastedText('');
      setFileMatrix([]);
      setFileName('');
    } catch (err) {
      console.error('Error al guardar horas en Supabase:', err);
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
        marginTop: '16px',
        paddingTop: '16px',
        borderTop: '1px solid var(--border-color)',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px',
          marginBottom: '12px',
        }}
      >
        <strong
          style={{
            fontSize: '13px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            textTransform: 'uppercase',
          }}
        >
          <Database size={15} color="var(--accent-Warm)" />
          <span>Importar Horas Privadas a Supabase (Planilla / BI)</span>
        </strong>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            className="gtl-select"
            style={{ width: 'auto', padding: '6px 10px', fontSize: '12px', fontWeight: 700 }}
            value={formatMode}
            onChange={(e) => setFormatMode(e.target.value)}
          >
            <option value="auto">
              Detección Automática ({detectedFormat === 'monthly' ? 'Matriz Mensual' : 'Corte Diario'})
            </option>
            <option value="daily">Formato A: Corte Diario (BI-844)</option>
            <option value="monthly">Formato B: Matriz Mensual (Hrs Rusia)</option>
          </select>

          {detectedFormat === 'daily' ? (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Calendar size={14} color="var(--accent-Warm)" />
              <input
                type="date"
                className="gtl-input"
                style={{ width: 'auto', padding: '6px 10px', fontSize: '12px' }}
                value={dailyDate}
                onChange={(e) => setDailyDate(e.target.value)}
              />
            </div>
          ) : (
            <div style={{ display: 'inline-flex', gap: '6px' }}>
              <select
                className="gtl-select"
                style={{ width: 'auto', padding: '6px 10px', fontSize: '12px' }}
                value={monthNum}
                onChange={(e) => setMonthNum(Number(e.target.value))}
              >
                {[
                  'Enero',
                  'Febrero',
                  'Marzo',
                  'Abril',
                  'Mayo',
                  'Junio',
                  'Julio',
                  'Agosto',
                  'Septiembre',
                  'Octubre',
                  'Noviembre',
                  'Diciembre',
                ].map((name, idx) => (
                  <option key={name} value={idx + 1}>
                    {name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                className="gtl-input"
                style={{ width: '85px', padding: '6px 10px', fontSize: '12px' }}
                value={yearNum}
                onChange={(e) => setYearNum(Number(e.target.value))}
              />
            </div>
          )}
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: '12px',
          marginBottom: '12px',
        }}
      >
        <div>
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '11px',
              color: 'var(--text-secondary)',
              marginBottom: '6px',
              fontWeight: 700,
            }}
          >
            <ClipboardPaste size={13} color="var(--accent-Warm)" />
            <span>1. PEGAR DIRECTO DESDE EXCEL / BI (TABULADO)</span>
          </label>
          <textarea
            rows={4}
            className="gtl-input"
            style={{ fontFamily: 'monospace', fontSize: '11px', resize: 'vertical' }}
            placeholder="Pega aquí con Ctrl+V filas de BI-844 o de la matriz mensual..."
            value={pastedText}
            onChange={(e) => {
              setPastedText(e.target.value);
              if (e.target.value.trim()) {
                setFileMatrix([]);
                setFileName('');
              }
            }}
          />
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            background: 'var(--bg-elevated)',
            padding: '12px',
            borderRadius: '10px',
            border: '1px solid var(--border-color)',
          }}
        >
          <div>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '11px',
                color: 'var(--text-secondary)',
                marginBottom: '8px',
                fontWeight: 700,
              }}
            >
              <Upload size={13} color="var(--accent-Warm)" />
              <span>2. O SUBIR ARCHIVO LOCAL (.XLSX / .CSV)</span>
            </label>
            <input
              type="file"
              accept=".xls,.xlsx,.csv"
              onChange={handleFileChange}
              style={{ fontSize: '12px', width: '100%' }}
            />
            {fileName && (
              <div style={{ fontSize: '11px', color: 'var(--accent-Warm)', marginTop: '6px', fontWeight: 700 }}>
                Archivo cargado: {fileName}
              </div>
            )}
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '10px',
              marginTop: '12px',
              flexWrap: 'wrap',
            }}
          >
            <span style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: 600 }}>
              Detectados: <strong style={{ color: 'var(--accent-Warm)' }}>{parsedRecords.length}</strong> registros (
              <strong>{uniqueOperatorsCount}</strong> ops)
            </span>
            <button
              type="button"
              className="gtl-btn-primary"
              disabled={saving || parsedRecords.length === 0}
              onClick={handleSaveToSupabase}
            >
              {saving ? 'Guardando...' : 'Guardar Horas en Supabase'}
            </button>
          </div>
        </div>
      </div>

      {feedback.text && (
        <div
          style={{
            padding: '10px 14px',
            borderRadius: '8px',
            fontSize: '12px',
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
          {feedback.type === 'error' ? <AlertCircle size={15} /> : <CheckCircle2 size={15} />}
          <span>{feedback.text}</span>
        </div>
      )}
    </div>
  );
}
