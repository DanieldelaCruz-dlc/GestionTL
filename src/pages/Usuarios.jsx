import { useEffect, useMemo, useState } from 'react';
import {
  Users,
  UserPlus,
  Edit3,
  KeyRound,
  RefreshCw,
  Search,
  Check,
  X,
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
} from 'lucide-react';
import { supabase } from '../utils/supabaseClient';

const ROLE_BADGE_MAP = {
  admin: {
    label: 'ADMIN',
    style: {
      background: 'rgba(6, 182, 212, 0.18)',
      color: '#22D3EE',
      border: '1px solid rgba(6, 182, 212, 0.35)',
    },
  },
  tl: {
    label: 'TEAM LEADER',
    style: {
      background: 'var(--badge-amber-bg)',
      color: 'var(--badge-amber-text)',
      border: '1px solid rgba(245, 158, 11, 0.3)',
    },
  },
  operador: {
    label: 'OPERADOR',
    style: {
      background: 'var(--badge-green-bg)',
      color: 'var(--badge-green-text)',
      border: '1px solid rgba(16, 185, 129, 0.3)',
    },
  },
};

export default function Usuarios({ onProfilesChanged }) {
  const [profiles, setProfiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Crear nuevo usuario
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [creating, setCreating] = useState(false);
  const [showCreatePwd, setShowCreatePwd] = useState(false);
  const [newUser, setNewUser] = useState({
    username: '',
    password: '',
    role: 'operador',
    team_leader_name: '',
  });

  // Editar perfil existente
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({
    role: 'operador',
    team_leader_name: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);

  // Cambiar contraseña
  const [pwdTargetUser, setPwdTargetUser] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);
  const [visiblePasswords, setVisiblePasswords] = useState({});

  const fetchProfiles = async () => {
    if (!supabase) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, username, role, operator_code, team_leader_name, password_visible')
        .order('role');

      if (error) throw error;
      setProfiles(data || []);
    } catch (err) {
      console.error('Error al cargar perfiles:', err);
      setFeedback({
        type: 'error',
        text: err?.message || 'No se pudo cargar la lista de usuarios.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProfiles();
  }, []);

  const filteredProfiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter((p) => {
      return (
        String(p.username || '').toLowerCase().includes(q) ||
        String(p.role || '').toLowerCase().includes(q) ||
        String(p.operator_code || '').toLowerCase().includes(q) ||
        String(p.team_leader_name || '').toLowerCase().includes(q)
      );
    });
  }, [profiles, searchQuery]);

  const handleCreateUser = async (e) => {
    e.preventDefault();
    if (!supabase) return;

    setCreating(true);
    setFeedback({ type: '', text: '' });

    try {
      const cleanUsername = newUser.username.trim();
      const { error } = await supabase.rpc('crear_usuario_gestiontl', {
        p_username: cleanUsername,
        p_password: newUser.password,
        p_role: newUser.role,
        p_operator_code: cleanUsername.toUpperCase(),
        p_team_leader_name: newUser.team_leader_name.trim() || null,
      });

      if (error) throw error;

      setFeedback({
        type: 'success',
        text: `Usuario "${cleanUsername}" creado correctamente.`,
      });
      setNewUser({
        username: '',
        password: '',
        role: 'operador',
        team_leader_name: '',
      });
      setShowCreateForm(false);
      await fetchProfiles();
      if (onProfilesChanged) onProfilesChanged();
    } catch (err) {
      console.error('Error al crear usuario:', err);
      setFeedback({
        type: 'error',
        text: err?.message || 'Error al crear el usuario.',
      });
    } finally {
      setCreating(false);
    }
  };

  const startEdit = (profile) => {
    setEditingId(profile.id);
    setEditForm({
      role: profile.role || 'operador',
      team_leader_name: profile.team_leader_name || '',
    });
  };

  const handleSaveEdit = async (profile) => {
    if (!supabase) return;
    setSavingEdit(true);
    setFeedback({ type: '', text: '' });

    try {
      const autoCode = String(profile.operator_code || profile.username || '')
        .trim()
        .toUpperCase();

      const { error } = await supabase
        .from('profiles')
        .update({
          role: editForm.role,
          operator_code: autoCode || null,
          team_leader_name: editForm.team_leader_name.trim() || null,
        })
        .eq('id', profile.id);

      if (error) throw error;

      setFeedback({
        type: 'success',
        text: 'Perfil actualizado correctamente.',
      });
      setEditingId(null);
      await fetchProfiles();
      if (onProfilesChanged) onProfilesChanged();
    } catch (err) {
      console.error('Error al actualizar perfil:', err);
      setFeedback({
        type: 'error',
        text: err?.message || 'Error al actualizar el perfil.',
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (!supabase || !pwdTargetUser || !newPassword) return;
    setSavingPwd(true);
    setFeedback({ type: '', text: '' });

    try {
      const { error } = await supabase.rpc('admin_cambiar_password', {
        p_user_id: pwdTargetUser.id,
        p_new_password: newPassword,
      });

      if (error) throw error;

      setFeedback({
        type: 'success',
        text: `Contraseña actualizada para "${pwdTargetUser.username || pwdTargetUser.id}".`,
      });
      setPwdTargetUser(null);
      setNewPassword('');
      await fetchProfiles();
    } catch (err) {
      console.error('Error al cambiar contraseña:', err);
      setFeedback({
        type: 'error',
        text: err?.message || 'Error al cambiar la contraseña.',
      });
    } finally {
      setSavingPwd(false);
    }
  };

  return (
    <>
      {/* CABECERA Y ACCIONES */}
      <div className="gtl-card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          <div>
            <strong
              style={{
                fontSize: '15px',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <Users size={18} color="var(--accent-Warm)" />
              <span>Gestión de Usuarios y Roles</span>
            </strong>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '3px' }}>
              Administra cuentas, permisos (`admin`, `tl`, `operador`), códigos asignados y contraseñas.
            </div>
          </div>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              className="gtl-btn-secondary"
              onClick={fetchProfiles}
              disabled={loading}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <RefreshCw size={14} />
              <span>{loading ? 'Cargando...' : 'Recargar'}</span>
            </button>

            <button
              type="button"
              className="gtl-btn-primary"
              onClick={() => setShowCreateForm((v) => !v)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              {showCreateForm ? <X size={15} /> : <UserPlus size={15} />}
              <span>{showCreateForm ? 'Cancelar' : 'Nuevo Usuario'}</span>
            </button>
          </div>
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

      {/* FORMULARIO CREAR NUEVO USUARIO */}
      {showCreateForm && (
        <div className="gtl-card">
          <strong
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '14px',
              textTransform: 'uppercase',
              marginBottom: '14px',
            }}
          >
            <UserPlus size={16} color="var(--accent-Warm)" />
            <span>Crear Nuevo Usuario</span>
          </strong>

          <form
            onSubmit={handleCreateUser}
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '12px',
              alignItems: 'end',
            }}
          >
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '11px',
                  color: 'var(--text-secondary)',
                  marginBottom: '4px',
                  fontWeight: 700,
                }}
              >
                USUARIO (SIN @)
              </label>
              <input
                type="text"
                required
                className="gtl-input"
                placeholder="Ej. PEROP1AM-42215"
                value={newUser.username}
                onChange={(e) => setNewUser((p) => ({ ...p, username: e.target.value }))}
              />
            </div>

            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '11px',
                  color: 'var(--text-secondary)',
                  marginBottom: '4px',
                  fontWeight: 700,
                }}
              >
                CONTRASEÑA
              </label>
              <div className="gtl-input-icon-wrap">
                <input
                  type={showCreatePwd ? 'text' : 'password'}
                  required
                  minLength={6}
                  className="gtl-input"
                  style={{ paddingRight: '36px' }}
                  placeholder="Mínimo 6 caracteres"
                  value={newUser.password}
                  onChange={(e) => setNewUser((p) => ({ ...p, password: e.target.value }))}
                />
                <button
                  type="button"
                  onClick={() => setShowCreatePwd((v) => !v)}
                  style={{
                    position: 'absolute',
                    right: '8px',
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--text-muted)',
                    display: 'inline-flex',
                    cursor: 'pointer',
                  }}
                >
                  {showCreatePwd ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '11px',
                  color: 'var(--text-secondary)',
                  marginBottom: '4px',
                  fontWeight: 700,
                }}
              >
                ROL
              </label>
              <select
                className="gtl-select"
                value={newUser.role}
                onChange={(e) => setNewUser((p) => ({ ...p, role: e.target.value }))}
              >
                <option value="operador">Operador</option>
                <option value="tl">Team Leader (TL)</option>
                <option value="admin">Admin</option>
              </select>
            </div>

            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '11px',
                  color: 'var(--text-secondary)',
                  marginBottom: '4px',
                  fontWeight: 700,
                }}
              >
                TEAM LEADER (OPCIONAL)
              </label>
              <input
                type="text"
                className="gtl-input"
                placeholder="Vacío = usar TL de BD2"
                value={newUser.team_leader_name}
                onChange={(e) => setNewUser((p) => ({ ...p, team_leader_name: e.target.value }))}
              />
            </div>

            <button type="submit" className="gtl-btn-primary" disabled={creating}>
              {creating ? 'Creando...' : 'Crear Usuario'}
            </button>
          </form>
        </div>
      )}

      {/* MODAL INLINE CAMBIAR CONTRASEÑA */}
      {pwdTargetUser && (
        <div className="gtl-card" style={{ borderColor: 'var(--accent-Warm)' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '12px',
            }}
          >
            <strong
              style={{
                fontSize: '14px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <KeyRound size={16} color="var(--accent-Warm)" />
              <span>Cambiar contraseña para {pwdTargetUser.username}</span>
            </strong>
            <button
              type="button"
              className="gtl-btn-secondary"
              onClick={() => {
                setPwdTargetUser(null);
                setNewPassword('');
              }}
            >
              <X size={14} />
            </button>
          </div>

          <form
            onSubmit={handleChangePassword}
            style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}
          >
            <div className="gtl-input-icon-wrap" style={{ flex: 1, minWidth: '240px' }}>
              <input
                type={showNewPwd ? 'text' : 'password'}
                required
                minLength={6}
                className="gtl-input"
                style={{ paddingRight: '38px' }}
                placeholder="Nueva contraseña (mínimo 6 caracteres)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowNewPwd((v) => !v)}
                style={{
                  position: 'absolute',
                  right: '8px',
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-muted)',
                  display: 'inline-flex',
                  cursor: 'pointer',
                }}
              >
                {showNewPwd ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
            <button type="submit" className="gtl-btn-primary" disabled={savingPwd}>
              {savingPwd ? 'Guardando...' : 'Actualizar Contraseña'}
            </button>
          </form>
        </div>
      )}

      {/* TABLA DE USUARIOS EXISTENTES */}
      <div className="gtl-card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
            marginBottom: '14px',
          }}
        >
          <strong style={{ fontSize: '13px', textTransform: 'uppercase' }}>
            Usuarios Registrados ({filteredProfiles.length})
          </strong>

          <div className="gtl-input-icon-wrap" style={{ minWidth: '260px' }}>
            <Search size={14} className="gtl-input-icon" />
            <input
              type="text"
              className="gtl-input gtl-input-with-icon"
              placeholder="Buscar usuario, rol, código o TL..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="gtl-table-scroll-20">
          <table className="gtl-table">
            <thead>
              <tr>
                <th style={{ textAlign: 'left' }}>Usuario</th>
                <th style={{ textAlign: 'center' }}>Rol</th>
                <th style={{ textAlign: 'center' }}>Código Operador</th>
                <th style={{ textAlign: 'center' }}>Team Leader</th>
                <th style={{ textAlign: 'center' }}>Contraseña</th>
                <th style={{ textAlign: 'center' }}>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filteredProfiles.map((profile) => {
                const isEditing = editingId === profile.id;
                const roleKey = String(profile.role || 'operador').toLowerCase();
                const badgeCfg = ROLE_BADGE_MAP[roleKey] || ROLE_BADGE_MAP.operador;

                return (
                  <tr key={profile.id}>
                    <td style={{ textAlign: 'left', fontWeight: 700 }}>
                      {profile.username || '-'}
                    </td>

                    <td style={{ textAlign: 'center' }}>
                      {isEditing ? (
                        <select
                          className="gtl-select"
                          style={{ width: 'auto', padding: '5px 8px' }}
                          value={editForm.role}
                          onChange={(e) =>
                            setEditForm((f) => ({ ...f, role: e.target.value }))
                          }
                        >
                          <option value="operador">Operador</option>
                          <option value="tl">Team Leader</option>
                          <option value="admin">Admin</option>
                        </select>
                      ) : (
                        <span className="gtl-badge" style={badgeCfg.style}>
                          {badgeCfg.label}
                        </span>
                      )}
                    </td>

                    <td
                      style={{
                        textAlign: 'center',
                        fontFamily: 'monospace',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {profile.operator_code || String(profile.username || '').toUpperCase() || '-'}
                    </td>

                    <td style={{ textAlign: 'center' }}>
                      {isEditing ? (
                        <input
                          type="text"
                          className="gtl-input"
                          style={{ padding: '5px 8px', maxWidth: '190px' }}
                          value={editForm.team_leader_name}
                          onChange={(e) =>
                            setEditForm((f) => ({ ...f, team_leader_name: e.target.value }))
                          }
                          placeholder="Vacío = usar BD2"
                        />
                      ) : (
                        profile.team_leader_name || (
                          <span style={{ color: 'var(--text-muted)', fontSize: '11px' }}>
                            (Usa BD2)
                          </span>
                        )
                      )}
                    </td>

                    <td style={{ textAlign: 'center' }}>
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px',
                          fontFamily: 'monospace',
                          fontSize: '12px',
                        }}
                      >
                        <span
                          style={{
                            color:
                              visiblePasswords[profile.id] && !profile.password_visible
                                ? 'var(--text-muted)'
                                : 'var(--text-primary)',
                          }}
                        >
                          {visiblePasswords[profile.id]
                            ? profile.password_visible || 'Sin registro'
                            : '••••••••'}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setVisiblePasswords((prev) => ({
                              ...prev,
                              [profile.id]: !prev[profile.id],
                            }))
                          }
                          title={
                            visiblePasswords[profile.id]
                              ? 'Ocultar contraseña'
                              : 'Mostrar contraseña'
                          }
                          style={{
                            background: 'transparent',
                            border: 'none',
                            padding: '3px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            color: 'var(--text-muted)',
                            cursor: 'pointer',
                          }}
                        >
                          {visiblePasswords[profile.id] ? (
                            <EyeOff size={14} />
                          ) : (
                            <Eye size={14} />
                          )}
                        </button>
                      </div>
                    </td>

                    <td style={{ textAlign: 'center' }}>
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          flexWrap: 'wrap',
                        }}
                      >
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              className="gtl-btn-primary"
                              style={{
                                padding: '5px 10px',
                                fontSize: '11px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                              disabled={savingEdit}
                              onClick={() => handleSaveEdit(profile)}
                            >
                              <Check size={13} />
                              <span>Guardar</span>
                            </button>
                            <button
                              type="button"
                              className="gtl-btn-secondary"
                              style={{
                                padding: '5px 10px',
                                fontSize: '11px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                              onClick={() => setEditingId(null)}
                            >
                              <X size={13} />
                              <span>Cancelar</span>
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="gtl-btn-secondary"
                              style={{
                                padding: '5px 10px',
                                fontSize: '11px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                              onClick={() => startEdit(profile)}
                            >
                              <Edit3 size={13} />
                              <span>Editar</span>
                            </button>
                            <button
                              type="button"
                              className="gtl-btn-secondary"
                              style={{
                                padding: '5px 10px',
                                fontSize: '11px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                              onClick={() => {
                                setPwdTargetUser(profile);
                                setNewPassword('');
                              }}
                            >
                              <KeyRound size={13} />
                              <span>Contraseña</span>
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
