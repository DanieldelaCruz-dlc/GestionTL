import { useState } from 'react';
import { Flag, X, Send, AlertCircle } from 'lucide-react';
import { supabase } from '../utils/supabaseClient';

export const REPORT_TYPES = [
  'CORREGIR VENTA',
  'RECHAZO AJENO',
  'NUMERO NO EXISTE',
  'ORDEN TEST',
  'TRASH AJENO',
  'ESCUCHAR AUDIO',
  'AUTOGUARDADO / RECALL CON INFORMACION',
  'VENTA',
];

export const REPORT_CAMPAIGNS = [
  'PERU',
  'MEXICO',
  'CHILE',
  'COLOMBIA',
  'ECUADOR',
  'PARAGUAY',
  'URUGUAY',
  'COSTA RICA',
];

function normalizeCampaign(raw) {
  const clean = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  if (clean === 'PSMEXICO') return 'MEXICO';
  if (REPORT_CAMPAIGNS.includes(clean)) return clean;
  return 'PERU';
}

export default function ReportOrderModal({
  onClose,
  onSubmitted,
  userRole = 'operador',
  operatorCode = '',
  operatorName = '',
  teamLeader = '',
  defaultCampaign = 'PERU',
  initialOrderId = '',
  initialCampaign = '',
}) {
  const [reportType, setReportType] = useState(REPORT_TYPES[0]);
  const [campaign, setCampaign] = useState(() =>
    normalizeCampaign(initialCampaign || defaultCampaign || 'PERU')
  );
  const [orderId, setOrderId] = useState(() =>
    String(initialOrderId || '').replace(/[^\d]/g, '').trim() || String(initialOrderId || '').trim()
  );
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!supabase) return;

    const cleanOrderId = orderId.trim();
    const cleanComment = comment.trim();
    if (!cleanOrderId || !cleanComment) {
      setErrorMsg('Completa el ID de la orden y el detalle de tu solicitud.');
      return;
    }

    setSaving(true);
    setErrorMsg('');

    try {
      const resolvedTeamLeader =
        userRole === 'admin'
          ? 'ADMINISTRADOR'
          : userRole === 'tl'
          ? String(teamLeader || operatorCode || 'TEAM LEADER').trim()
          : String(teamLeader || 'Sin asignar').trim();

      const payload = {
        operator_code: String(operatorCode || '').trim().toUpperCase() || 'SIN_CODIGO',
        operator_name: String(operatorName || operatorCode || 'Usuario').trim(),
        team_leader: resolvedTeamLeader,
        report_type: reportType,
        campaign,
        order_id: cleanOrderId,
        operator_comment: cleanComment,
        status: 'PENDIENTE',
        is_read_by_operator: true,
      };

      const { data, error } = await supabase
        .from('order_reports')
        .insert(payload)
        .select()
        .single();

      if (error) throw error;

      if (onSubmitted) onSubmitted(data || payload);
      if (onClose) onClose();
    } catch (err) {
      console.error('Error al enviar reporte de orden:', err);
      setErrorMsg(err?.message || 'No se pudo enviar el reporte. Verifica tu conexión.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1300,
        background: 'rgba(2, 6, 23, 0.72)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
      onClick={onClose}
    >
      <div
        className="gtl-card"
        style={{
          width: '100%',
          maxWidth: '520px',
          maxHeight: '92vh',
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
          <strong
            style={{
              fontSize: '16px',
              textTransform: 'uppercase',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <Flag size={18} color="#F43F5E" />
            <span>Reportar Orden</span>
          </strong>

          <button
            type="button"
            className="gtl-btn-secondary"
            onClick={onClose}
            style={{ padding: '6px 8px' }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Datos automáticos del asesor */}
        <div
          style={{
            padding: '10px 12px',
            borderRadius: '10px',
            background: 'rgba(6, 182, 212, 0.1)',
            border: '1px solid rgba(6, 182, 212, 0.25)',
            marginBottom: '16px',
            fontSize: '12px',
            display: 'flex',
            flexWrap: 'wrap',
            gap: '8px 16px',
          }}
        >
          <div>
            <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>Asesor: </span>
            <strong>{operatorName || operatorCode || 'Usuario'}</strong>{' '}
            {operatorCode && (
              <span style={{ fontFamily: 'monospace', color: 'var(--accent-Warm)' }}>
                ({operatorCode})
              </span>
            )}
          </div>
          <div>
            {userRole === 'admin' ? (
              <>
                <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>Rol: </span>
                <strong>Administrador</strong>
              </>
            ) : (
              <>
                <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>Team Leader: </span>
                <strong>
                  {userRole === 'tl'
                    ? teamLeader || operatorCode || 'Team Leader'
                    : teamLeader || 'Sin asignar'}
                </strong>
              </>
            )}
          </div>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '11px',
                fontWeight: 800,
                color: 'var(--text-secondary)',
                marginBottom: '5px',
                textTransform: 'uppercase',
              }}
            >
              ¿Qué necesitas?
            </label>
            <select
              className="gtl-select"
              value={reportType}
              onChange={(e) => setReportType(e.target.value)}
            >
              {REPORT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '11px',
                  fontWeight: 800,
                  color: 'var(--text-secondary)',
                  marginBottom: '5px',
                  textTransform: 'uppercase',
                }}
              >
                Campaña
              </label>
              <select
                className="gtl-select"
                value={campaign}
                onChange={(e) => setCampaign(e.target.value)}
              >
                {REPORT_CAMPAIGNS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '11px',
                  fontWeight: 800,
                  color: 'var(--text-secondary)',
                  marginBottom: '5px',
                  textTransform: 'uppercase',
                }}
              >
                ID de la Orden *
              </label>
              <input
                type="text"
                required
                className="gtl-input"
                style={{ fontFamily: 'monospace' }}
                placeholder="Ej. 45892103"
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label
              style={{
                display: 'block',
                fontSize: '11px',
                fontWeight: 800,
                color: 'var(--text-secondary)',
                marginBottom: '5px',
                textTransform: 'uppercase',
              }}
            >
              Detalle / Corrección *
            </label>
            <textarea
              required
              rows={3}
              className="gtl-input"
              style={{ resize: 'vertical', lineHeight: 1.45 }}
              placeholder="Ej. Corregir fecha: 25-10-2026 / Recall con info de otro op"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          </div>

          {errorMsg && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: '8px',
                background: 'var(--badge-red-bg)',
                color: 'var(--badge-red-text)',
                fontSize: '12px',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <AlertCircle size={15} />
              <span>{errorMsg}</span>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
            <button type="button" className="gtl-btn-secondary" onClick={onClose}>
              Cancelar
            </button>
            <button
              type="submit"
              className="gtl-btn-primary"
              disabled={saving}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <Send size={15} />
              <span>{saving ? 'Enviando...' : 'Enviar Reporte'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
