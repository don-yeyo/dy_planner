import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Send, Download, Lock, Save, Trash2 } from 'lucide-react';
import { plannerApi } from '../services/api';
import { useAuth } from '../config/AuthContext';
import { useDialog } from '../config/DialogContext';
import { Modal } from './Modal';
import { EstadoBadge, PriorityBadge, NivelBadge, AprobacionBadge, TeamBadge } from './Badges';
import { PrioritySelect } from './PrioritySelect';
import { SubtareasChecklist } from './SubtareasChecklist';
import { UserAvatar } from './UserAvatar';
import { RichTextContent } from './RichTextContent';
import { formatHumanDateTime } from '../utils/dates';
import { confirmAndDeleteSolicitud } from '../utils/deleteSolicitudFlow';

export function SolicitudDetailModal({ solicitudId, onClose, onUpdated }) {
  const { isSystemsTeam } = useAuth();
  const { showAlert, showConfirm } = useDialog();

  const [sol, setSol] = useState(null);
  const [catalogos, setCatalogos] = useState(null);
  const [loading, setLoading] = useState(false);

  const [titulo, setTitulo] = useState('');
  const [estadoId, setEstadoId] = useState('');
  const [prioridad, setPrioridad] = useState('');
  const [asignadoId, setAsignadoId] = useState('');
  const [sprintId, setSprintId] = useState('');
  const [equipoDestino, setEquipoDestino] = useState('software');
  const [saving, setSaving] = useState(false);

  const [novContenido, setNovContenido] = useState('');
  const [novTipo, setNovTipo] = useState(isSystemsTeam ? 'avance' : 'mensaje_usuario');
  const [novHoras, setNovHoras] = useState('0');
  const [sendingNov, setSendingNov] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!solicitudId) return;
    setLoading(true);
    try {
      const [detail, cats] = await Promise.all([
        plannerApi.getSolicitud(solicitudId),
        plannerApi.getCatalogos()
      ]);
      setSol(detail);
      setCatalogos(cats);
      setTitulo(detail.titulo || '');
      setEstadoId(String(detail.estado_id || ''));
      setPrioridad(detail.prioridad_sistemas || detail.prioridad_usuario || '');
      setAsignadoId(detail.asignado_a_id ? String(detail.asignado_a_id) : '');
      setSprintId(detail.sprint_id ? String(detail.sprint_id) : '');
      setEquipoDestino(detail.equipo_sistemas || 'software');
    } catch (err) {
      await showAlert({
        title: 'Error',
        message: err?.response?.data?.error || 'No se pudo cargar el detalle.',
        variant: 'error'
      });
      onClose?.();
    } finally {
      setLoading(false);
    }
  }, [solicitudId, onClose, showAlert]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleSaveGestion = async (e) => {
    e.preventDefault();
    if (!sol) return;
    setSaving(true);
    try {
      const payload = {
        titulo: titulo.trim() || sol.titulo,
        equipo_sistemas: equipoDestino,
        asignado_a_id: asignadoId ? Number(asignadoId) : null,
        sprint_id: sprintId ? Number(sprintId) : null
      };
      if (estadoId && Number(estadoId) !== sol.estado_id) {
        payload.estado_id = Number(estadoId);
      }
      if (isSystemsTeam) {
        payload.prioridad_sistemas = prioridad || null;
      } else if (prioridad) {
        payload.prioridad_usuario = prioridad;
      }
      await plannerApi.updateSolicitud(sol.id, payload);
      await loadDetail();
      onUpdated?.();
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
    if (!sol || !novContenido.trim()) return;
    setSendingNov(true);
    try {
      await plannerApi.addNovedad(sol.id, {
        tipo_novedad: novTipo,
        visibilidad: novTipo === 'nota_interna' ? 'interna' : 'publica',
        contenido: novContenido.trim(),
        horas_hombre: Number(novHoras || 0)
      });
      setNovContenido('');
      setNovHoras('0');
      await loadDetail();
      onUpdated?.();
    } catch (err) {
      await showAlert({
        title: 'Error al agregar novedad',
        message: err?.response?.data?.error || err.message,
        variant: 'error'
      });
    } finally {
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
              <NivelBadge nivel={sol.nivel_jerarquia} />
              <EstadoBadge nombre={sol.estado_nombre} color={sol.estado_color} />
              <PriorityBadge value={sol.prioridad_sistemas || sol.prioridad_usuario} />
              <AprobacionBadge estado={sol.estado_aprobacion} />
            </div>
            <Link to={`/solicitudes/${sol.id}`} className="btn btn-secondary btn-sm" onClick={onClose}>
              <ExternalLink size={14} /> Abrir vista completa
            </Link>
          </div>

          <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: 10, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <span><strong>Solicitante:</strong> {sol.solicitante_nombre}</span>
            <span><strong>Área:</strong> {sol.area_nombre || 'Sin área'}</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <strong>Asignado:</strong> <UserAvatar name={sol.asignado_nombre} size={20} />
            </span>
            <span><strong>Horas:</strong> {sol.horas_registradas || 0} hs</span>
          </div>

          <div style={{ padding: 12, borderRadius: 12, background: 'var(--surface-hover)', marginBottom: 14, whiteSpace: 'pre-line', fontSize: '0.88rem' }}>
            {sol.descripcion}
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
                  <label className="form-label">Equipo destino (Derivar)</label>
                  <select className="form-control" value={equipoDestino} onChange={(e) => setEquipoDestino(e.target.value)}>
                    <option value="software">Software y Consultoría (Desarrollo)</option>
                    <option value="hardware">Hardware, Redes e Infraestructura (Técnico)</option>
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
                  <label className="form-label">Prioridad</label>
                  <PrioritySelect
                    ariaLabel="Prioridad"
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

          {sol.nivel_jerarquia === 'tarea' && (
            <SubtareasChecklist
              parentSolicitud={sol}
              catalogos={catalogos}
              canEdit={isSystemsTeam}
              onChanged={async () => {
                await loadDetail();
                onUpdated?.();
              }}
            />
          )}

          {sol.adjuntos?.length > 0 && (
            <div style={{ marginBottom: 14 }}>
              <strong style={{ fontSize: '0.84rem' }}>Adjuntos ({sol.adjuntos.length})</strong>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                {sol.adjuntos.map((adj) => (
                  <button key={adj.id} type="button" className="btn btn-secondary btn-sm" onClick={() => handleDownload(adj)}>
                    <Download size={13} /> {adj.nombre_original}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
            <strong style={{ fontSize: '0.88rem', display: 'block', marginBottom: 8 }}>
              Novedades ({sol.novedades?.length || 0})
            </strong>
            {(sol.novedades || []).length === 0 ? (
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: 0 }}>Sin novedades registradas.</p>
            ) : (
              <div style={{ maxHeight: 220, overflowY: 'auto', marginBottom: 12 }}>
                {sol.novedades.map((nov) => (
                  <div key={nov.id} className={`timeline-item ${nov.visibilidad === 'interna' ? 'internal' : ''}`}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', fontSize: '0.78rem', marginBottom: 2 }}>
                      <strong>{nov.autor_nombre} · {nov.tipo_novedad.replace(/_/g, ' ')}</strong>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        {nov.visibilidad === 'interna' && <span className="badge badge-alta"><Lock size={10} /> Privada</span>}
                        {Number(nov.horas_hombre) > 0 && <span className="badge badge-muted">{nov.horas_hombre} hs</span>}
                        <span style={{ color: 'var(--text-muted)' }}>{formatHumanDateTime(nov.creado_en)}</span>
                      </div>
                    </div>
                    <div style={{ fontSize: '0.84rem' }}><RichTextContent text={nov.contenido} /></div>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleAddNovedad} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <select className="form-control" style={{ maxWidth: 240 }} value={novTipo} onChange={(e) => setNovTipo(e.target.value)}>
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
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  className="form-control"
                  placeholder="Agregar novedad rápida..."
                  value={novContenido}
                  onChange={(e) => setNovContenido(e.target.value)}
                />
                <button type="submit" className="btn btn-primary btn-sm" disabled={sendingNov || !novContenido.trim()}>
                  <Send size={14} /> Agregar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Modal>
  );
}
