import { useEffect, useMemo, useRef, useState } from 'react';
import html2canvas from 'html2canvas';
import { Camera, Download, Copy, Check, Crown, AlertCircle } from 'lucide-react';

const INCIDENCIA_SUGGESTIONS = [
  'Tiempo completo.',
  'Se queda a completar su tiempo.',
  'Se le adiciona 5 min por reunión y capacitación.',
  'Se le adiciona 15 min por reunión y capacitación.',
  'Se le adiciona tiempo por problemas técnicos.',
  'Se retira por cuestiones de salud.',
];

const TEAMS_HEADER_BASE =
  'Buenas tardes Sr. Umberto Nunez se anexa el informe de ventas de los operadores';

const DEFAULT_TEAMS_CLOSING =
  'A los operadores con menor productividad se les está haciendo el seguimiento respectivo presionándolos para que objecionen en cada llamada y así poder concretar ventas.\nDe igual manera se le hace un seguimiento general al equipo para controlar el tiempo save y verificar que realicen una buena gestión respecto al llenado y tipificación para mandar cada orden al status correcto.';

function normalizeTlStorageKey(tlName) {
  return (
    String(tlName || 'TODOS')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_') || 'TODOS'
  );
}

function formatExtraDurationText(minutes) {
  const mins = Math.round(Number(minutes) || 0);
  if (mins <= 0) return '';
  if (mins < 60) return `${mins} min`;
  if (mins === 60) return '1 hr';
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${h} hr y ${rem} min` : `${h} hr`;
}

function buildAutoIncidencia(extraMinutes, extraReason) {
  const mins = Math.round(Number(extraMinutes) || 0);
  if (mins <= 0) return '';
  const dur = formatExtraDurationText(mins);
  const cleanReason = String(extraReason || '').trim();
  if (cleanReason && cleanReason.toLowerCase() !== 'feedback') {
    return `Se le adiciona ${dur} por ${cleanReason.toLowerCase()}.`;
  }
  return `Se le adiciona ${dur} por reunión y capacitación.`;
}

function formatCampaignsPhrase(campaigns = []) {
  if (campaigns.length === 0) return 'en la Campaña';
  if (campaigns.length === 1) return `en la Campaña ${campaigns[0]}`;
  if (campaigns.length === 2) return `en las Campañas ${campaigns[0]} y ${campaigns[1]}`;
  return `en las Campañas ${campaigns.slice(0, -1).join(', ')} y ${campaigns[campaigns.length - 1]}`;
}

function readJsonFromStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function readTextFromStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw !== null ? raw : fallback;
  } catch {
    return fallback;
  }
}

function getLimaNowInfo() {
  const now = new Date();
  let isoDate = '';
  let displayDate = '';
  let displayTime = '';
  try {
    isoDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Lima',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
    displayDate = new Intl.DateTimeFormat('es-PE', {
      timeZone: 'America/Lima',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(now);
    displayTime = new Intl.DateTimeFormat('es-PE', {
      timeZone: 'America/Lima',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(now);
  } catch {
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    isoDate = `${y}-${m}-${d}`;
    displayDate = `${d}/${m}/${y}`;
    displayTime = now.toLocaleTimeString('es-PE');
  }
  return { isoDate, displayDate, displayTime };
}

function formatSignedSecondsToHMS(signedSec) {
  const isNeg = signedSec < 0;
  const abs = Math.abs(Math.round(signedSec));
  const h = Math.floor(abs / 3600);
  const m = Math.floor((abs % 3600) / 60);
  const s = abs % 60;
  return `${isNeg ? '-' : ''}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function parseTimeToSeconds(timeVal) {
  const str = String(timeVal ?? '').trim();
  if (!str || str === '-' || str === '0') return 0;
  const parts = str.split(':').map((p) => parseInt(p, 10));
  if (parts.length < 2 || parts.some((n) => isNaN(n))) return 0;
  return (parts[0] || 0) * 3600 + (parts[1] || 0) * 60 + (parts[2] || 0);
}

function getTeamShortName(tlName) {
  const clean = String(tlName || '').trim();
  if (!clean || clean === 'Todos') return 'EQUIPO';
  const first = clean.split(/\s+/)[0];
  return first.toUpperCase();
}

function getVentasCellColors(ventas, meta) {
  if (meta <= 0) {
    return { bg: '#f1f5f9', color: '#0f172a' };
  }
  const ratio = ventas / meta;
  if (ratio >= 0.85) {
    return { bg: '#bbf7d0', color: '#14532d' };
  }
  if (ratio >= 0.5) {
    return { bg: '#fef08a', color: '#713f12' };
  }
  return { bg: '#fecaca', color: '#7f1d1d' };
}

export default function ReporteCierre({
  rows = [],
  teamLeadersList = [],
  selectedTL = 'Todos',
  onChangeTL,
  adjustmentsMap = {},
}) {
  const reportTableRef = useRef(null);
  const [clockInfo, setClockInfo] = useState(() => getLimaNowInfo());
  const [isCapturing, setIsCapturing] = useState(false);
  const [imgStatus, setImgStatus] = useState(''); // '' | 'copied' | 'downloaded' | 'error'
  const [imgMsg, setImgMsg] = useState('');
  const [textCopied, setTextCopied] = useState(false);
  const [bulkIncidencia, setBulkIncidencia] = useState('');

  const tlKey = normalizeTlStorageKey(selectedTL);
  const incidenciasStorageKey = `gtl_cierre_incidencias_${tlKey}_${clockInfo.isoDate}`;
  const teamsClosingStorageKey = `gtl_cierre_texto_${tlKey}`;

  const [incidenciasByKey, setIncidenciasByKey] = useState(() => ({
    [incidenciasStorageKey]: readJsonFromStorage(incidenciasStorageKey, {}),
  }));
  const incidenciasMap = useMemo(
    () =>
      incidenciasByKey[incidenciasStorageKey] !== undefined
        ? incidenciasByKey[incidenciasStorageKey]
        : readJsonFromStorage(incidenciasStorageKey, {}),
    [incidenciasByKey, incidenciasStorageKey]
  );

  const [teamsClosingByKey, setTeamsClosingByKey] = useState(() => ({
    [teamsClosingStorageKey]: readTextFromStorage(teamsClosingStorageKey, DEFAULT_TEAMS_CLOSING),
  }));
  const teamsClosing =
    teamsClosingByKey[teamsClosingStorageKey] !== undefined
      ? teamsClosingByKey[teamsClosingStorageKey]
      : readTextFromStorage(teamsClosingStorageKey, DEFAULT_TEAMS_CLOSING);

  const setTeamsClosing = (val) => {
    setTeamsClosingByKey((prev) => ({
      ...prev,
      [teamsClosingStorageKey]: val,
    }));
    try {
      localStorage.setItem(teamsClosingStorageKey, val);
    } catch {
      // Silencioso
    }
  };

  // Actualizar reloj en vivo cada segundo (America/Lima)
  useEffect(() => {
    const id = setInterval(() => {
      setClockInfo(getLimaNowInfo());
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const sortedReportRows = useMemo(() => {
    return [...rows]
      .map((row) => {
        const codeUpper = String(row.usuario || '').trim().toUpperCase();
        const ventas = Number(row.ventas) || 0;
        const objetivo = Number(row.meta) || 0;
        const faltan = Math.max(0, objetivo - ventas);
        const timeStr = String(row.time || '00:00:00').trim() || '00:00:00';
        const saveStr = String(row.save || '00:00:00').trim() || '00:00:00';
        const timeSeconds = parseTimeToSeconds(timeStr);
        const adj = adjustmentsMap[codeUpper] || { extra_minutes: 0, reason: '' };
        const extraMinutes = Number(adj.extra_minutes ?? row.extraMinutes) || 0;
        const extraReason = adj.reason || row.extraReason || '';
        const remainingSigned = 8 * 3600 - timeSeconds - extraMinutes * 60;
        const tiempoRestante = formatSignedSecondsToHMS(remainingSigned);
        const marcaciones =
          row.marcaciones !== undefined && String(row.marcaciones).trim() !== ''
            ? String(row.marcaciones).trim()
            : '-';

        const autoSuggestion = buildAutoIncidencia(extraMinutes, extraReason);

        const incidencia =
          incidenciasMap[codeUpper] !== undefined
            ? incidenciasMap[codeUpper]
            : autoSuggestion;

        return {
          ...row,
          codeUpper,
          ventas,
          objetivo,
          faltan,
          timeStr,
          saveStr,
          timeSeconds,
          remainingSigned,
          tiempoRestante,
          marcaciones,
          incidencia,
        };
      })
      .sort((a, b) => {
        if (b.ventas !== a.ventas) return b.ventas - a.ventas;
        return String(a.operador || '').localeCompare(String(b.operador || ''), 'es');
      });
  }, [rows, adjustmentsMap, incidenciasMap]);

  const totals = useMemo(() => {
    return sortedReportRows.reduce(
      (acc, r) => {
        acc.ventas += r.ventas;
        acc.objetivo += r.objetivo;
        acc.faltan += r.faltan;
        return acc;
      },
      { ventas: 0, objetivo: 0, faltan: 0 }
    );
  }, [sortedReportRows]);

  const teamLabel = `TEAM ${getTeamShortName(selectedTL)}`;

  const uniqueCampaigns = useMemo(() => {
    const set = new Set();
    sortedReportRows.forEach((r) => {
      const c = String(r.campana || '').trim().toUpperCase();
      if (!c || c === '-' || c.startsWith('SIN PROG')) return;
      set.add(c);
    });
    return Array.from(set);
  }, [sortedReportRows]);

  const teamsMessage = useMemo(() => {
    const headerLine = `${TEAMS_HEADER_BASE} ${formatCampaignsPhrase(uniqueCampaigns)}`;
    const lines = sortedReportRows.map(
      (r) => `${String(r.operador || r.codeUpper).trim()}   ${r.codeUpper}   ${r.ventas}`
    );
    return [headerLine, '', ...lines, '', teamsClosing.trim()].filter(
      (line, idx, arr) => !(line === '' && arr[idx - 1] === '')
    ).join('\n');
  }, [sortedReportRows, teamsClosing, uniqueCampaigns]);

  const captureCanvas = async () => {
    if (!reportTableRef.current) return null;
    setIsCapturing(true);
    // Esperar un frame para que los <input> cambien a <span>
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    try {
      const canvas = await html2canvas(reportTableRef.current, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
      });
      return canvas;
    } finally {
      setIsCapturing(false);
    }
  };

  const handleCopyImage = async () => {
    setImgStatus('');
    setImgMsg('');
    try {
      const canvas = await captureCanvas();
      if (!canvas) return;
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('No se pudo generar el PNG.');

      if (navigator.clipboard && typeof window.ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
        setImgStatus('copied');
        setImgMsg('Imagen copiada al portapapeles.');
      } else {
        throw new Error('Tu navegador no permite copiar imágenes directamente. Usa Descargar PNG.');
      }
    } catch (err) {
      setImgStatus('error');
      setImgMsg(err?.message || 'No se pudo copiar la imagen. Usa Descargar PNG.');
    } finally {
      setTimeout(() => {
        setImgStatus('');
        setImgMsg('');
      }, 3200);
    }
  };

  const handleDownloadPng = async () => {
    setImgStatus('');
    setImgMsg('');
    try {
      const canvas = await captureCanvas();
      if (!canvas) return;
      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      const safeTeam = getTeamShortName(selectedTL).replace(/[^A-Z0-9_-]/gi, '_');
      link.download = `reporte-cierre-TEAM-${safeTeam}-${clockInfo.isoDate}.png`;
      link.href = dataUrl;
      link.click();
      setImgStatus('downloaded');
      setImgMsg('PNG descargado correctamente.');
    } catch (err) {
      setImgStatus('error');
      setImgMsg(err?.message || 'No se pudo descargar el PNG.');
    } finally {
      setTimeout(() => {
        setImgStatus('');
        setImgMsg('');
      }, 2800);
    }
  };

  const handleCopyTeamsText = async () => {
    try {
      await navigator.clipboard.writeText(teamsMessage);
      setTextCopied(true);
      setTimeout(() => setTextCopied(false), 2200);
    } catch {
      // Silencioso si el navegador bloquea el portapapeles
    }
  };

  const saveIncidenciasMap = (nextMap) => {
    setIncidenciasByKey((prev) => ({
      ...prev,
      [incidenciasStorageKey]: nextMap,
    }));
    try {
      localStorage.setItem(incidenciasStorageKey, JSON.stringify(nextMap));
    } catch {
      // Silencioso
    }
  };

  const handleIncidenciaChange = (codeUpper, val) => {
    saveIncidenciasMap({ ...incidenciasMap, [codeUpper]: val });
  };

  const handleApplyBulkAll = () => {
    const val = bulkIncidencia.trim();
    if (!val || sortedReportRows.length === 0) return;
    const nextMap = { ...incidenciasMap };
    sortedReportRows.forEach((row) => {
      nextMap[row.codeUpper] = val;
    });
    saveIncidenciasMap(nextMap);
  };

  const handleApplyBulkEmpty = () => {
    const val = bulkIncidencia.trim();
    if (!val || sortedReportRows.length === 0) return;
    const nextMap = { ...incidenciasMap };
    sortedReportRows.forEach((row) => {
      if (!String(row.incidencia || '').trim()) {
        nextMap[row.codeUpper] = val;
      }
    });
    saveIncidenciasMap(nextMap);
  };

  const handleClearIncidencias = () => {
    if (sortedReportRows.length === 0) return;
    const nextMap = { ...incidenciasMap };
    sortedReportRows.forEach((row) => {
      nextMap[row.codeUpper] = '';
    });
    saveIncidenciasMap(nextMap);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', width: '100%' }}>
      {/* BARRA DE ACCIONES RÁPIDAS */}
      <div className="gtl-card" style={{ marginBottom: 0 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Crown size={15} color="var(--accent-Warm)" />
              <select
                className="gtl-select"
                value={selectedTL}
                onChange={(e) => onChangeTL?.(e.target.value)}
                style={{ width: 'auto', minWidth: '190px', fontWeight: 700 }}
              >
                <option value="Todos">Todos los Team Leaders</option>
                {teamLeadersList.map((tl) => (
                  <option key={tl} value={tl}>
                    {tl}
                  </option>
                ))}
              </select>
            </div>

            {selectedTL === 'Todos' && (
              <span
                className="gtl-badge gtl-badge-amber"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '11.5px', padding: '5px 10px' }}
              >
                <AlertCircle size={13} />
                <span>Selecciona un Team Leader para el cierre</span>
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="gtl-btn-primary"
              onClick={handleCopyImage}
              disabled={isCapturing || sortedReportRows.length === 0}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12.5px' }}
            >
              <Camera size={14} />
              <span>{imgStatus === 'copied' ? '✅ Imagen copiada' : '📸 Copiar Imagen del Cuadro'}</span>
            </button>

            <button
              type="button"
              className="gtl-btn-secondary"
              onClick={handleDownloadPng}
              disabled={isCapturing || sortedReportRows.length === 0}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12.5px' }}
            >
              <Download size={14} />
              <span>⬇️ Descargar PNG</span>
            </button>

            <button
              type="button"
              className="gtl-btn-secondary"
              onClick={handleCopyTeamsText}
              disabled={sortedReportRows.length === 0}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', fontWeight: 700 }}
            >
              {textCopied ? <Check size={14} /> : <Copy size={14} />}
              <span>{textCopied ? '✅ Texto copiado' : '📋 Copiar Texto para Teams'}</span>
            </button>
          </div>
        </div>

        {imgMsg && (
          <div
            style={{
              marginTop: '10px',
              padding: '7px 11px',
              borderRadius: '8px',
              fontSize: '12px',
              fontWeight: 700,
              background: imgStatus === 'error' ? 'var(--badge-red-bg)' : 'var(--badge-green-bg)',
              color: imgStatus === 'error' ? 'var(--badge-red-text)' : 'var(--badge-green-text)',
            }}
          >
            {imgMsg}
          </div>
        )}
      </div>

      {/* DATALIST DE INCIDENCIAS FRECUENTES */}
      <datalist id="gtl-cierre-incidencias-list">
        {INCIDENCIA_SUGGESTIONS.map((item) => (
          <option key={item} value={item} />
        ))}
      </datalist>

      {/* BARRA RÁPIDA DE INCIDENCIA MASIVA (FUERA DE LA CAPTURA PNG) */}
      <div
        className="gtl-card"
        data-html2canvas-ignore="true"
        style={{
          marginBottom: 0,
          padding: '12px 16px',
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '8px',
        }}
      >
        <input
          type="text"
          list="gtl-cierre-incidencias-list"
          className="gtl-input"
          value={bulkIncidencia}
          onChange={(e) => setBulkIncidencia(e.target.value)}
          placeholder="Incidencia para todo el equipo..."
          style={{ flex: 1, minWidth: '220px', fontSize: '12.5px' }}
        />

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="gtl-btn-primary"
            disabled={!bulkIncidencia.trim() || sortedReportRows.length === 0}
            onClick={handleApplyBulkAll}
            style={{ fontSize: '12px', padding: '7px 12px' }}
          >
            Aplicar a todo el equipo
          </button>

          <button
            type="button"
            className="gtl-btn-secondary"
            disabled={!bulkIncidencia.trim() || sortedReportRows.length === 0}
            onClick={handleApplyBulkEmpty}
            style={{ fontSize: '12px', padding: '7px 12px' }}
          >
            Solo a vacíos
          </button>

          <button
            type="button"
            className="gtl-btn-secondary"
            disabled={sortedReportRows.length === 0}
            onClick={handleClearIncidencias}
            style={{
              fontSize: '12px',
              padding: '7px 10px',
              color: 'var(--text-muted)',
            }}
          >
            Limpiar incidencias
          </button>
        </div>
      </div>

      {/* CUADRO ESTANDARIZADO PARA CAPTURA EN PNG */}
      <div className="gtl-card" style={{ marginBottom: 0, overflowX: 'auto', padding: '14px' }}>
        <div
          ref={reportTableRef}
          style={{
            background: '#ffffff',
            color: '#0f172a',
            borderRadius: '6px',
            overflow: 'hidden',
            border: '1px solid #cbd5e1',
            fontFamily: 'Inter, Segoe UI, Arial, sans-serif',
            minWidth: '1060px',
          }}
        >
          {/* Cabecera del cuadro */}
          <div
            style={{
              display: 'flex',
              alignItems: 'stretch',
              justifyContent: 'space-between',
              background: '#2c5f72',
              color: '#ffffff',
              fontWeight: 800,
              fontSize: '15px',
              letterSpacing: '0.03em',
            }}
          >
            <div style={{ padding: '10px 18px', flex: 1 }}>
              {teamLabel}
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0',
                fontSize: '13px',
                fontFamily: 'monospace',
              }}
            >
              <div style={{ padding: '10px 16px', borderLeft: '1px solid rgba(255,255,255,0.28)', background: '#234c5b' }}>
                {clockInfo.displayDate}
              </div>
              <div style={{ padding: '10px 16px', borderLeft: '1px solid rgba(255,255,255,0.28)', background: '#1c3d49' }}>
                {clockInfo.displayTime}
              </div>
            </div>
          </div>

          {/* Tabla oficial */}
          <table
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              fontSize: '11.5px',
              color: '#0f172a',
            }}
          >
            <thead>
              <tr style={{ background: '#e2e8f0', color: '#0f172a', fontWeight: 800, fontSize: '10.5px', textTransform: 'uppercase' }}>
                <th style={{ border: '1px solid #cbd5e1', padding: '7px 5px', width: '32px', textAlign: 'center' }}>#</th>
                <th style={{ border: '1px solid #cbd5e1', padding: '7px 8px', textAlign: 'left', minWidth: '175px' }}>OPERADOR</th>
                <th style={{ border: '1px solid #cbd5e1', padding: '7px 6px', textAlign: 'center', width: '116px' }}>USER</th>
                <th style={{ border: '1px solid #cbd5e1', padding: '7px 6px', textAlign: 'center', width: '88px' }}>CAMPAÑA</th>
                <th style={{ border: '1px solid #cbd5e1', padding: '7px 5px', textAlign: 'center', width: '62px' }}>VENTAS</th>
                <th style={{ border: '1px solid #cbd5e1', padding: '7px 5px', textAlign: 'center', width: '68px' }}>OBJETIVO</th>
                <th style={{ border: '1px solid #cbd5e1', padding: '7px 5px', textAlign: 'center', width: '58px' }}>FALTAN</th>
                <th style={{ border: '1px solid #cbd5e1', padding: '7px 5px', textAlign: 'center', width: '88px' }}>MARCACIONES</th>
                <th style={{ border: '1px solid #cbd5e1', padding: '7px 5px', textAlign: 'center', width: '78px' }}>TIEMPO</th>
                <th style={{ border: '1px solid #cbd5e1', padding: '7px 5px', textAlign: 'center', width: '86px' }}>TIEMPO RESTANTE</th>
                <th style={{ border: '1px solid #cbd5e1', padding: '7px 5px', textAlign: 'center', width: '72px' }}>SAVE</th>
                <th style={{ border: '1px solid #cbd5e1', padding: '7px 8px', textAlign: 'left', minWidth: '215px' }}>INCIDENCIA DE TIEMPO</th>
              </tr>
            </thead>
            <tbody>
              {sortedReportRows.length === 0 ? (
                <tr>
                  <td colSpan={12} style={{ textAlign: 'center', padding: '20px', color: '#64748b', border: '1px solid #cbd5e1' }}>
                    No hay operadores para el Team Leader seleccionado.
                  </td>
                </tr>
              ) : (
                sortedReportRows.map((row, idx) => {
                  const ventasColors = getVentasCellColors(row.ventas, row.objetivo);
                  const underMinTime = row.timeSeconds > 0 && row.timeSeconds < 8 * 3600;
                  const rowBg = idx % 2 === 0 ? '#ffffff' : '#f8fafc';
                  return (
                    <tr key={row.codeUpper} style={{ background: rowBg }}>
                      <td style={{ border: '1px solid #cbd5e1', padding: '6px 5px', textAlign: 'center', fontWeight: 700, color: '#475569' }}>
                        {idx + 1}
                      </td>
                      <td style={{ border: '1px solid #cbd5e1', padding: '6px 8px', fontWeight: 700, whiteSpace: 'nowrap' }}>
                        {row.operador}
                      </td>
                      <td style={{ border: '1px solid #cbd5e1', padding: '6px 6px', textAlign: 'center', fontFamily: 'monospace', fontSize: '11px', color: '#334155' }}>
                        {row.codeUpper}
                      </td>
                      <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'center' }}>
                        <span
                          style={{
                            display: 'inline-block',
                            background: '#881337',
                            color: '#ffffff',
                            fontWeight: 800,
                            fontSize: '10px',
                            padding: '2px 8px',
                            borderRadius: '4px',
                            letterSpacing: '0.03em',
                          }}
                        >
                          {String(row.campana || '-').toUpperCase()}
                        </span>
                      </td>
                      <td
                        style={{
                          border: '1px solid #cbd5e1',
                          padding: '6px 5px',
                          textAlign: 'center',
                          fontWeight: 800,
                          background: ventasColors.bg,
                          color: ventasColors.color,
                        }}
                      >
                        {row.ventas}
                      </td>
                      <td style={{ border: '1px solid #cbd5e1', padding: '6px 5px', textAlign: 'center', fontWeight: 700 }}>
                        {row.objetivo}
                      </td>
                      <td
                        style={{
                          border: '1px solid #cbd5e1',
                          padding: '6px 5px',
                          textAlign: 'center',
                          fontWeight: 700,
                          color: row.faltan <= 0 ? '#15803d' : '#b45309',
                        }}
                      >
                        {row.faltan}
                      </td>
                      {(() => {
                        const marcNum = parseFloat(String(row.marcaciones || '').replace(',', '.'));
                        const hasMarcNum = Number.isFinite(marcNum);
                        const isHigh = hasMarcNum && marcNum >= 2.0;
                        const isLow = hasMarcNum && marcNum < 2.0;
                        return (
                          <td
                            style={{
                              border: '1px solid #cbd5e1',
                              padding: '6px 5px',
                              textAlign: 'center',
                              fontFamily: 'monospace',
                              fontWeight: 800,
                              background: isHigh ? '#ef4444' : isLow ? '#bbf7d0' : undefined,
                              color: isHigh ? '#ffffff' : isLow ? '#14532d' : '#0f172a',
                            }}
                          >
                            {row.marcaciones}
                          </td>
                        );
                      })()}
                      <td
                        style={{
                          border: '1px solid #cbd5e1',
                          padding: '6px 5px',
                          textAlign: 'center',
                          fontFamily: 'monospace',
                          fontWeight: 700,
                          color: underMinTime ? '#b91c1c' : '#0f172a',
                          background: underMinTime ? '#fee2e2' : undefined,
                        }}
                      >
                        {row.timeStr}
                      </td>
                      <td
                        style={{
                          border: '1px solid #cbd5e1',
                          padding: '6px 5px',
                          textAlign: 'center',
                          fontFamily: 'monospace',
                          fontWeight: 700,
                          color: row.remainingSigned < 0 ? '#15803d' : '#334155',
                        }}
                      >
                        {row.tiempoRestante}
                      </td>
                      <td style={{ border: '1px solid #cbd5e1', padding: '6px 5px', textAlign: 'center', fontFamily: 'monospace', fontWeight: 700 }}>
                        {row.saveStr}
                      </td>
                      <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'left' }}>
                        {isCapturing ? (
                          <span style={{ fontSize: '11px', color: '#0f172a', display: 'block', lineHeight: 1.3 }}>
                            {row.incidencia}
                          </span>
                        ) : (
                          <input
                            type="text"
                            list="gtl-cierre-incidencias-list"
                            value={row.incidencia}
                            onChange={(e) => handleIncidenciaChange(row.codeUpper, e.target.value)}
                            placeholder="Escribir incidencia..."
                            style={{
                              width: '100%',
                              boxSizing: 'border-box',
                              border: '1px solid #cbd5e1',
                              borderRadius: '4px',
                              padding: '3px 6px',
                              fontSize: '11px',
                              background: '#ffffff',
                              color: '#0f172a',
                            }}
                          />
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {sortedReportRows.length > 0 && (
              <tfoot>
                <tr style={{ background: '#e2e8f0', fontWeight: 800, fontSize: '12px', color: '#0f172a' }}>
                  <td colSpan={4} style={{ border: '1px solid #cbd5e1', padding: '7px 10px', textAlign: 'right', letterSpacing: '0.04em' }}>
                    TOTAL
                  </td>
                  <td style={{ border: '1px solid #cbd5e1', padding: '7px 5px', textAlign: 'center', color: '#14532d', background: '#bbf7d0' }}>
                    {totals.ventas}
                  </td>
                  <td style={{ border: '1px solid #cbd5e1', padding: '7px 5px', textAlign: 'center' }}>
                    {totals.objetivo}
                  </td>
                  <td style={{ border: '1px solid #cbd5e1', padding: '7px 5px', textAlign: 'center', color: '#92400e' }}>
                    {totals.faltan}
                  </td>
                  <td colSpan={5} style={{ border: '1px solid #cbd5e1', padding: '7px 8px' }} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* GENERADOR DE TEXTO PARA TEAMS */}
      <div className="gtl-card" style={{ marginBottom: 0 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px',
            marginBottom: '10px',
          }}
        >
          <strong style={{ fontSize: '13.5px', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
            📋 Texto para Teams (Vista previa)
          </strong>
          <button
            type="button"
            className="gtl-btn-primary"
            onClick={handleCopyTeamsText}
            disabled={sortedReportRows.length === 0}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', padding: '6px 12px' }}
          >
            {textCopied ? <Check size={14} /> : <Copy size={14} />}
            <span>{textCopied ? '✅ Texto copiado' : '📋 Copiar Texto para Teams'}</span>
          </button>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
            gap: '12px',
          }}
        >
          <div>
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '5px', textTransform: 'uppercase' }}>
              Mensaje completo generado
            </label>
            <textarea
              readOnly
              className="gtl-input"
              rows={9}
              value={teamsMessage}
              style={{ width: '100%', fontFamily: 'monospace', fontSize: '12px', lineHeight: 1.45, resize: 'vertical' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '5px', textTransform: 'uppercase' }}>
              Párrafo de observaciones finales (editable y guardado)
            </label>
            <textarea
              className="gtl-input"
              rows={9}
              value={teamsClosing}
              onChange={(e) => setTeamsClosing(e.target.value)}
              style={{ width: '100%', fontSize: '12px', lineHeight: 1.45, resize: 'vertical' }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
