import { useState } from 'react';
import { Copy, Check, ExternalLink } from 'lucide-react';

export default function OrderIdButton({
  orderId,
  userRole = 'operador',
  actionMode = 'llenado',
  style = {},
}) {
  const [copied, setCopied] = useState(false);
  const cleanId = String(orderId || '').replace(/[^\d]/g, '').trim();
  const displayId = String(orderId || '').trim() || '-';
  const isOperador = String(userRole || '').toLowerCase() === 'operador';

  const handleClick = async (e) => {
    e.stopPropagation();
    const valueToUse = cleanId || displayId;
    if (!valueToUse || valueToUse === '-') return;

    if (isOperador) {
      try {
        await navigator.clipboard.writeText(valueToUse);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      } catch {
        // Fallback silencioso si el navegador bloquea clipboard
      }
      return;
    }

    const targetUrl =
      actionMode === 'escuchar'
        ? `https://panel.2wcall.com/order/index/view/${valueToUse}#call_records`
        : `https://panel.2wcall.com/order/change/${valueToUse}`;
    window.open(targetUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      title={
        isOperador
          ? `Copiar ID ${cleanId || displayId} al portapapeles`
          : actionMode === 'escuchar'
          ? `Ir a Escuchar orden ${cleanId || displayId}`
          : `Ir a Ver llenado de orden ${cleanId || displayId}`
      }
      style={{
        background: copied ? 'var(--badge-green-bg)' : 'var(--bg-elevated)',
        color: copied ? 'var(--badge-green-text)' : 'var(--text-primary)',
        border: `1px solid ${copied ? 'var(--badge-green-text)' : 'var(--accent-Warm)'}`,
        borderRadius: '6px',
        padding: '5px 10px',
        fontFamily: 'monospace',
        fontWeight: 800,
        fontSize: '12px',
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        transition: 'all 0.15s ease',
        ...style,
      }}
    >
      <span>{copied ? 'Copiado' : displayId}</span>
      {isOperador ? (
        copied ? (
          <Check size={12} color="var(--badge-green-text)" />
        ) : (
          <Copy size={12} color="var(--accent-Warm)" />
        )
      ) : (
        <ExternalLink size={12} color="var(--accent-Warm)" />
      )}
    </button>
  );
}
