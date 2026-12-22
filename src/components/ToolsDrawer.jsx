import { useEffect, useState } from 'react';
import {
  X,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Pencil,
  Plus,
  Trash2,
  Save,
  Copy,
  Check,
  AlertTriangle,
} from 'lucide-react';
import { supabase } from '../utils/supabaseClient';

export const DEFAULT_APP_RESOURCES = {
  forms: [
    {
      id: 'form-pe',
      label: 'VENTAS PERU',
      flag: '🇵🇪',
      url: 'https://docs.google.com/forms/d/e/1FAIpQLSe-CdjQ6N4BJ4PR90vRr6ylv1OeV4PcntkQ8UGeQicda3zVgg/viewform',
    },
    {
      id: 'form-mx',
      label: 'VENTAS MEXICO',
      flag: '🇲🇽',
      url: 'https://docs.google.com/forms/d/e/1FAIpQLSfZ3BpJ1n-HiUg7gIr9XUoEtDP701aLg5LgWsJDuKkJWXWSiA/viewform?usp=header',
    },
    {
      id: 'form-py',
      label: 'VENTAS PARAGUAY',
      flag: '🇵🇾',
      url: 'https://forms.gle/BLJsS3np97EQmZ2A8',
    },
    {
      id: 'form-uy',
      label: 'VENTAS URUGUAY',
      flag: '🇺🇾',
      url: 'https://docs.google.com/forms/d/e/1FAIpQLSdtI2U2bk_9mTLURT47rD_F6lCC4niu-zGcT6Ai6EYXSxZayw/viewform',
    },
  ],
  tools: [
    { id: 'tool-post-sale', label: 'POST SALE', url: '' },
    { id: 'tool-geodir', label: 'GEODIR', url: '' },
    { id: 'tool-objeciones', label: 'OBJECIONES', url: '' },
    { id: 'tool-ct-copilot', label: 'CT COPILOT', url: '' },
    { id: 'tool-cronox', label: 'CRONOX', url: '' },
  ],
  coverages: [
    { id: 'cov-ve', label: 'COBERTURA VENEZUELA', flag: '🇻🇪', url: '' },
    { id: 'cov-pe', label: 'COBERTURA PERU', flag: '🇵🇪', url: '' },
    { id: 'cov-cr', label: 'COBERTURA COSTA RICA', flag: '🇨🇷', url: '' },
    { id: 'cov-cl', label: 'COBERTURA CHILE', flag: '🇨🇱', url: '' },
    { id: 'cov-mx', label: 'COBERTURA MEXICO', flag: '🇲🇽', url: '' },
  ],
  objections: [
    {
      id: 'obj-1',
      title: '1. Yo ya hablé con el doctor por el chat.',
      response:
        'Claro, entiendo. Justamente por eso su solicitud llegó a nuestro sistema. Mi función ahora es darle continuidad al pedido que usted realizó y validar los datos necesarios para que pueda recibirlo.',
    },
    {
      id: 'obj-2',
      title: '2. Estoy esperando que el doctor me llame.',
      response:
        'Entiendo. Mientras espera conversar con el doctor, podemos ir confirmando los datos registrados en su solicitud y brindarle la información del producto y los precios.',
    },
    {
      id: 'obj-3',
      title: '3. Yo quiero hablar con el doctor, no con un asesor.',
      response:
        'Comprendo. La conversación que tuvo con el doctor generó esta solicitud. Yo me encargo de darle seguimiento a la orden y puedo aclararle cualquier duda sobre el producto, precio, promoción y confirmación del pedido.',
    },
    {
      id: 'obj-4',
      title: '4. El doctor me dio el precio de la unidad sin costo de envío.',
      response:
        'Entiendo. Le comento que nosotros, como asesores, somos quienes verificamos sus datos y confirmamos el pedido. Permítame indicarle nuevamente los precios y promociones que tenemos registrados en nuestra tabla de ofertas.',
    },
    {
      id: 'obj-5',
      title: '5. Ya le di toda la información al doctor y quedó en llamarme personalmente.',
      response:
        'Entiendo. Como su solicitud quedó registrada, le daré continuidad a su proceso de compra. Solo vamos a validar los datos del pedido y confirmar cómo desea recibirlo.',
    },
  ],
  protocols: [
    {
      id: 'prot-1',
      title: 'Protocolo de Buzón Específico (Chile)',
      tag: 'CHILE',
      body: 'Si el buzón dice "El número que usted a discado no tiene telefono..." → reportar como Número no existente y avisar al cuadro si eres el primero en tocar la orden.',
    },
  ],
};

function ensureArray(val, fallback) {
  return Array.isArray(val) && val.length > 0 ? val : fallback;
}

export function normalizeAppResources(raw) {
  if (!raw || typeof raw !== 'object') {
    return structuredCloneSafe(DEFAULT_APP_RESOURCES);
  }
  return {
    forms: ensureArray(raw.forms, DEFAULT_APP_RESOURCES.forms),
    tools: ensureArray(raw.tools, DEFAULT_APP_RESOURCES.tools),
    coverages: ensureArray(raw.coverages, DEFAULT_APP_RESOURCES.coverages),
    objections: ensureArray(raw.objections, DEFAULT_APP_RESOURCES.objections),
    protocols: ensureArray(raw.protocols, DEFAULT_APP_RESOURCES.protocols),
  };
}

function structuredCloneSafe(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function isValidUrl(url) {
  const trimmed = String(url || '').trim();
  return /^https?:\/\/.+/i.test(trimmed);
}

function openExternal(url) {
  if (!isValidUrl(url)) return;
  window.open(url.trim(), '_blank', 'noopener,noreferrer');
}

export default function ToolsDrawer({
  open,
  onClose,
  resources,
  onResourcesSaved,
  canEdit = false,
}) {
  const [activeTab, setActiveTab] = useState('links');
  const [expandedObjId, setExpandedObjId] = useState('obj-1');
  const [copiedId, setCopiedId] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(() => structuredCloneSafe(resources));
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  useEffect(() => {
    if (!open) return;
    const handleEsc = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  if (!open) return null;

  const startEdit = () => {
    setDraft(structuredCloneSafe(resources));
    setFeedback({ type: '', text: '' });
    setIsEditing(true);
  };

  const cancelEdit = () => {
    setDraft(structuredCloneSafe(resources));
    setFeedback({ type: '', text: '' });
    setIsEditing(false);
  };

  const handleSave = async () => {
    if (!supabase) {
      setFeedback({ type: 'error', text: 'Supabase no está configurado en este entorno.' });
      return;
    }

    setSaving(true);
    setFeedback({ type: '', text: '' });

    try {
      const cleaned = {
        forms: (draft.forms || []).filter((i) => String(i.label || '').trim()),
        tools: (draft.tools || []).filter((i) => String(i.label || '').trim()),
        coverages: (draft.coverages || []).filter((i) => String(i.label || '').trim()),
        objections: (draft.objections || []).filter((i) => String(i.title || '').trim()),
        protocols: (draft.protocols || []).filter((i) => String(i.title || '').trim()),
      };

      const payload = {
        id: 'global',
        forms: cleaned.forms,
        tools: cleaned.tools,
        coverages: cleaned.coverages,
        objections: cleaned.objections,
        protocols: cleaned.protocols,
        updated_at: new Date().toISOString(),
      };

      const { error } = await supabase
        .from('app_resources')
        .upsert(payload, { onConflict: 'id' });

      if (error) throw error;

      onResourcesSaved?.(cleaned);
      setIsEditing(false);
      setFeedback({
        type: 'success',
        text: 'Cambios guardados para todos los operadores.',
      });
    } catch (err) {
      console.error('Error guardando app_resources:', err);
      setFeedback({
        type: 'error',
        text: err?.message || 'No se pudo guardar en public.app_resources.',
      });
    } finally {
      setSaving(false);
    }
  };

  const updateListItem = (section, index, field, value) => {
    setDraft((prev) => {
      const list = [...(prev[section] || [])];
      list[index] = { ...list[index], [field]: value };
      return { ...prev, [section]: list };
    });
  };

  const removeListItem = (section, index) => {
    setDraft((prev) => {
      const list = [...(prev[section] || [])];
      list.splice(index, 1);
      return { ...prev, [section]: list };
    });
  };

  const addListItem = (section) => {
    const newId = `${section}-${Date.now()}`;
    const templates = {
      forms: { id: newId, label: '', flag: '📝', url: '' },
      tools: { id: newId, label: '', url: '' },
      coverages: { id: newId, label: '', flag: '🌐', url: '' },
      objections: { id: newId, title: '', response: '' },
      protocols: { id: newId, title: '', tag: 'AVISO', body: '' },
    };
    setDraft((prev) => ({
      ...prev,
      [section]: [...(prev[section] || []), templates[section]],
    }));
  };

  const handleCopyText = async (id, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(''), 1800);
    } catch {
      // Silencioso si el navegador bloquea portapapeles
    }
  };

  const currentData = isEditing ? draft : resources;

  return (
    <div className="gtl-tools-backdrop" onClick={onClose}>
      <aside
        className="gtl-tools-drawer"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Panel de Herramientas"
      >
        {/* Cabecera del Drawer */}
        <div className="gtl-tools-header">
          <div>
            <h2 className="gtl-tools-title">🧰 Herramientas</h2>
            <p className="gtl-tools-subtitle">
              Accesos rápidos, objeciones y protocolos operativos
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            {canEdit && !isEditing && (
              <button
                type="button"
                className="gtl-tools-icon-btn gtl-tools-edit-btn"
                onClick={startEdit}
                title="Editar enlaces, objeciones y protocolos"
              >
                <Pencil size={13} />
                <span>Editar</span>
              </button>
            )}
            <button
              type="button"
              className="gtl-tools-icon-btn"
              onClick={onClose}
              title="Cerrar panel"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Pestañas internas */}
        <div className="gtl-tools-tabs">
          <button
            type="button"
            className={`gtl-tools-tab ${activeTab === 'links' ? 'active' : ''}`}
            onClick={() => setActiveTab('links')}
          >
            🔗 Links y Coberturas
          </button>
          <button
            type="button"
            className={`gtl-tools-tab ${activeTab === 'objections' ? 'active' : ''}`}
            onClick={() => setActiveTab('objections')}
          >
            💬 Objeciones
          </button>
          <button
            type="button"
            className={`gtl-tools-tab ${activeTab === 'protocols' ? 'active' : ''}`}
            onClick={() => setActiveTab('protocols')}
          >
            📢 Protocolos
          </button>
        </div>

        {/* Mensajes de estado */}
        {feedback.text && (
          <div
            className={`gtl-tools-feedback ${feedback.type === 'error' ? 'error' : 'success'}`}
          >
            {feedback.type === 'error' && <AlertTriangle size={14} style={{ flexShrink: 0 }} />}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Contenido scrollable */}
        <div className="gtl-tools-body">
          {/* TAB 1: LINKS Y COBERTURAS */}
          {activeTab === 'links' && (
            <div className="gtl-tools-stack">
              {/* Bloque Herramientas */}
              <section className="gtl-tools-section">
                <div className="gtl-tools-section-head">
                  <span className="gtl-tools-section-title">Herramientas</span>
                  {isEditing && (
                    <button
                      type="button"
                      className="gtl-tools-add-btn"
                      onClick={() => addListItem('tools')}
                    >
                      <Plus size={12} />
                      <span>Agregar</span>
                    </button>
                  )}
                </div>

                {!isEditing ? (
                  <div className="gtl-tools-link-grid">
                    {(currentData.tools || []).map((item) => {
                      const ready = isValidUrl(item.url);
                      return (
                        <button
                          key={item.id || item.label}
                          type="button"
                          className={`gtl-tools-link-btn ${!ready ? 'is-pending' : ''}`}
                          disabled={!ready}
                          onClick={() => openExternal(item.url)}
                          title={ready ? item.url : 'URL pendiente de configurar'}
                        >
                          <span className="gtl-tools-link-label">{item.label}</span>
                          {ready ? (
                            <ExternalLink size={14} className="gtl-tools-link-icon" />
                          ) : (
                            <span className="gtl-tools-pending-badge">Pendiente</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="gtl-tools-edit-list">
                    {(draft.tools || []).map((item, idx) => (
                      <div key={item.id || idx} className="gtl-tools-edit-card">
                        <div className="gtl-tools-edit-row">
                          <input
                            type="text"
                            className="gtl-input"
                            placeholder="Nombre (ej: GEODIR)"
                            value={item.label || ''}
                            onChange={(e) => updateListItem('tools', idx, 'label', e.target.value)}
                          />
                          <button
                            type="button"
                            className="gtl-tools-del-btn"
                            onClick={() => removeListItem('tools', idx)}
                            title="Eliminar"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                        <input
                          type="url"
                          className="gtl-input"
                          placeholder="https://..."
                          value={item.url || ''}
                          onChange={(e) => updateListItem('tools', idx, 'url', e.target.value)}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Bloque Coberturas */}
              <section className="gtl-tools-section">
                <div className="gtl-tools-section-head">
                  <span className="gtl-tools-section-title">Coberturas</span>
                  {isEditing && (
                    <button
                      type="button"
                      className="gtl-tools-add-btn"
                      onClick={() => addListItem('coverages')}
                    >
                      <Plus size={12} />
                      <span>Agregar</span>
                    </button>
                  )}
                </div>

                {!isEditing ? (
                  <div className="gtl-tools-link-grid">
                    {(currentData.coverages || []).map((item) => {
                      const ready = isValidUrl(item.url);
                      return (
                        <button
                          key={item.id || item.label}
                          type="button"
                          className={`gtl-tools-link-btn ${!ready ? 'is-pending' : ''}`}
                          disabled={!ready}
                          onClick={() => openExternal(item.url)}
                          title={ready ? item.url : 'URL pendiente de configurar'}
                        >
                          <span className="gtl-tools-link-label">
                            {item.flag ? `${item.flag} ` : ''}
                            {item.label}
                          </span>
                          {ready ? (
                            <ExternalLink size={14} className="gtl-tools-link-icon" />
                          ) : (
                            <span className="gtl-tools-pending-badge">Pendiente</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="gtl-tools-edit-list">
                    {(draft.coverages || []).map((item, idx) => (
                      <div key={item.id || idx} className="gtl-tools-edit-card">
                        <div className="gtl-tools-edit-row">
                          <input
                            type="text"
                            className="gtl-input"
                            style={{ width: '58px', flexShrink: 0, textAlign: 'center' }}
                            placeholder="🌐"
                            value={item.flag || ''}
                            onChange={(e) =>
                              updateListItem('coverages', idx, 'flag', e.target.value)
                            }
                          />
                          <input
                            type="text"
                            className="gtl-input"
                            placeholder="Ej: COBERTURA PERU"
                            value={item.label || ''}
                            onChange={(e) =>
                              updateListItem('coverages', idx, 'label', e.target.value)
                            }
                          />
                          <button
                            type="button"
                            className="gtl-tools-del-btn"
                            onClick={() => removeListItem('coverages', idx)}
                            title="Eliminar"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                        <input
                          type="url"
                          className="gtl-input"
                          placeholder="https://..."
                          value={item.url || ''}
                          onChange={(e) => updateListItem('coverages', idx, 'url', e.target.value)}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Bloque Formularios (visible solo en modo edición para admin/tl) */}
              {isEditing && (
                <section className="gtl-tools-section">
                  <div className="gtl-tools-section-head">
                    <span className="gtl-tools-section-title">📝 Formularios (Menú superior)</span>
                    <button
                      type="button"
                      className="gtl-tools-add-btn"
                      onClick={() => addListItem('forms')}
                    >
                      <Plus size={12} />
                      <span>Agregar</span>
                    </button>
                  </div>
                  <div className="gtl-tools-edit-list">
                    {(draft.forms || []).map((item, idx) => (
                      <div key={item.id || idx} className="gtl-tools-edit-card">
                        <div className="gtl-tools-edit-row">
                          <input
                            type="text"
                            className="gtl-input"
                            style={{ width: '58px', flexShrink: 0, textAlign: 'center' }}
                            placeholder="📝"
                            value={item.flag || ''}
                            onChange={(e) => updateListItem('forms', idx, 'flag', e.target.value)}
                          />
                          <input
                            type="text"
                            className="gtl-input"
                            placeholder="Ej: VENTAS PERU"
                            value={item.label || ''}
                            onChange={(e) => updateListItem('forms', idx, 'label', e.target.value)}
                          />
                          <button
                            type="button"
                            className="gtl-tools-del-btn"
                            onClick={() => removeListItem('forms', idx)}
                            title="Eliminar"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                        <input
                          type="url"
                          className="gtl-input"
                          placeholder="https://docs.google.com/forms/..."
                          value={item.url || ''}
                          onChange={(e) => updateListItem('forms', idx, 'url', e.target.value)}
                        />
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* TAB 2: OBJECIONES */}
          {activeTab === 'objections' && (
            <div className="gtl-tools-stack">
              <div className="gtl-tools-section-head">
                <span className="gtl-tools-section-title">Guiones de Objeciones</span>
                {isEditing && (
                  <button
                    type="button"
                    className="gtl-tools-add-btn"
                    onClick={() => addListItem('objections')}
                  >
                    <Plus size={12} />
                    <span>Agregar</span>
                  </button>
                )}
              </div>

              {!isEditing ? (
                <div className="gtl-tools-accordion">
                  {(currentData.objections || []).map((obj) => {
                    const isOpen = expandedObjId === obj.id;
                    const isCopied = copiedId === obj.id;
                    return (
                      <div
                        key={obj.id || obj.title}
                        className={`gtl-tools-acc-card ${isOpen ? 'open' : ''}`}
                      >
                        <button
                          type="button"
                          className="gtl-tools-acc-trigger"
                          onClick={() => setExpandedObjId(isOpen ? '' : obj.id)}
                        >
                          <span>{obj.title}</span>
                          {isOpen ? (
                            <ChevronUp size={16} style={{ flexShrink: 0 }} />
                          ) : (
                            <ChevronDown size={16} style={{ flexShrink: 0 }} />
                          )}
                        </button>
                        {isOpen && (
                          <div className="gtl-tools-acc-body">
                            <p>{obj.response}</p>
                            <button
                              type="button"
                              className="gtl-tools-copy-btn"
                              onClick={() => handleCopyText(obj.id, obj.response)}
                            >
                              {isCopied ? (
                                <>
                                  <Check size={12} />
                                  <span>Copiado</span>
                                </>
                              ) : (
                                <>
                                  <Copy size={12} />
                                  <span>Copiar respuesta</span>
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="gtl-tools-edit-list">
                  {(draft.objections || []).map((obj, idx) => (
                    <div key={obj.id || idx} className="gtl-tools-edit-card">
                      <div className="gtl-tools-edit-row">
                        <input
                          type="text"
                          className="gtl-input"
                          placeholder="Objeción del cliente..."
                          value={obj.title || ''}
                          onChange={(e) =>
                            updateListItem('objections', idx, 'title', e.target.value)
                          }
                        />
                        <button
                          type="button"
                          className="gtl-tools-del-btn"
                          onClick={() => removeListItem('objections', idx)}
                          title="Eliminar"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      <textarea
                        className="gtl-input"
                        rows={3}
                        style={{ resize: 'vertical', lineHeight: 1.4 }}
                        placeholder="Respuesta recomendada..."
                        value={obj.response || ''}
                        onChange={(e) =>
                          updateListItem('objections', idx, 'response', e.target.value)
                        }
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: PROTOCOLOS */}
          {activeTab === 'protocols' && (
            <div className="gtl-tools-stack">
              <div className="gtl-tools-section-head">
                <span className="gtl-tools-section-title">Avisos Operativos</span>
                {isEditing && (
                  <button
                    type="button"
                    className="gtl-tools-add-btn"
                    onClick={() => addListItem('protocols')}
                  >
                    <Plus size={12} />
                    <span>Agregar</span>
                  </button>
                )}
              </div>

              {!isEditing ? (
                <div className="gtl-tools-protocols">
                  {(currentData.protocols || []).map((prot) => (
                    <article key={prot.id || prot.title} className="gtl-tools-protocol-card">
                      <div className="gtl-tools-protocol-head">
                        <span className="gtl-tools-protocol-title">{prot.title}</span>
                        {prot.tag && <span className="gtl-tools-protocol-tag">{prot.tag}</span>}
                      </div>
                      <p className="gtl-tools-protocol-body">{prot.body}</p>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="gtl-tools-edit-list">
                  {(draft.protocols || []).map((prot, idx) => (
                    <div key={prot.id || idx} className="gtl-tools-edit-card">
                      <div className="gtl-tools-edit-row">
                        <input
                          type="text"
                          className="gtl-input"
                          placeholder="Título del protocolo"
                          value={prot.title || ''}
                          onChange={(e) =>
                            updateListItem('protocols', idx, 'title', e.target.value)
                          }
                        />
                        <input
                          type="text"
                          className="gtl-input"
                          style={{ width: '92px', flexShrink: 0 }}
                          placeholder="Etiqueta"
                          value={prot.tag || ''}
                          onChange={(e) => updateListItem('protocols', idx, 'tag', e.target.value)}
                        />
                        <button
                          type="button"
                          className="gtl-tools-del-btn"
                          onClick={() => removeListItem('protocols', idx)}
                          title="Eliminar"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      <textarea
                        className="gtl-input"
                        rows={3}
                        style={{ resize: 'vertical', lineHeight: 1.4 }}
                        placeholder="Detalle del aviso operativo..."
                        value={prot.body || ''}
                        onChange={(e) => updateListItem('protocols', idx, 'body', e.target.value)}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Barra inferior de guardado en modo edición */}
        {isEditing && (
          <div className="gtl-tools-footer">
            <button
              type="button"
              className="gtl-btn-secondary"
              onClick={cancelEdit}
              disabled={saving}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="gtl-btn-primary"
              onClick={handleSave}
              disabled={saving}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <Save size={14} />
              <span>{saving ? 'Guardando...' : 'Guardar cambios'}</span>
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
