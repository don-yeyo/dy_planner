import { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { plannerApi } from '../services/api';
import { useAuth } from '../config/AuthContext';
import { useDialog } from '../config/DialogContext';
import { Modal } from './Modal';
import { PrioritySelect } from './PrioritySelect';
import { TeamBadge } from './Badges';

export function AprobarSistemasModal({ solicitud, catalogos, onClose, onApproved }) {
  const { userTeam } = useAuth();
  const { showAlert } = useDialog();
  const [nivel, setNivel] = useState('tarea');
  const [equipoDestino, setEquipoDestino] = useState('software');
  const [modalidad, setModalidad] = useState('');
  const [padreId, setPadreId] = useState('');
  const [epicaId, setEpicaId] = useState('');
  const [sprintId, setSprintId] = useState('');
  const [prioridadSistemas, setPrioridadSistemas] = useState('');
  const [asignadoId, setAsignadoId] = useState('');
  const [comentario, setComentario] = useState('');

  const [epicas, setEpicas] = useState([]);
  const [tareasAbiertas, setTareasAbiertas] = useState([]);
  const [sprints, setSprints] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!solicitud) return;
    const initTeam = solicitud.equipo_sistemas && solicitud.equipo_sistemas !== 'sin_clasificar'
      ? solicitud.equipo_sistemas
      : (userTeam || 'software');
    setNivel('tarea');
    setEquipoDestino(initTeam);
    setModalidad(solicitud.modalidad || '');
    setPadreId('');
    setEpicaId(solicitud.epica_id ? String(solicitud.epica_id) : '');
    setSprintId(solicitud.sprint_id ? String(solicitud.sprint_id) : '');
    setPrioridadSistemas(solicitud.prioridad_sistemas || solicitud.prioridad_usuario || 'media');
    setAsignadoId(solicitud.asignado_a_id ? String(solicitud.asignado_a_id) : '');
    setComentario('');

    Promise.all([
      plannerApi.listSolicitudes({ nivel_jerarquia: 'epica', equipo_sistemas: initTeam }).catch(() => []),
      plannerApi.listSolicitudes({ nivel_jerarquia: 'tarea', equipo_sistemas: initTeam }).catch(() => []),
      plannerApi.listSprints({ equipo_sistemas: initTeam }).catch(() => [])
    ]).then(([epList, tarList, spList]) => {
      setEpicas((epList || []).filter((e) => !e.estado_es_final));
      setTareasAbiertas((tarList || []).filter((t) => !t.estado_es_final && t.id !== solicitud.id));
      setSprints((spList || []).filter((sp) => sp.estado !== 'cerrado'));
    });
  }, [solicitud, userTeam]);

  useEffect(() => {
    if (!solicitud || !equipoDestino) return;
    Promise.all([
      plannerApi.listSolicitudes({ nivel_jerarquia: 'epica', equipo_sistemas: equipoDestino }).catch(() => []),
      plannerApi.listSolicitudes({ nivel_jerarquia: 'tarea', equipo_sistemas: equipoDestino }).catch(() => []),
      plannerApi.listSprints({ equipo_sistemas: equipoDestino }).catch(() => [])
    ]).then(([epList, tarList, spList]) => {
      setEpicas((epList || []).filter((e) => !e.estado_es_final));
      setTareasAbiertas((tarList || []).filter((t) => !t.estado_es_final && t.id !== solicitud.id));
      setSprints((spList || []).filter((sp) => sp.estado !== 'cerrado'));
    });
  }, [solicitud, equipoDestino]);

  if (!solicitud) return null;

  const team = equipoDestino || (solicitud.equipo_sistemas !== 'sin_clasificar' ? solicitud.equipo_sistemas : 'software');
  const tecnicos = (catalogos?.tecnicos || []).filter((t) => !t.equipo_sistemas || t.equipo_sistemas === team);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (nivel === 'subtarea' && !padreId) {
      await showAlert({ title: 'Tarea padre requerida', message: 'Seleccioná una tarea padre abierta para convertir esta solicitud en subtarea.', variant: 'warning' });
      return;
    }
    setSaving(true);
    try {
      const updated = await plannerApi.aprobarSistemas(solicitud.id, {
        equipo_sistemas: team,
        modalidad: modalidad || null,
        nivel_jerarquia: nivel,
        padre_id: nivel === 'subtarea' ? Number(padreId) : null,
        epica_id: nivel === 'tarea' && epicaId ? Number(epicaId) : null,
        sprint_id: nivel !== 'subtarea' && sprintId ? Number(sprintId) : null,
        prioridad_sistemas: prioridadSistemas || null,
        asignado_a_id: asignadoId ? Number(asignadoId) : null,
        comentario: comentario.trim()
      });
      onApproved?.(updated);
      onClose?.();
    } catch (err) {
      await showAlert({
        title: 'No se pudo incorporar',
        message: err?.response?.data?.error || err.message,
        variant: 'warning'
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(solicitud)}
      onClose={onClose}
      title={`Aprobar ${solicitud.codigo}`}
      loading={saving}
    >
      <form onSubmit={handleSubmit} data-testid="aprobar-sistemas-modal">
        <div style={{ marginBottom: 12, padding: 10, borderRadius: 10, background: 'var(--surface-hover)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
            <TeamBadge equipo={team} />
            <strong>{solicitud.titulo}</strong>
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            Elegí en qué se transforma esta solicitud y a dónde ingresa en la planificación del equipo.
          </div>
        </div>

        <div className="form-grid" style={{ marginBottom: 12 }}>
          <div className="form-field">
            <label className="form-label" htmlFor="triaje-equipo">Equipo destino *</label>
            <select
              id="triaje-equipo"
              className="form-control"
              value={equipoDestino}
              onChange={(e) => {
                setEquipoDestino(e.target.value);
                setSprintId('');
                setEpicaId('');
                setPadreId('');
              }}
              required
            >
              <option value="software">Software y Consultoría (Desarrollo)</option>
              <option value="hardware">Hardware, Redes e Infraestructura (Técnico)</option>
            </select>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="triaje-modalidad">Clasificación (Soporte / Proyecto)</label>
            <select
              id="triaje-modalidad"
              className="form-control"
              value={modalidad}
              onChange={(e) => setModalidad(e.target.value)}
            >
              <option value="">Sin definir</option>
              <option value="soporte">Soporte / Ayuda</option>
              <option value="proyecto">Proyecto nuevo</option>
            </select>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="triaje-nivel">Convertir en *</label>
            <select
              id="triaje-nivel"
              className="form-control"
              value={nivel}
              onChange={(e) => setNivel(e.target.value)}
            >
              <option value="tarea">Tarea</option>
              <option value="epica">Épica</option>
              <option value="subtarea" disabled={tareasAbiertas.length === 0}>
                Subtarea {tareasAbiertas.length === 0 ? '(sin tareas abiertas)' : ''}
              </option>
            </select>
          </div>

          {nivel !== 'subtarea' && (
            <div className="form-field">
              <label className="form-label" htmlFor="triaje-destino">Destino</label>
              <select
                id="triaje-destino"
                className="form-control"
                value={sprintId}
                onChange={(e) => setSprintId(e.target.value)}
              >
                <option value="">Backlog</option>
                {sprints.map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    {sp.nombre} ({sp.estado})
                  </option>
                ))}
              </select>
            </div>
          )}

          {nivel === 'subtarea' && (
            <div className="form-field form-field-full">
              <label className="form-label" htmlFor="triaje-padre">Tarea padre abierta *</label>
              <select
                id="triaje-padre"
                className="form-control"
                value={padreId}
                onChange={(e) => setPadreId(e.target.value)}
                required
              >
                <option value="">Seleccionar tarea...</option>
                {tareasAbiertas.map((t) => (
                  <option key={t.id} value={t.id}>{t.codigo} · {t.titulo}</option>
                ))}
              </select>
            </div>
          )}

          {nivel === 'tarea' && (
            <div className="form-field">
              <label className="form-label" htmlFor="triaje-epica">Épica asociada</label>
              <select
                id="triaje-epica"
                className="form-control"
                value={epicaId}
                onChange={(e) => setEpicaId(e.target.value)}
              >
                <option value="">Sin épica</option>
                {epicas.map((ep) => (
                  <option key={ep.id} value={ep.id}>{ep.codigo} · {ep.titulo}</option>
                ))}
              </select>
            </div>
          )}

          <div className="form-field">
            <label className="form-label" htmlFor="triaje-prioridad">Prioridad Sistemas</label>
            <PrioritySelect
              id="triaje-prioridad"
              ariaLabel="Prioridad Sistemas"
              value={prioridadSistemas}
              onChange={setPrioridadSistemas}
              allowEmpty
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="triaje-asignado">Asignado a</label>
            <select
              id="triaje-asignado"
              className="form-control"
              value={asignadoId}
              onChange={(e) => setAsignadoId(e.target.value)}
            >
              <option value="">Sin asignar</option>
              {tecnicos.map((t) => (
                <option key={t.id} value={t.id}>{t.nombre}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="form-field">
          <label className="form-label" htmlFor="triaje-comentario">Comentario para el solicitante (opcional)</label>
          <div
            className="alert-box alert-info"
            style={{ marginBottom: 6, padding: '6px 10px', fontSize: '0.78rem' }}
            data-testid="triaje-comentario-visibilidad"
          >
            <span>Este comentario será siempre visible para quien ingresó la solicitud (y su responsable de área).</span>
          </div>
          <textarea
            id="triaje-comentario"
            className="form-control"
            rows={2}
            value={comentario}
            onChange={(e) => setComentario(e.target.value)}
            placeholder="Escribí una aclaración o detalle visible para quien ingresó la solicitud..."
          />
        </div>

        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-success" disabled={saving} data-testid="triaje-submit-btn">
            <CheckCircle2 size={15} /> {saving ? 'Aprobando...' : 'Aprobar'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
