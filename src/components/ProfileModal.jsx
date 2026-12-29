import { useRef, useState } from 'react';
import { Camera, Trash2, X, CheckCircle2, User } from 'lucide-react';
import { supabase } from '../utils/supabaseClient';
import ThemeColorPicker from './ThemeColorPicker';

function getInitials(name) {
  const clean = String(name || '').trim();
  if (!clean) return 'US';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function compressImageToAvatarDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagen inválido.'));
      img.onload = () => {
        const size = 160;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No se pudo procesar la imagen.'));
          return;
        }
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

const ROLE_LABEL = {
  admin: 'ADMIN',
  tl: 'TEAM LEADER',
  operador: 'OPERADOR',
};

export default function ProfileModal({
  profile,
  displayUserName = '',
  accentUserKey = 'default',
  onClose,
  onProfileUpdated,
}) {
  const fileInputRef = useRef(null);
  const [displayName, setDisplayName] = useState(
    String(profile?.display_name || displayUserName || '').trim()
  );
  const [avatarPreview, setAvatarPreview] = useState(
    String(profile?.avatar_url || '').trim()
  );
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const roleKey = String(profile?.role || 'operador').trim().toLowerCase();
  const roleText = ROLE_LABEL[roleKey] || roleKey.toUpperCase();
  const userCode = profile?.operator_code || profile?.username || '-';

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback({ type: '', text: '' });
    try {
      const compressed = await compressImageToAvatarDataUrl(file);
      setAvatarPreview(compressed);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'No se pudo cargar la foto.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!supabase) return;
    setSaving(true);
    setFeedback({ type: '', text: '' });

    const cleanName = displayName.trim();
    const cleanAvatar = avatarPreview || '';

    try {
      const { error } = await supabase.rpc('update_my_profile', {
        p_display_name: cleanName,
        p_avatar_url: cleanAvatar,
      });
      if (error) throw error;

      if (onProfileUpdated) {
        onProfileUpdated({
          display_name: cleanName,
          avatar_url: cleanAvatar,
        });
      }
      setFeedback({ type: 'success', text: '✅ Perfil actualizado' });
    } catch (err) {
      console.error('Error actualizando perfil:', err);
      setFeedback({
        type: 'error',
        text: err?.message || 'No se pudo actualizar el perfil.',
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
        zIndex: 10000,
        background: 'rgba(15, 23, 42, 0.55)',
        backdropFilter: 'blur(4px)',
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
          maxWidth: '440px',
          marginBottom: 0,
          padding: '20px',
          boxShadow: '0 24px 48px rgba(0, 0, 0, 0.28)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '16px',
            paddingBottom: '10px',
            borderBottom: '1px solid var(--border-color)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <User size={18} color="var(--accent-Warm)" />
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
              Mi Perfil Personal
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              padding: '4px',
              display: 'inline-flex',
              borderRadius: '6px',
            }}
            title="Cerrar"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Avatar preview + controles */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
            <div
              style={{
                width: '88px',
                height: '88px',
                borderRadius: '50%',
                overflow: 'hidden',
                flexShrink: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: avatarPreview ? 'transparent' : 'var(--accent-Warm)',
                color: '#FFFFFF',
                fontSize: '28px',
                fontWeight: 900,
                border: '2px solid var(--border-strong)',
              }}
            >
              {avatarPreview ? (
                <img
                  src={avatarPreview}
                  alt="Foto de perfil"
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                <span>{getInitials(displayName || displayUserName)}</span>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                style={{ display: 'none' }}
              />
              <button
                type="button"
                className="gtl-btn-secondary"
                onClick={() => fileInputRef.current?.click()}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '12.5px',
                  fontWeight: 700,
                }}
              >
                <Camera size={14} />
                <span>📷 Cambiar foto</span>
              </button>

              {avatarPreview && (
                <button
                  type="button"
                  className="gtl-btn-secondary"
                  onClick={() => setAvatarPreview('')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '12px',
                    color: 'var(--badge-red-text)',
                  }}
                >
                  <Trash2 size={13} />
                  <span>Quitar foto</span>
                </button>
              )}
            </div>
          </div>

          {/* Nombre para mostrar */}
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '11.5px',
                fontWeight: 700,
                color: 'var(--text-secondary)',
                marginBottom: '5px',
                textTransform: 'uppercase',
              }}
            >
              Nombre para mostrar
            </label>
            <input
              type="text"
              className="gtl-input"
              placeholder="Ej. Carlos Tello"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              style={{ width: '100%', fontSize: '13.5px', fontWeight: 600 }}
            />
            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '5px', lineHeight: 1.35 }}>
              Este nombre aparecerá cuando reportes órdenes, respondas a tu equipo o guardes cortes horarios.
            </div>
          </div>

          {/* Datos solo lectura */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '10px',
              padding: '10px 12px',
              borderRadius: '10px',
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-color)',
            }}
          >
            <div>
              <div style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Usuario / Código
              </div>
              <div style={{ fontSize: '12.5px', fontWeight: 700, fontFamily: 'monospace', marginTop: '2px' }}>
                {userCode}
              </div>
            </div>
            <div>
              <div style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Rol
              </div>
              <div style={{ fontSize: '12.5px', fontWeight: 800, color: 'var(--accent-Warm)', marginTop: '2px' }}>
                {roleText}
              </div>
            </div>
          </div>

          <ThemeColorPicker userKey={accentUserKey} />

          {feedback.text && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '12.5px',
                fontWeight: 700,
                padding: '8px 10px',
                borderRadius: '8px',
                background:
                  feedback.type === 'error'
                    ? 'var(--badge-red-bg)'
                    : 'var(--badge-green-bg)',
                color:
                  feedback.type === 'error'
                    ? 'var(--badge-red-text)'
                    : 'var(--badge-green-text)',
              }}
            >
              {feedback.type === 'success' && <CheckCircle2 size={15} />}
              <span>{feedback.text}</span>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
            <button type="button" className="gtl-btn-secondary" onClick={onClose}>
              Cerrar
            </button>
            <button type="submit" className="gtl-btn-primary" disabled={saving}>
              {saving ? 'Guardando...' : 'Guardar Perfil'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

