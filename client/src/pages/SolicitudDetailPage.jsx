import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  Copy,
  Link2,
  Download,
  Send,
  Check,
  X,
  Lock,
  Trash2,
  ArrowLeft,
  CheckCircle2
} from 'lucide-react';
import { plannerApi } from '../services/api';
import { useAuth } from '../config/AuthContext';
import { useDialog } from '../config/DialogContext';
import { EstadoBadge, PriorityBadge, NivelBadge, AprobacionBadge, TeamBadge } from '../components/Badges';
import { PrioritySelect } from '../components/PrioritySelect';
import { SubtareasChecklist } from '../components/SubtareasChecklist';
import { AprobarSistemasModal } from '../components/AprobarSistemasModal';
import { AttachmentUploader } from '../components/AttachmentUploader';
import { Modal } from '../components/Modal';
import { RichTextContent } from '../components/RichTextContent';
import { formatHumanDateTime } from '../utils/dates';
import { confirmAndDeleteSolicitud } from '../utils/deleteSolicitudFlow';

export function SolicitudDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { isSystemsTeam, isGerencia, isLeader, refreshProfile } = useAuth();
  const { showAlert, showConfirm, showPrompt } = useDialog();

  const [sol, setSol] = useState(null);
  const [catalogos, setCatalogos] = useState(null);
  const [allSolicitudes, setAllSolicitudes] = useState([]);
  const [loading, setLoading] = useState(true);

  // Novedad form
  const [tipoNovedad, setTipoNovedad] = useState(isSystemsTeam ? 'respuesta_sistemas' : 'mensaje_usuario');
  const [contenidoNov, setContenidoNov] = useState('');
  const [horasNov, setHorasNov] = useState('0');
  const [urlNov, setUrlNov] = useState('');
  const [filesNov, setFilesNov] = useState([]);

  // Relación modal
  const [relModalOpen, setRelModalOpen] = useState(false);
  const [relDestinoId, setRelDestinoId] = useState('');
  const [relTipo, setRelTipo] = useState('bloquea');

  // Gestión Sistemas
  const [prioSistemas, setPrioSistemas] = useState('');
  const [justifPrio, setJustifPrio] = useState('');
  const [asignadoId, setAsignadoId] = useState('');
  const [sprintId, setSprintId] = useState('');
  const [equipoDestino, setEquipoDestino] = useState('software');
  const [triageOpen, setTriageOpen] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    try {
      const [detail, cats] = await Promise.all([
        plannerApi.getSolicitud(id),
        plannerApi.getCatalogos()
      ]);
      setSol(detail);
      setCatalogos(cats);
      setPrioSistemas(detail.prioridad_sistemas || '');
      setJustifPrio(detail.justificacion_prioridad || '');
      setAsignadoId(detail.asignado_a_id ? String(detail.asignado_a_id) : '');
      setSprintId(detail.sprint_id ? String(detail.sprint_id) : '');
      setEquipoDestino(detail.equipo_sistemas || 'software');

      if (isSystemsTeam) {
        const list = await plannerApi.listSolicitudes({});
        setAllSolicitudes(list.filter((item) => item.id !== detail.id));
      }
    } catch (err) {
      await showAlert({
        title: 'Error',
        message: err?.response?.data?.error || 'No se pudo cargar la solicitud.',
        variant: 'error'
      });
      navigate('/portal');
    } finally {
      setLoading(false);
    }
  }, [id, isSystemsTeam, navigate, showAlert]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleEstadoChange = async (nuevoEstadoId) => {
    try {
      await plannerApi.updateSolicitud(sol.id, { estado_id: Number(nuevoEstadoId) });
      await loadDetail();
    } catch (err) {
      await showAlert({ title: 'Transición bloqueada', message: err?.response?.data?.error || err.message, variant: 'warning' });
    }
  };

  const handleSaveGestion = async () => {
    try {
      await plannerApi.updateSolicitud(sol.id, {
        equipo_sistemas: equipoDestino,
        prioridad_sistemas: prioSistemas || null,
        justificacion_prioridad: justifPrio || null,
        asignado_a_id: asignadoId ? Number(asignadoId) : null,
        sprint_id: sprintId ? Number(sprintId) : null
      });
      await showAlert({ title: 'Guardado', message: 'Prioridad y asignación actualizadas.', variant: 'success' });
      await loadDetail();
    } catch (err) {
      await showAlert({ title: 'Error', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const handleClonar = async () => {
    const ok = await showConfirm({
      title: `Clonar ${sol.codigo}`,
      message: 'Se creará una nueva solicitud clonada con los mismos datos y una relación "clonada_de". ¿Continuar?'
    });
    if (!ok) return;
    try {
      const cloned = await plannerApi.clonarSolicitud(sol.id, { incluir_subtareas: true });
      navigate(`/solicitudes/${cloned.id}`);
    } catch (err) {
      await showAlert({ title: 'Error', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const handleAddNovedad = async (e) => {
    e.preventDefault();
    try {
      const { novedad } = await plannerApi.addNovedad(sol.id, {
        tipo_novedad: tipoNovedad,
        visibilidad: tipoNovedad === 'nota_interna' ? 'interna' : 'publica',
        contenido: contenidoNov,
        horas_hombre: Number(horasNov || 0),
        url_referencia: urlNov || null
      });

      if (filesNov.length > 0) {
        const fd = new FormData();
        fd.append('novedad_id', String(novedad.id));
        filesNov.forEach((f) => fd.append('files', f));
        await plannerApi.uploadAdjuntos(sol.id, fd);
      }

      setContenidoNov('');
      setHorasNov('0');
      setUrlNov('');
      setFilesNov([]);
      await loadDetail();
    } catch (err) {
      await showAlert({ title: 'Error al registrar novedad', message: err?.response?.data?.error || err.message, variant: 'error' });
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

  const handleAddRelacion = async (e) => {
    e.preventDefault();
    try {
      await plannerApi.addRelacion(sol.id, {
        solicitud_destino_id: Number(relDestinoId),
        tipo_relacion: relTipo
      });
      setRelModalOpen(false);
      setRelDestinoId('');
      await loadDetail();
    } catch (err) {
      await showAlert({ title: 'Error', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const handleAprobar = async (aprobar) => {
    const comentario = await showPrompt({
      title: aprobar ? `Aprobar ${sol.codigo}` : `Rechazar ${sol.codigo}`,
      message: aprobar ? 'Comentario opcional:' : 'Motivo del rechazo:',
      required: !aprobar
    });
    if (comentario === null) return;
    if (aprobar) await plannerApi.aprobarSolicitud(sol.id, comentario);
    else await plannerApi.rechazarSolicitud(sol.id, comentario);
    await Promise.all([loadDetail(), refreshProfile?.()]);
  };

  const handleCopyTrackingLink = async () => {
    const url = `${window.location.origin}/tracking/${sol.id}`;
    try {
      await navigator.clipboard.writeText(url);
      await showAlert({ title: 'Enlace copiado', message: `Enlace directo de tracking:\n${url}`, variant: 'success' });
    } catch {
      await showAlert({ title: 'Enlace directo', message: url, variant: 'info' });
    }
  };

  if (loading || !sol) return <div className="card">Cargando solicitud...</div>;

  return (
    <div>
      <div className="page-header">
        <div>
          <Link to="/portal" className="btn btn-secondary btn-sm" style={{ marginBottom: 8 }}>
            <ArrowLeft size={14} /> Volver al Portal
          </Link>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h1 className="page-title">{sol.codigo} · {sol.titulo}</h1>
            <TeamBadge equipo={sol.equipo_sistemas} />
            <NivelBadge nivel={sol.nivel_jerarquia} />
            <EstadoBadge nombre={sol.estado_nombre} color={sol.estado_color} />
            <AprobacionBadge estado={sol.estado_aprobacion} />
          </div>
          <p className="page-subtitle">
            Solicitante: {sol.solicitante_nombre} · Área: {sol.area_nombre || 'Sin área'} · Horas acumuladas: <strong>{sol.horas_registradas} hs</strong>
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {isSystemsTeam && sol.nivel_jerarquia === 'solicitud' && !sol.estado_es_final && ['NUEVA', 'PEND_APROBACION'].includes(sol.estado_codigo) && (
            <button type="button" className="btn btn-success btn-sm" onClick={() => setTriageOpen(true)}>
              <CheckCircle2 size={15} /> Aprobar e incorporar
            </button>
          )}
          {sol.estado_aprobacion === 'pendiente' && (isLeader || isGerencia) && (
            <button type="button" className="btn btn-success btn-sm" onClick={() => handleAprobar(true)}>
              <Check size={15} /> Aprobar
            </button>
          )}
          {sol.estado_aprobacion === 'pendiente' && (isLeader || isSystemsTeam || isGerencia) && (
            <button type="button" className="btn btn-danger btn-sm" onClick={() => handleAprobar(false)}>
              <X size={15} /> Rechazar
            </button>
          )}
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopyTrackingLink}>
            <Link2 size={15} /> Copiar enlace tracking
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleClonar}>
            <Copy size={15} /> Clonar
          </button>
          {isSystemsTeam && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRelModalOpen(true)}>
              <Link2 size={15} /> Relacionar / Bloqueos
            </button>
          )}
          {isSystemsTeam && ['epica', 'tarea', 'subtarea'].includes(sol.nivel_jerarquia) && (
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={async () => {
                const deleted = await confirmAndDeleteSolicitud({ id: sol.id, showAlert, showConfirm });
                if (deleted) navigate('/backlog');
              }}
            >
              <Trash2 size={15} /> Eliminar
            </button>
          )}
        </div>
      </div>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Detalle de la Solicitud</h3>
            <p style={{ whiteSpace: 'pre-line', marginTop: 0 }}>{sol.descripcion}</p>
            {sol.solucion_propuesta && (
              <div style={{ marginTop: 12, padding: 12, borderRadius: 12, background: 'var(--surface-hover)' }}>
                <strong>Solución propuesta:</strong>
                <div style={{ marginTop: 4 }}>{sol.solucion_propuesta}</div>
              </div>
            )}

            {sol.datos_dinamicos_json && Object.keys(sol.datos_dinamicos_json).length > 0 && (
              <div style={{ marginTop: 14 }}>
                <strong style={{ fontSize: '0.86rem' }}>Datos específicos:</strong>
                <div className="form-grid" style={{ marginTop: 8 }}>
                  {Object.entries(sol.datos_dinamicos_json).map(([k, v]) => (
                    <div key={k} style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--surface-hover)', fontSize: '0.84rem' }}>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{k.replace(/_/g, ' ')}</div>
                      <strong>{String(v)}</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
              <PriorityBadge value={sol.prioridad_usuario} prefix="Prioridad Solicitante" />
              <PriorityBadge value={sol.prioridad_sistemas} prefix="Prioridad Equipo" />
            </div>
            {sol.justificacion_prioridad && (
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: 0 }}>
                Justificación de prioridad: {sol.justificacion_prioridad}
              </p>
            )}
          </div>

          {isSystemsTeam && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Gestión & Workflow</h3>
              <div style={{ marginBottom: 12 }}>
                <div className="form-label" style={{ marginBottom: 6 }}>Mover estado en Workflow:</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {(sol.transiciones_permitidas || []).map((est) => (
                    <button
                      key={est.id}
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleEstadoChange(est.id)}
                    >
                      Pasar a {est.nombre}
                    </button>
                  ))}
                </div>
              </div>

              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label">Equipo destino (Derivar)</label>
                  <select className="form-control" value={equipoDestino} onChange={(e) => setEquipoDestino(e.target.value)}>
                    <option value="software">Software y Consultoría (Desarrollo)</option>
                    <option value="hardware">Hardware, Redes e Infraestructura (Técnico)</option>
                  </select>
                </div>
                <div className="form-field">
                  <label className="form-label">Prioridad de gestión (según objetivos)</label>
                  <PrioritySelect
                    ariaLabel="Prioridad de gestión"
                    allowEmpty
                    value={prioSistemas}
                    onChange={setPrioSistemas}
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
                    <option value="">Backlog (sin Sprint)</option>
                    {(catalogos?.sprints || []).map((sp) => (
                      <option key={sp.id} value={sp.id}>{sp.nombre}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="form-field" style={{ marginTop: 10 }}>
                <label className="form-label">Justificación de prioridad / impacto objetivos</label>
                <input
                  type="text"
                  className="form-control"
                  value={justifPrio}
                  onChange={(e) => setJustifPrio(e.target.value)}
                  placeholder="Ej: Impacta objetivo Q1 2027 de Planta"
                />
              </div>
              <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={handleSaveGestion}>
                  Guardar gestión
                </button>
              </div>
            </div>
          )}

          {sol.nivel_jerarquia === 'tarea' && (
            <div className="card">
              <SubtareasChecklist
                parentSolicitud={sol}
                catalogos={catalogos}
                canEdit={isSystemsTeam}
                onChanged={loadDetail}
              />
            </div>
          )}

          {(sol.relaciones?.length > 0 || (sol.nivel_jerarquia !== 'tarea' && sol.subtareas?.length > 0) || sol.adjuntos?.length > 0) && (
            <div className="card">
              {sol.relaciones?.length > 0 && (
                <div style={{ marginBottom: 14 }}>
                  <h4 style={{ marginTop: 0, marginBottom: 8 }}>Relaciones y Bloqueos</h4>
                  {sol.relaciones.map((r) => (
                    <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px', borderRadius: 10, background: 'var(--surface-hover)', marginBottom: 6 }}>
                      <div>
                        <span className="badge badge-muted" style={{ marginRight: 8 }}>{r.tipo_relacion.replace(/_/g, ' ')}</span>
                        <Link to={`/solicitudes/${r.solicitud_destino_id}`} style={{ fontWeight: 600 }}>
                          {r.destino_codigo} · {r.destino_titulo}
                        </Link>
                      </div>
                      {isSystemsTeam && (
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 30, height: 30 }}
                          onClick={() => plannerApi.deleteRelacion(sol.id, r.id).then(loadDetail)}
                          aria-label="Eliminar relación"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {sol.nivel_jerarquia !== 'tarea' && sol.subtareas?.length > 0 && (
                <div style={{ marginBottom: 14 }}>
                  <h4 style={{ marginTop: 0, marginBottom: 8 }}>Tareas asociadas</h4>
                  {sol.subtareas.map((sub) => (
                    <div key={sub.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 10px', borderRadius: 10, background: 'var(--surface-hover)', marginBottom: 6 }}>
                      <Link to={`/solicitudes/${sub.id}`} style={{ fontWeight: 600 }}>{sub.codigo} · {sub.titulo}</Link>
                      <EstadoBadge nombre={sub.estado_nombre} color={sub.estado_color} />
                    </div>
                  ))}
                </div>
              )}

              {sol.adjuntos?.length > 0 && (
                <div>
                  <h4 style={{ marginTop: 0, marginBottom: 8 }}>Archivos Adjuntos</h4>
                  {sol.adjuntos.map((adj) => (
                    <div key={adj.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px', borderRadius: 10, background: 'var(--surface-hover)', marginBottom: 6 }}>
                      <span>{adj.nombre_original} ({Math.max(1, Math.round(adj.tamano_bytes / 1024))} KB)</span>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleDownload(adj)}>
                        <Download size={14} /> Descargar
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0 }}>Línea de Tiempo de Novedades</h3>
          {(sol.novedades || []).length === 0 ? (
            <p style={{ color: 'var(--text-muted)' }}>Aún no hay novedades registradas.</p>
          ) : (
            <div style={{ marginBottom: 18 }}>
              {sol.novedades.map((nov) => (
                <div key={nov.id} className={`timeline-item ${nov.visibilidad === 'interna' ? 'internal' : ''}`}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                    <span style={{ fontWeight: 700, fontSize: '0.84rem' }}>
                      {nov.autor_nombre} · {nov.tipo_novedad.replace(/_/g, ' ')}
                    </span>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      {nov.visibilidad === 'interna' && (
                        <span className="badge badge-alta"><Lock size={11} /> Privada IT</span>
                      )}
                      {Number(nov.horas_hombre) > 0 && (
                        <span className="badge badge-muted">{nov.horas_hombre} hs</span>
                      )}
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{formatHumanDateTime(nov.creado_en)}</span>
                    </div>
                  </div>
                  <div style={{ fontSize: '0.88rem' }}><RichTextContent text={nov.contenido} /></div>
                  {nov.url_referencia && (
                    <div style={{ marginTop: 4, fontSize: '0.8rem' }}>
                      <a href={nov.url_referencia} target="_blank" rel="noreferrer" style={{ color: '#2563eb' }}>
                        {nov.url_referencia}
                      </a>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <form onSubmit={handleAddNovedad} style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
            <h4 style={{ marginTop: 0 }}>Registrar nueva novedad</h4>
            <div className="form-grid" style={{ marginBottom: 10 }}>
              <div className="form-field">
                <label className="form-label">Tipo de novedad</label>
                <select className="form-control" value={tipoNovedad} onChange={(e) => setTipoNovedad(e.target.value)}>
                  {isSystemsTeam ? (
                    <>
                      <option value="respuesta_sistemas">Respuesta al usuario (envía Email)</option>
                      <option value="avance">Avance operativo</option>
                      <option value="nota_interna">Nota privada del equipo</option>
                    </>
                  ) : (
                    <option value="mensaje_usuario">Mensaje / Consulta del solicitante</option>
                  )}
                </select>
              </div>
              {isSystemsTeam && (
                <div className="form-field">
                  <label className="form-label">Horas hombre (HH)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    className="form-control"
                    value={horasNov}
                    onChange={(e) => setHorasNov(e.target.value)}
                  />
                </div>
              )}
            </div>
            <div className="form-field" style={{ marginBottom: 10 }}>
              <textarea
                className="form-control"
                rows={3}
                value={contenidoNov}
                onChange={(e) => setContenidoNov(e.target.value)}
                placeholder="Escribí la respuesta, avance o nota interna..."
                required
              />
            </div>
            <div className="form-field" style={{ marginBottom: 10 }}>
              <input
                type="url"
                className="form-control"
                value={urlNov}
                onChange={(e) => setUrlNov(e.target.value)}
                placeholder="URL de referencia opcional (https://...)"
              />
            </div>
            <div style={{ marginBottom: 12 }}>
              <AttachmentUploader files={filesNov} onChange={setFilesNov} />
            </div>
            <button type="submit" className="btn btn-primary">
              <Send size={15} /> Guardar Novedad
            </button>
          </form>
        </div>
      </div>

      <Modal isOpen={relModalOpen} onClose={() => setRelModalOpen(false)} title={`Relacionar ${sol.codigo}`}>
        <form onSubmit={handleAddRelacion}>
          <div className="form-field" style={{ marginBottom: 12 }}>
            <label className="form-label">Tipo de relación</label>
            <select className="form-control" value={relTipo} onChange={(e) => setRelTipo(e.target.value)}>
              <option value="bloquea">Esta solicitud BLOQUEA a...</option>
              <option value="es_bloqueada_por">Esta solicitud ES BLOQUEADA POR...</option>
              <option value="depende_de">Depende de</option>
              <option value="relacionada_con">Relacionada con</option>
              <option value="duplica">Duplica a</option>
            </select>
          </div>
          <div className="form-field">
            <label className="form-label">Solicitud destino</label>
            <select className="form-control" value={relDestinoId} onChange={(e) => setRelDestinoId(e.target.value)} required>
              <option value="">Seleccionar...</option>
              {allSolicitudes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.codigo} · {item.titulo}
                </option>
              ))}
            </select>
          </div>
          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setRelModalOpen(false)}>Cancelar</button>
            <button type="submit" className="btn btn-primary">Vincular</button>
          </div>
        </form>
      </Modal>

      <AprobarSistemasModal
        solicitud={triageOpen ? sol : null}
        catalogos={catalogos}
        onClose={() => setTriageOpen(false)}
        onApproved={async () => {
          setTriageOpen(false);
          await Promise.all([loadDetail(), refreshProfile?.()]);
        }}
      />
    </div>
  );
}
