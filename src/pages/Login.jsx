import { useState } from 'react';
import { Lock, User, LogIn, AlertCircle, Shield, Eye, EyeOff } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../utils/supabaseClient';

export default function Login({
  onLoginSuccess,
  externalError = '',
  onClearExternalError,
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isSupabaseConfigured || !supabase) {
      setErrorMsg(
        'Falta configurar VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en el archivo .env.'
      );
      return;
    }

    const rawUser = username.trim();
    if (!rawUser) return;

    const finalEmail = rawUser.includes('@')
      ? rawUser.toLowerCase()
      : `${rawUser.toLowerCase()}@gestiontl.com`;

    setLoading(true);
    setErrorMsg('');
    if (onClearExternalError) onClearExternalError();

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: finalEmail,
        password,
      });

      if (error) {
        throw error;
      }

      if (onLoginSuccess && data?.session) {
        onLoginSuccess(data.session);
      }
    } catch (err) {
      setErrorMsg(
        err?.message === 'Invalid login credentials'
          ? 'Credenciales inválidas. Verifica tu usuario y contraseña.'
          : err?.message || 'Error al iniciar sesión con Supabase.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="gtl-login-wrapper">
      <div className="gtl-login-card">
        <div className="gtl-login-brand">
          <div className="gtl-login-logo">GTL</div>
          <div>
            <h1
              style={{
                margin: 0,
                fontSize: '20px',
                fontWeight: 800,
                letterSpacing: '0.03em',
                color: 'var(--text-primary)',
              }}
            >
              GESTION TL
            </h1>
            <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-secondary)' }}>
              Tech Ops Console • Acceso por Roles
            </p>
          </div>
        </div>

        {!isSupabaseConfigured && (
          <div
            style={{
              marginBottom: '16px',
              padding: '10px 12px',
              borderRadius: '8px',
              background: 'var(--badge-amber-bg)',
              color: 'var(--badge-amber-text)',
              fontSize: '12px',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'flex-start',
              gap: '8px',
            }}
          >
            <Shield size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>
              Configura <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_ANON_KEY</code> en tu{' '}
              <code>.env</code> para habilitar la autenticación.
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '11px',
                fontWeight: 700,
                color: 'var(--text-secondary)',
                marginBottom: '6px',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
              }}
            >
              Usuario
            </label>
            <div className="gtl-input-icon-wrap">
              <User size={15} className="gtl-input-icon" />
              <input
                type="text"
                required
                className="gtl-input gtl-input-with-icon"
                placeholder="Ej. PEROP1AM-24039 o admin"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
              />
            </div>
          </div>

          <div>
            <label
              style={{
                display: 'block',
                fontSize: '11px',
                fontWeight: 700,
                color: 'var(--text-secondary)',
                marginBottom: '6px',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
              }}
            >
              Contraseña
            </label>
            <div className="gtl-input-icon-wrap">
              <Lock size={15} className="gtl-input-icon" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                className="gtl-input gtl-input-with-icon"
                style={{ paddingRight: '38px' }}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                style={{
                  position: 'absolute',
                  right: '10px',
                  background: 'transparent',
                  border: 'none',
                  padding: '4px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                }}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {(errorMsg || externalError) && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: '8px',
                background: 'var(--badge-red-bg)',
                color: 'var(--badge-red-text)',
                fontSize: '12px',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <AlertCircle size={15} style={{ flexShrink: 0 }} />
              <span>{errorMsg || externalError}</span>
            </div>
          )}

          <button
            type="submit"
            className="gtl-btn-primary"
            disabled={loading}
            style={{
              marginTop: '6px',
              padding: '11px 16px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              fontSize: '13px',
            }}
          >
            <LogIn size={16} />
            <span>{loading ? 'Validando acceso...' : 'Iniciar Sesión'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
