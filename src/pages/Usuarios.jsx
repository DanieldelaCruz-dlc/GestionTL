import { useEffect, useMemo, useState } from 'react';
import {
  Users,
  UserPlus,
  Edit3,
  KeyRound,
  RefreshCw,
  Search,
  X,
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Trash2,
  RotateCcw,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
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

export default function Usuarios({ currentUserId = '', onProfilesChanged }) {
  const [profiles, setProfiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState('activos'); // 'activos' | 'papelera'
  const [sortField, setSortField] = useState('username'); // 'username' | 'role' | 'operator_code' | 'team_leader_name'
  const [sortDir, setSortDir] = useState('asc');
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

  // Editar perfil existente (modal completo)
  const [editingUser, setEditingUser] = useState(null);
  const [editForm, setEditForm] = useState({
    username: '',
    operator_code: '',
    role: 'operador',
    team_leader_name: '',
    display_name: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);
  const [togglingTrashId, setTogglingTrashId] = useState('');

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
        .select('id, username, role, operator_code, team_leader_name, display_name, password_visible, deleted_at')
        .order('username', { ascending: true });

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

  const activeCount = useMemo(
    () => profiles.filter((p) => !p.deleted_at).length,
    [profiles]
  );

  const trashCount = useMemo(
    () => profiles.filter((p) => Boolean(p.deleted_at)).length,
    [profiles]
  );

  const filteredProfiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = profiles.filter((p) => {
      const isTrashed = Boolean(p.deleted_at);
      if (activeTab === 'activos' && isTrashed) return false;
      if (activeTab === 'papelera' && !isTrashed) return false;
      if (!q) return true;
      return (
        String(p.username || '').toLowerCase().includes(q) ||
        String(p.role || '').toLowerCase().includes(q) ||
        String(p.operator_code || '').toLowerCase().includes(q) ||
        String(p.team_leader_name || '').toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      const getVal = (item) => {
        if (sortField === 'operator_code') {
          return String(item.operator_code || item.username || '').trim();
        }
        if (sortField === 'team_leader_name') {
          return String(item.team_leader_name || '').trim();
        }
        return String(item[sortField] || '').trim();
      };

      const cmp = getVal(a).localeCompare(getVal(b), 'es', {
        numeric: true,
        sensitivity: 'base',
      });
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [profiles, searchQuery, activeTab, sortField, sortDir]);

  const handleSort = (field) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const renderSortIcon = (field) => {
    if (sortField !== field) {
      return <ArrowUpDown size={13} style={{ marginLeft: '4px', opacity: 0.55, verticalAlign: 'middle' }} />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp size={13} style={{ marginLeft: '4px', color: 'var(--accent-Warm)', verticalAlign: 'middle' }} />
    ) : (
      <ArrowDown size={13} style={{ marginLeft: '4px', color: 'var(--accent-Warm)', verticalAlign: 'middle' }} />
    );
  };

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

  const openEditModal = (profile) => {
    setEditingUser(profile);
    setEditForm({
      username: profile.username || '',
      operator_code:
        profile.operator_code || String(profile.username || '').toUpperCase(),
      role: profile.role || 'operador',
      team_leader_name: profile.team_leader_name || '',
      display_name: profile.display_name || '',
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!supabase || !editingUser) return;
    setSavingEdit(true);
    setFeedback({ type: '', text: '' });

    try {
      const cleanUsername = editForm.username.trim();
      const cleanCode =
        editForm.operator_code.trim().toUpperCase() || cleanUsername.toUpperCase();

      const { error } = await supabase.rpc('admin_update_user_identity', {
        p_user_id: editingUser.id,
        p_new_username: cleanUsername,
        p_new_operator_code: cleanCode || null,
        p_new_role: editForm.role,
        p_new_tl: editForm.team_leader_name.trim() || null,
      });

      if (error) throw error;

      const { error: dnError } = await supabase
        .from('profiles')
        .update({ display_name: editForm.display_name.trim() || null })
        .eq('id', editingUser.id);
      if (dnError) throw dnError;

      setFeedback({
        type: 'success',
        text: `Usuario "${cleanUsername}" actualizado correctamente.`,
      });
      setEditingUser(null);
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

  const handleMoveToTrash = async (profile) => {
    if (!supabase) return;
    const confirmed = window.confirm(
      `¿Enviar a la papelera al usuario "${profile.username}"? No podrá iniciar sesión hasta restaurarlo.`
    );
    if (!confirmed) return;

    setTogglingTrashId(profile.id);
    setFeedback({ type: '', text: '' });
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', profile.id);
      if (error) throw error;

      setFeedback({
        type: 'success',
        text: `Usuario "${profile.username}" enviado a la papelera.`,
      });
      await fetchProfiles();
      if (onProfilesChanged) onProfilesChanged();
    } catch (err) {
      console.error('Error al enviar a papelera:', err);
      setFeedback({
        type: 'error',
        text: err?.message || 'No se pudo enviar el usuario a la papelera.',
      });
    } finally {
      setTogglingTrashId('');
    }
  };

  const handleRestoreUser = async (profile) => {
    if (!supabase) return;
    setTogglingTrashId(profile.id);
    setFeedback({ type: '', text: '' });
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ deleted_at: null })
        .eq('id', profile.id);
      if (error) throw error;

      setFeedback({
        type: 'success',
        text: `Usuario "${profile.username}" restaurado a Activos.`,
      });
      await fetchProfiles();
      if (onProfilesChanged) onProfilesChanged();
    } catch (err) {
      console.error('Error al restaurar usuario:', err);
      setFeedback({
        type: 'error',
        text: err?.message || 'No se pudo restaurar el usuario.',
      });
    } finally {
      setTogglingTrashId('');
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <strong style={{ fontSize: '13px', textTransform: 'uppercase' }}>
              Usuarios Registrados ({filteredProfiles.length})
            </strong>

            <div style={{ display: 'inline-flex', gap: '6px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`gtl-btn-secondary ${activeTab === 'activos' ? 'active' : ''}`}
                onClick={() => setActiveTab('activos')}
                style={{ borderRadius: '999px', padding: '5px 12px', fontSize: '12px' }}
              >
                Activos ({activeCount})
              </button>
              <button
                type="button"
                className={`gtl-btn-secondary ${activeTab === 'papelera' ? 'active' : ''}`}
                onClick={() => setActiveTab('papelera')}
                style={{
                  borderRadius: '999px',
                  padding: '5px 12px',
                  fontSize: '12px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
              >
                <Trash2 size={13} />
                <span>Papelera ({trashCount})</span>
              </button>
            </div>
          </div>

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
                <th
                  style={{ textAlign: 'left', cursor: 'pointer' }}
                  onClick={() => handleSort('username')}
                >
                  Usuario {renderSortIcon('username')}
                </th>
                <th
                  style={{ textAlign: 'center', cursor: 'pointer' }}
                  onClick={() => handleSort('role')}
                >
                  Rol {renderSortIcon('role')}
                </th>
                <th
                  style={{ textAlign: 'center', cursor: 'pointer' }}
                  onClick={() => handleSort('operator_code')}
                >
                  Código Operador {renderSortIcon('operator_code')}
                </th>
                <th
                  style={{ textAlign: 'center', cursor: 'pointer' }}
                  onClick={() => handleSort('team_leader_name')}
                >
                  Team Leader {renderSortIcon('team_leader_name')}
                </th>
                <th style={{ textAlign: 'center' }}>
                  {activeTab === 'papelera' ? 'Enviado a Papelera' : 'Contraseña'}
                </th>
                <th style={{ textAlign: 'center' }}>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filteredProfiles.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '24px', color: 'var(--text-secondary)' }}>
                    {activeTab === 'papelera'
                      ? 'La papelera está vacía.'
                      : 'No hay usuarios activos que coincidan con la búsqueda.'}
                  </td>
                </tr>
              ) : (
                filteredProfiles.map((profile) => {
                  const roleKey = String(profile.role || 'operador').toLowerCase();
                  const badgeCfg = ROLE_BADGE_MAP[roleKey] || ROLE_BADGE_MAP.operador;
                  const isSelfOrAdmin =
                    (currentUserId && profile.id === currentUserId) ||
                    String(profile.username || '').trim().toUpperCase() === 'ADMIN';

                  return (
                    <tr key={profile.id}>
                      <td style={{ textAlign: 'left', fontWeight: 700 }}>
                        {profile.username || '-'}
                      </td>

                      <td style={{ textAlign: 'center' }}>
                        <span className="gtl-badge" style={badgeCfg.style}>
                          {badgeCfg.label}
                        </span>
                      </td>

                      <td
                        style={{
                          textAlign: 'center',
                          fontFamily: 'monospace',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {profile.operator_code ||
                          String(profile.username || '').toUpperCase() ||
                          '-'}
                      </td>

                      <td style={{ textAlign: 'center' }}>
                        {profile.team_leader_name || (
                          <span style={{ color: 'var(--text-muted)', fontSize: '11px' }}>
                            (Usa BD2)
                          </span>
                        )}
                      </td>

                      <td style={{ textAlign: 'center' }}>
                        {activeTab === 'papelera' ? (
                          <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                            {profile.deleted_at
                              ? new Date(profile.deleted_at).toLocaleString('es-PE', {
                                dateStyle: 'medium',
                                timeStyle: 'short',
                              })
                              : '-'}
                          </span>
                        ) : (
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
                        )}
                      </td>

                      <td style={{ textAlign: 'center' }}>
                        <div
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            flexWrap: 'wrap',
                            justifyContent: 'center',
                          }}
                        >
                          {activeTab === 'papelera' ? (
                            <button
                              type="button"
                              className="gtl-btn-secondary"
                              disabled={togglingTrashId === profile.id}
                              onClick={() => handleRestoreUser(profile)}
                              style={{
                                padding: '5px 12px',
                                fontSize: '11px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                background: 'var(--badge-green-bg)',
                                color: 'var(--badge-green-text)',
                                borderColor: 'rgba(16, 185, 129, 0.35)',
                              }}
                            >
                              <RotateCcw size={13} />
                              <span>
                                {togglingTrashId === profile.id ? 'Restaurando...' : 'Restaurar'}
                              </span>
                            </button>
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
                                onClick={() => openEditModal(profile)}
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
                              {!isSelfOrAdmin && (
                                <button
                                  type="button"
                                  className="gtl-btn-secondary"
                                  disabled={togglingTrashId === profile.id}
                                  onClick={() => handleMoveToTrash(profile)}
                                  style={{
                                    padding: '5px 10px',
                                    fontSize: '11px',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    background: 'var(--badge-red-bg)',
                                    color: 'var(--badge-red-text)',
                                    borderColor: 'rgba(244, 63, 94, 0.3)',
                                  }}
                                >
                                  <Trash2 size={13} />
                                  <span>Eliminar</span>
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL EDITAR IDENTIDAD Y ROL DE USUARIO */}
      {editingUser && (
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
          onClick={() => setEditingUser(null)}
        >
          <div
            className="gtl-card"
            style={{
              width: '100%',
              maxWidth: '480px',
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
                marginBottom: '16px',
              }}
            >
              <strong
                style={{
                  fontSize: '15px',
                  textTransform: 'uppercase',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <Edit3 size={16} color="var(--accent-Warm)" />
                <span>Editar Usuario</span>
              </strong>
              <button
                type="button"
                className="gtl-btn-secondary"
                onClick={() => setEditingUser(null)}
                style={{ padding: '6px 8px' }}
              >
                <X size={15} />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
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
                  value={editForm.username}
                  onChange={(e) => {
                    const nextUsername = e.target.value;
                    setEditForm((prev) => {
                      const shouldSyncCode =
                        prev.role === 'operador' &&
                        (prev.operator_code === '' ||
                          prev.operator_code.toUpperCase() ===
                          prev.username.trim().toUpperCase());
                      return {
                        ...prev,
                        username: nextUsername,
                        operator_code: shouldSyncCode
                          ? nextUsername.trim().toUpperCase()
                          : prev.operator_code,
                      };
                    });
                  }}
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
                  CÓDIGO OPERADOR
                </label>
                <input
                  type="text"
                  className="gtl-input"
                  style={{ fontFamily: 'monospace' }}
                  placeholder="Ej. PEROP1AM-7397"
                  value={editForm.operator_code}
                  onChange={(e) =>
                    setEditForm((prev) => ({
                      ...prev,
                      operator_code: e.target.value.toUpperCase(),
                    }))
                  }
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
                  ROL
                </label>
                <select
                  className="gtl-select"
                  value={editForm.role}
                  onChange={(e) =>
                    setEditForm((prev) => ({ ...prev, role: e.target.value }))
                  }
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
                  TEAM LEADER (OPCIONAL — OVERRIDE BD2)
                </label>
                <input
                  type="text"
                  className="gtl-input"
                  placeholder="Vacío = usar TL de BD2"
                  value={editForm.team_leader_name}
                  onChange={(e) =>
                    setEditForm((prev) => ({
                      ...prev,
                      team_leader_name: e.target.value,
                    }))
                  }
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
                  NOMBRE PARA MOSTRAR (OPCIONAL — DISPLAY_NAME)
                </label>
                <input
                  type="text"
                  className="gtl-input"
                  placeholder="Ej. Carlos Tello"
                  value={editForm.display_name}
                  onChange={(e) =>
                    setEditForm((prev) => ({
                      ...prev,
                      display_name: e.target.value,
                    }))
                  }
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
                <button
                  type="button"
                  className="gtl-btn-secondary"
                  onClick={() => setEditingUser(null)}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="gtl-btn-primary"
                  disabled={savingEdit}
                >
                  {savingEdit ? 'Guardando...' : 'Guardar Cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
