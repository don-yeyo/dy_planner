import { useEffect, useMemo, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Send, Download, Lock, Save, Trash2, X, Pencil, RotateCcw } from 'lucide-react';
import { plannerApi } from '../services/api';
import { useAuth } from '../config/AuthContext';
import { useDialog } from '../config/DialogContext';
import { Modal } from './Modal';
import { EstadoBadge, PriorityBadge, NivelBadge, AprobacionBadge, TeamBadge, ModalidadBadge } from './Badges';
import { PrioritySelect } from './PrioritySelect';
import { SubtareasChecklist } from './SubtareasChecklist';
import { SubtareasListPanel } from './SubtareasListPanel';
import { RelacionesList } from './RelacionesList';
import { AutorizadoresPanel } from './AutorizadoresPanel';
import { ReabrirSolicitudModal } from './ReabrirSolicitudModal';
import { UserAvatar } from './UserAvatar';
import { RichTextContent } from './RichTextContent';
import { RichTextEditor } from './RichTextEditor';
import { hasRichContent, stripHtmlToText } from '../utils/richHtml';
import { uploadAndReplaceInlineImagesForNovedad } from '../utils/clipboardImage';
import { beginLoading, updateLoading, endLoading } from '../services/loadingTracker';
import { formatHumanDateTime } from '../utils/dates';
import { confirmAndDeleteSolicitud } from '../utils/deleteSolicitudFlow';
import { buildAuthorColorMap, getCommentBorderColor } from '../utils/authorColors';
import {
  NOVEDAD_TIPO_EVENT,
  getStoredSystemsNovedadTipo,
  saveStoredSystemsNovedadTipo,
  confirmPublicNovedadIfNeeded
} from '../utils/novedadTipoPrefs';

export function SolicitudDetailModal({ solicitudId, onClose, onUpdated }) {
  const { user, isSystemsTeam } = useAuth();
  const { showAlert, showConfirm } = useDialog();

  const [sol, setSol] = useState(null);
  const [catalogos, setCatalogos] = useState(null);
  const [epicasList, setEpicasList] = useState([]);
  const [loading, setLoading] = useState(false);

  const [titulo, setTitulo] = useState('');
  const [estadoId, setEstadoId] = useState('');
  const [prioridad, setPrioridad] = useState('');
  const [asignadoId, setAsignadoId] = useState('');
  const [sprintId, setSprintId] = useState('');
  const [epicaId, setEpicaId] = useState('');
  const [equipoDestino, setEquipoDestino] = useState('sin_clasificar');
  const [modalidad, setModalidad] = useState('');
  const [saving, setSaving] = useState(false);

  const [novContenido, setNovContenido] = useState('');
  const [novInlineImages, setNovInlineImages] = useState([]);
  const [novTipo, setNovTipo] = useState(() =>
    isSystemsTeam ? getStoredSystemsNovedadTipo('avance') : 'mensaje_usuario'
  );
  const [novHoras, setNovHoras] = useState('0');
  const [novExtEmails, setNovExtEmails] = useState('');
  const [sendingNov, setSendingNov] = useState(false);

  const [editingNovId, setEditingNovId] = useState(null);
  const [editingNovText, setEditingNovText] = useState('');
  const [editingNovInlineImages, setEditingNovInlineImages] = useState([]);
  const [reabrirOpen, setReabrirOpen] = useState(false);

  const authorColorMap = useMemo(() => buildAuthorColorMap(sol?.novedades || []), [sol?.novedades]);

  const loadDetail = useCallback(async ({ silent = false } = {}) => {
    if (!solicitudId) return;
    if (!silent) setLoading(true);
    try {
      const [detail, cats, eps] = await Promise.all([
        plannerApi.getSolicitud(solicitudId),
        plannerApi.getCatalogos(),
        isSystemsTeam ? plannerApi.listSolicitudes({ nivel_jerarquia: 'epica', incluir_novedades: '0' }).catch(() => []) : Promise.resolve([])
      ]);
      setSol(detail);
      setCatalogos(cats);
      setEpicasList((eps || []).filter((ep) => ep.id !== detail.id));
      setTitulo(detail.titulo || '');
      setEstadoId(String(detail.estado_id || ''));
      setPrioridad(detail.prioridad_sistemas || detail.prioridad_usuario || '');
      setAsignadoId(detail.asignado_a_id ? String(detail.asignado_a_id) : '');
      setSprintId(detail.sprint_id ? String(detail.sprint_id) : '');
      setEpicaId(detail.epica_id ? String(detail.epica_id) : '');
      setEquipoDestino(detail.equipo_sistemas || 'sin_clasificar');
      setModalidad(detail.modalidad || '');
    } catch (err) {
      await showAlert({
        title: 'Error',
        message: err?.response?.data?.error || 'No se pudo cargar el detalle.',
        variant: 'error'
      });
      onClose?.();
    } finally {
      if (!silent) setLoading(false);
    }
  }, [solicitudId, isSystemsTeam, onClose, showAlert]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    if (!isSystemsTeam) {
      setNovTipo('mensaje_usuario');
      return undefined;
    }
    setNovTipo(getStoredSystemsNovedadTipo('avance'));
    const onTipoChanged = (e) => {
      if (e?.detail) setNovTipo(e.detail);
    };
    window.addEventListener(NOVEDAD_TIPO_EVENT, onTipoChanged);
    return () => window.removeEventListener(NOVEDAD_TIPO_EVENT, onTipoChanged);
  }, [isSystemsTeam]);

  const handleSaveGestion = async (e) => {
    e.preventDefault();
    if (!sol) return;
    setSaving(true);
    try {
      const payload = {
        titulo: titulo.trim() || sol.titulo,
        equipo_sistemas: equipoDestino,
        modalidad: modalidad || null,
        asignado_a_id: asignadoId ? Number(asignadoId) : null,
        sprint_id: sprintId ? Number(sprintId) : null,
        ...(sol.nivel_jerarquia === 'tarea' ? { epica_id: epicaId ? Number(epicaId) : null } : {})
      };
      if (estadoId && Number(estadoId) !== sol.estado_id) {
        payload.estado_id = Number(estadoId);
      }
      if (isSystemsTeam) {
        payload.prioridad_sistemas = prioridad || null;
      } else if (prioridad) {
        payload.prioridad_usuario = prioridad;
      }
      const updated = await plannerApi.updateSolicitud(sol.id, payload);
      if (updated) {
        setSol((prev) => (prev ? { ...prev, ...updated } : updated));
        setTitulo(updated.titulo || '');
        setEstadoId(String(updated.estado_id || ''));
        setPrioridad(updated.prioridad_sistemas || updated.prioridad_usuario || '');
        setAsignadoId(updated.asignado_a_id ? String(updated.asignado_a_id) : '');
        setSprintId(updated.sprint_id ? String(updated.sprint_id) : '');
        setEpicaId(updated.epica_id ? String(updated.epica_id) : '');
        setEquipoDestino(updated.equipo_sistemas || 'sin_clasificar');
      }
      onUpdated?.();
      try {
        await loadDetail({ silent: true });
      } catch {
        // Si un usuario no-sysadmin derivó el caso al otro equipo, conservar la vista actualizada
      }
    } catch (err) {
      await showAlert({
        title: 'No se pudo actualizar',
        message: err?.response?.data?.error || err.message,
        variant: 'warning'
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAddNovedad = async (e) => {
    e.preventDefault();
    const hasText = stripHtmlToText(novContenido).length > 0 || /<table\b/i.test(novContenido);
    const hasImgs = novInlineImages.length > 0 && /data-inline-key="/i.test(novContenido);
    if (!sol || (!hasText && !hasImgs)) return;

    const confirmed = await confirmPublicNovedadIfNeeded({
      isSystemsTeam,
      tipoNovedad: novTipo,
      showConfirm
    });
    if (!confirmed) return;

    setSendingNov(true);
    const loaderId = beginLoading('Enviando comentario...', { immediate: true });
    try {
      const extList = isSystemsTeam
        ? novExtEmails.split(/[,;\s]+/).map((s) => s.trim().toLowerCase()).filter((s) => s.includes('@'))
        : [];
      const { novedad } = await plannerApi.addNovedad(sol.id, {
        tipo_novedad: novTipo,
        visibilidad: novTipo === 'nota_interna' ? 'interna' : 'publica',
        contenido: hasText ? novContenido.trim() : '<p>Captura adjunta.</p>',
        horas_hombre: Number(novHoras || 0),
        ...(extList.length > 0 ? { destinatarios_externos: extList } : {})
      });
      if (hasImgs && novedad?.id) {
        updateLoading(loaderId, { message: 'Subiendo capturas de pantalla...' });
        await uploadAndReplaceInlineImagesForNovedad({
          solicitudId: sol.id,
          novedadId: novedad.id,
          html: novContenido,
          inlineImages: novInlineImages,
          api: plannerApi
        });
      }
      setNovContenido('');
      setNovInlineImages([]);
      setNovHoras('0');
      setNovExtEmails('');
      endLoading(loaderId);
      await loadDetail({ silent: true });
      onUpdated?.();
    } catch (err) {
      endLoading(loaderId);
      await showAlert({
        title: 'Error al agregar novedad',
        message: err?.response?.data?.error || err.message,
        variant: 'error'
      });
    } finally {
      endLoading(loaderId);
      setSendingNov(false);
    }
  };

  const handleDownload = async (adj) => {
    try {
      const res = await plannerApi.downloadAdjunto(adj.id);
      const url = URL.createObjectURL(res.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = adj.nombre_original;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      await showAlert({ title: 'Error', message: 'No se pudo descargar el adjunto.', variant: 'error' });
    }
  };

  return (
    <Modal
      isOpen={Boolean(solicitudId)}
      onClose={onClose}
      title={sol ? `${sol.codigo} · ${sol.titulo}` : 'Cargando detalle...'}
      size="lg"
    >
      {loading || !sol ? (
        <div style={{ padding: 12, color: 'var(--text-muted)' }}>Cargando información de la tarea...</div>
      ) : (
        <div data-testid="solicitud-detail-modal">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <TeamBadge equipo={sol.equipo_sistemas} />
              <ModalidadBadge modalidad={sol.modalidad} />
              <NivelBadge nivel={sol.nivel_jerarquia} />
              <EstadoBadge nombre={sol.estado_nombre} color={sol.estado_color} />
              <PriorityBadge value={sol.prioridad_usuario} prefix="Solicitante" />
              {sol.prioridad_sistemas && <PriorityBadge value={sol.prioridad_sistemas} prefix="Sistemas" />}
              <AprobacionBadge estado={sol.estado_aprobacion} />
              {sol.nivel_jerarquia === 'subtarea' && sol.padre_codigo && (
                <Link
                  to={`/solicitudes/${sol.padre_id}`}
                  className="kanban-parent-chip"
                  style={{ textDecoration: 'none' }}
                  onClick={onClose}
                >
                  Padre: {sol.padre_codigo}
                </Link>
              )}
              {sol.nivel_jerarquia === 'tarea' && sol.epica_codigo && (
                <span className="epic-tag-badge epic-tag-wrap">
                  <span>{sol.epica_codigo}{sol.epica_titulo ? ` · ${sol.epica_titulo}` : ''}</span>
                  {isSystemsTeam && (
                    <button
                      type="button"
                      className="epic-tag-remove"
                      title="Quitar épica"
                      aria-label="Quitar épica"
                      onClick={async () => {
                        await plannerApi.updateSolicitud(sol.id, { epica_id: null });
                        await loadDetail({ silent: true });
                        onUpdated?.();
                      }}
                    >
                      <X size={11} />
                    </button>
                  )}
                </span>
              )}
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {isSystemsTeam && (sol.estado_aprobacion === 'rechazada' || sol.estado_codigo === 'RECHAZADA') && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  data-testid="btn-reabrir-solicitud"
                  onClick={() => setReabrirOpen(true)}
                >
                  <RotateCcw size={14} /> Reabrir solicitud
                </button>
              )}
              <Link to={`/solicitudes/${sol.id}`} className="btn btn-secondary btn-sm" onClick={onClose}>
                <ExternalLink size={14} /> Abrir vista completa
              </Link>
            </div>
          </div>

          <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: 10, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }} data-testid="modal-summary-bar">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <strong>Equipo:</strong> <TeamBadge equipo={sol.equipo_sistemas} />
            </span>
            <span><strong>Solicitante:</strong> {sol.solicitante_nombre}</span>
            <span><strong>Área:</strong> {sol.area_nombre || 'Sin área'}</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <strong>Asignado:</strong> <UserAvatar name={sol.asignado_nombre} size={20} />
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <strong>Prioridad solicitante:</strong> <PriorityBadge value={sol.prioridad_usuario} />
            </span>
            <span><strong>Horas:</strong> {sol.horas_registradas || 0} hs</span>
          </div>

          <div style={{ padding: 12, borderRadius: 12, background: 'var(--surface-hover)', marginBottom: 14, fontSize: '0.88rem' }}>
            <RichTextContent text={sol.descripcion} />
          </div>

          {isSystemsTeam && (
            <form onSubmit={handleSaveGestion} style={{ border: '1px solid var(--border)', borderRadius: 12, padding: 12, marginBottom: 14 }}>
              <div className="form-field" style={{ marginBottom: 10 }}>
                <label className="form-label">Título</label>
                <input
                  type="text"
                  className="form-control"
                  value={titulo}
                  onChange={(e) => setTitulo(e.target.value)}
                  required
                />
              </div>
              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label">Equipo destino</label>
                  <select className="form-control" value={equipoDestino} onChange={(e) => setEquipoDestino(e.target.value)}>
                    <option value="sin_clasificar">Sin clasificar</option>
                    <option value="software">Software y Consultoría (Desarrollo)</option>
                    <option value="hardware">Hardware, Redes e Infraestructura (Técnico)</option>
                  </select>
                </div>
                <div className="form-field">
                  <label className="form-label">Clasificación</label>
                  <select className="form-control" value={modalidad} onChange={(e) => setModalidad(e.target.value)}>
                    <option value="">Sin definir</option>
                    <option value="soporte">Soporte / Ayuda</option>
                    <option value="proyecto">Proyecto nuevo</option>
                  </select>
                </div>
                <div className="form-field">
                  <label className="form-label">Estado</label>
                  <select className="form-control" value={estadoId} onChange={(e) => setEstadoId(e.target.value)}>
                    {(catalogos?.workflow_estados || []).map((est) => (
                      <option key={est.id} value={est.id}>{est.nombre}</option>
                    ))}
                  </select>
                </div>
                <div className="form-field">
                  <label className="form-label">Prioridad de gestión</label>
                  <PrioritySelect
                    ariaLabel="Prioridad de gestión"
                    allowEmpty
                    value={prioridad}
                    onChange={setPrioridad}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">Asignado a</label>
                  <select className="form-control" value={asignadoId} onChange={(e) => setAsignadoId(e.target.value)}>
                    <option value="">Sin asignar</option>
                    {(catalogos?.tecnicos || []).map((t) => (
                      <option key={t.id} value={t.id}>{t.nombre}</option>
                    ))}
                  </select>
                </div>
                <div className="form-field">
                  <label className="form-label">Sprint</label>
                  <select className="form-control" value={sprintId} onChange={(e) => setSprintId(e.target.value)}>
                    <option value="">Backlog</option>
                    {(catalogos?.sprints || []).map((sp) => (
                      <option key={sp.id} value={sp.id}>{sp.nombre}</option>
                    ))}
                  </select>
                </div>
                {sol.nivel_jerarquia === 'tarea' && (
                  <div className="form-field">
                    <label className="form-label">Épica asociada</label>
                    <select className="form-control" value={epicaId} onChange={(e) => setEpicaId(e.target.value)}>
                      <option value="">Sin épica</option>
                      {epicasList.map((ep) => (
                        <option key={ep.id} value={ep.id}>{ep.codigo} · {ep.titulo}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, gap: 8, flexWrap: 'wrap' }}>
                {['epica', 'tarea'].includes(sol.nivel_jerarquia) ? (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={async () => {
                      const deleted = await confirmAndDeleteSolicitud({ id: sol.id, showAlert, showConfirm });
                      if (deleted) {
                        onUpdated?.();
                        onClose?.();
                      }
                    }}
                  >
                    <Trash2 size={14} /> Eliminar {sol.nivel_jerarquia === 'epica' ? 'épica' : 'tarea'}
                  </button>
                ) : <span />}
                <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                  <Save size={14} /> {saving ? 'Guardando...' : 'Guardar cambios'}
                </button>
              </div>
            </form>
          )}

          {sol.nivel_jerarquia === 'solicitud' && (
            <div style={{ border: '1px solid var(--border)', borderRadius: 12, padding: 12, marginBottom: 14 }}>
              <AutorizadoresPanel
                solicitud={sol}
                catalogos={catalogos}
                canEdit={isSystemsTeam}
                onUpdated={(updatedSol) => {
                  if (updatedSol) setSol(updatedSol);
                  onUpdated?.();
                }}
              />
            </div>
          )}

          {(sol.nivel_jerarquia === 'tarea' || sol.nivel_jerarquia === 'subtarea') && (
            <SubtareasChecklist
              parentSolicitud={sol}
              canEdit={isSystemsTeam}
              onChanged={async ({ silent } = {}) => {
                await loadDetail({ silent: Boolean(silent) });
                onUpdated?.();
              }}
            />
          )}

          {sol.nivel_jerarquia === 'tarea' && (
            <SubtareasListPanel
              parentSolicitud={sol}
              catalogos={catalogos}
              canEdit={isSystemsTeam}
              onChanged={async ({ silent } = {}) => {
                await loadDetail({ silent: Boolean(silent) });
                onUpdated?.();
              }}
            />
          )}

          {(sol.relaciones || []).length > 0 && (
            <div style={{ marginBottom: 14 }}>
              <strong style={{ fontSize: '0.84rem', display: 'block', marginBottom: 6 }}>Relaciones y Bloqueos</strong>
              <RelacionesList
                relaciones={sol.relaciones}
                isSystemsTeam={isSystemsTeam}
                canEdit={isSystemsTeam}
                onDelete={(rel) => plannerApi.deleteRelacion(sol.id, rel.id).then(() => { loadDetail({ silent: true }); onUpdated?.(); })}
              />
            </div>
          )}

          {(() => {
            const visibleAdjuntos = (sol.adjuntos || []).filter((a) => !a.es_inline);
            if (visibleAdjuntos.length === 0) return null;
            return (
              <div style={{ marginBottom: 14 }}>
                <strong style={{ fontSize: '0.84rem' }}>Adjuntos ({visibleAdjuntos.length})</strong>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                  {visibleAdjuntos.map((adj) => (
                    <button key={adj.id} type="button" className="btn btn-secondary btn-sm" onClick={() => handleDownload(adj)}>
                      <Download size={13} /> {adj.nombre_original}
                    </button>
                  ))}
                </div>
              </div>
            );
          })()}

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
            <strong style={{ fontSize: '0.88rem', display: 'block', marginBottom: 8 }}>
              Novedades ({sol.novedades?.length || 0})
            </strong>
            {(sol.novedades || []).length === 0 ? (
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: 0 }}>Sin novedades registradas.</p>
            ) : (
              <div style={{ maxHeight: 220, overflowY: 'auto', marginBottom: 12 }}>
                {sol.novedades.map((nov) => {
                  const editable =
                    user?.id &&
                    Number(nov.autor_id) === Number(user.id) &&
                    !['sistema', 'cambio_estado', 'aprobacion'].includes(nov.tipo_novedad) &&
                    Date.now() - new Date(nov.creado_en).getTime() <= 6 * 60 * 60 * 1000;
                  const edited = nov.actualizado_en && new Date(nov.actualizado_en).getTime() - new Date(nov.creado_en).getTime() > 1500;
                  const borderColor = getCommentBorderColor(nov, authorColorMap);
                  return (
                    <div
                      key={nov.id}
                      className={`timeline-item ${nov.visibilidad === 'interna' ? 'internal' : ''}`}
                      style={borderColor ? { borderLeftColor: borderColor } : undefined}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', fontSize: '0.78rem', marginBottom: 2 }}>
                        <strong>{nov.autor_nombre} · {nov.tipo_novedad.replace(/_/g, ' ')}</strong>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          {nov.visibilidad === 'interna' && <span className="badge badge-alta"><Lock size={10} /> Privada</span>}
                          {Number(nov.horas_hombre) > 0 && <span className="badge badge-muted">{nov.horas_hombre} hs</span>}
                          <span style={{ color: 'var(--text-muted)' }}>
                            {formatHumanDateTime(nov.creado_en)}
                            {edited && <span className="comment-edited-tag">(editado)</span>}
                          </span>
                          {editable && editingNovId !== nov.id && (
                            <button
                              type="button"
                              className="comment-edit-btn"
                              onClick={() => { setEditingNovId(nov.id); setEditingNovText(nov.contenido || ''); }}
                            >
                              <Pencil size={10} /> Editar
                            </button>
                          )}
                        </div>
                      </div>
                      {editingNovId === nov.id ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                          <RichTextEditor
                            id={`modal-edit-nov-${nov.id}`}
                            compact
                            enableImagePaste
                            minHeight={72}
                            ariaLabel="Editar novedad"
                            value={editingNovText}
                            onChange={setEditingNovText}
                            onInlineImagesChange={setEditingNovInlineImages}
                          />
                          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setEditingNovId(null); setEditingNovInlineImages([]); }}>Cancelar</button>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={async () => {
                                const hasText = stripHtmlToText(editingNovText).length > 0 || /<table\b/i.test(editingNovText);
                                const hasImgs = editingNovInlineImages.length > 0 && /data-inline-key="/i.test(editingNovText);
                                if (!hasText && !hasImgs) return;
                                await plannerApi.updateNovedad(sol.id, nov.id, { contenido: hasText ? editingNovText.trim() : '<p>Captura adjunta.</p>' });
                                if (hasImgs) {
                                  await uploadAndReplaceInlineImagesForNovedad({
                                    solicitudId: sol.id,
                                    novedadId: nov.id,
                                    html: editingNovText,
                                    inlineImages: editingNovInlineImages,
                                    api: plannerApi
                                  });
                                }
                                setEditingNovId(null);
                                setEditingNovInlineImages([]);
                                await loadDetail({ silent: true });
                              }}
                            >
                              Guardar
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div style={{ fontSize: '0.84rem' }}><RichTextContent text={nov.contenido} /></div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <form onSubmit={handleAddNovedad} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <select
                  className="form-control"
                  style={{ maxWidth: 240 }}
                  value={novTipo}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNovTipo(val);
                    if (isSystemsTeam) saveStoredSystemsNovedadTipo(val);
                  }}
                >
                  {isSystemsTeam ? (
                    <>
                      <option value="avance">Avance</option>
                      <option value="respuesta_sistemas">Respuesta al usuario (envía Email)</option>
                      <option value="nota_interna">Nota privada del equipo</option>
                    </>
                  ) : (
                    <option value="mensaje_usuario">Mensaje / Consulta</option>
                  )}
                </select>
                {isSystemsTeam && (
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    className="form-control"
                    style={{ maxWidth: 110 }}
                    placeholder="HH"
                    value={novHoras}
                    onChange={(e) => setNovHoras(e.target.value)}
                  />
                )}
              </div>
              {isSystemsTeam && (
                <input
                  type="text"
                  className="form-control"
                  placeholder="Emails externos opcionales separados por coma (si responden, se encadena en el hilo)"
                  aria-label="Destinatarios externos"
                  value={novExtEmails}
                  onChange={(e) => setNovExtEmails(e.target.value)}
                />
              )}
              <RichTextEditor
                id="modal-novedad-editor"
                compact
                enableImagePaste
                minHeight={96}
                ariaLabel="Agregar novedad"
                value={novContenido}
                onChange={setNovContenido}
                onInlineImagesChange={setNovInlineImages}
                placeholder="Escribí una novedad o pegá una captura (Ctrl+V)..."
                onCtrlEnter={() => handleAddNovedad({ preventDefault: () => {} })}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={sendingNov || (!hasRichContent(novContenido) && novInlineImages.length === 0)}
                >
                  <Send size={14} /> Agregar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ReabrirSolicitudModal
        solicitud={sol}
        isOpen={reabrirOpen}
        onClose={() => setReabrirOpen(false)}
        onReopened={async () => {
          await loadDetail({ silent: true });
          onUpdated?.();
        }}
      />
    </Modal>
  );
}
