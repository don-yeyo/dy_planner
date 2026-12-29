import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, ListTree, MessageSquare } from 'lucide-react';
import { plannerApi } from '../services/api';
import { useAuth } from '../config/AuthContext';
import { useDialog } from '../config/DialogContext';
import { EstadoBadge, PriorityBadge } from './Badges';
import { PrioritySelect } from './PrioritySelect';
import { UserAvatar } from './UserAvatar';
import { Modal } from './Modal';
import { RichTextEditor } from './RichTextEditor';
import { stripHtmlToText } from '../utils/richHtml';
import { uploadAndReplaceInlineImages } from '../utils/clipboardImage';
import { beginLoading, updateLoading, endLoading } from '../services/loadingTracker';

/**
 * Panel de Subtareas completas (tipo especial de tarea vinculada a una Tarea padre).
 * Cada subtarea tiene título, descripción enriquecida, responsable, prioridad, sprint y novedades propias.
 */
export function SubtareasListPanel({
  parentSolicitud,
  catalogos,
  canEdit = false,
  onChanged
}) {
  const { user } = useAuth();
  const { showAlert } = useDialog();

  const [modalOpen, setModalOpen] = useState(false);
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [inlineImages, setInlineImages] = useState([]);
  const [asignadoId, setAsignadoId] = useState('');
  const [prioridad, setPrioridad] = useState('');
  const [sprintId, setSprintId] = useState('');
  const [saving, setSaving] = useState(false);

  if (!parentSolicitud || parentSolicitud.nivel_jerarquia !== 'tarea') return null;

  const subtareas = (parentSolicitud.subtareas || []).filter((s) => s.nivel_jerarquia === 'subtarea');
  const assignees = catalogos?.tecnicos || catalogos?.usuarios_basicos || [];
  const sprints = catalogos?.sprints || [];
  const parentClosed = Boolean(parentSolicitud.estado_es_final);

  const openModal = () => {
    setTitulo('');
    setDescripcion('');
    setInlineImages([]);
    setAsignadoId(parentSolicitud.asignado_a_id ? String(parentSolicitud.asignado_a_id) : (user?.id ? String(user.id) : ''));
    setPrioridad(parentSolicitud.prioridad_sistemas || parentSolicitud.prioridad_usuario || '');
    setSprintId(parentSolicitud.sprint_id ? String(parentSolicitud.sprint_id) : '');
    setModalOpen(true);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    const cleanTitle = titulo.trim();
    const hasText = stripHtmlToText(descripcion).length >= 3;
    const hasImgs = inlineImages.length > 0 && /data-inline-key="/i.test(descripcion);
    if (!cleanTitle) return;
    if (!hasText && !hasImgs) {
      await showAlert({
        title: 'Descripción requerida',
        message: 'Completá la descripción de la subtarea o pegá una captura.',
        variant: 'warning'
      });
      return;
    }

    setSaving(true);
    const loaderId = beginLoading('Creando subtarea...', { immediate: true });
    try {
      const initialDesc = hasText ? descripcion : '<p>Ver capturas adjuntas.</p>';
      const { solicitud: created } = await plannerApi.createSolicitud({
        titulo: cleanTitle,
        descripcion: initialDesc,
        nivel_jerarquia: 'subtarea',
        tipo_solicitud_id: parentSolicitud.tipo_solicitud_id,
        equipo_sistemas: parentSolicitud.equipo_sistemas || 'software',
        padre_id: parentSolicitud.id,
        epica_id: parentSolicitud.epica_id || null,
        sprint_id: sprintId ? Number(sprintId) : null,
        area_id: parentSolicitud.area_id || null,
        asignado_a_id: asignadoId ? Number(asignadoId) : null,
        prioridad_usuario: parentSolicitud.prioridad_usuario || 'media',
        prioridad_sistemas: prioridad || null
      });

      if (hasImgs && created?.id) {
        updateLoading(loaderId, { message: 'Subiendo capturas de la subtarea...' });
        await uploadAndReplaceInlineImages({
          solicitudId: created.id,
          html: descripcion,
          inlineImages,
          api: plannerApi
        });
      }

      endLoading(loaderId);
      setModalOpen(false);
      await onChanged?.({ silent: true });
    } catch (err) {
      endLoading(loaderId);
      await showAlert({
        title: 'No se pudo crear la subtarea',
        message: err?.response?.data?.error || err.message,
        variant: 'error'
      });
    } finally {
      endLoading(loaderId);
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        border: '1px solid var(--border)',
        borderRadius: 12,
        padding: 12,
        marginBottom: 14
      }}
      data-testid="subtareas-panel"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
        <strong style={{ fontSize: '0.88rem', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <ListTree size={15} /> Subtareas ({subtareas.length})
        </strong>
        {canEdit && !parentClosed && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={openModal}
            data-testid="btn-nueva-subtarea"
          >
            <Plus size={13} /> Nueva Subtarea
          </button>
        )}
      </div>

      {subtareas.length === 0 ? (
        <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: 0 }}>
          Sin subtareas completas asociadas.
        </p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {subtareas.map((sub) => (
            <div
              key={sub.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap',
                padding: '8px 10px',
                borderRadius: 10,
                background: 'var(--surface-hover)'
              }}
              data-testid={`full-subtask-row-${sub.id}`}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <Link
                  to={`/solicitudes/${sub.id}`}
                  style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--primary)', textDecoration: 'none' }}
                >
                  {sub.codigo} · {sub.titulo}
                </Link>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 3, flexWrap: 'wrap' }}>
                  <UserAvatar name={sub.asignado_nombre} size={18} />
                  {Number(sub.cantidad_novedades) > 0 && (
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                      <MessageSquare size={11} /> {sub.cantidad_novedades}
                    </span>
                  )}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                <PriorityBadge value={sub.prioridad_sistemas || sub.prioridad_usuario} />
                <EstadoBadge nombre={sub.estado_nombre} color={sub.estado_color} />
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal isOpen={modalOpen} onClose={() => !saving && setModalOpen(false)} title={`Nueva Subtarea de ${parentSolicitud.codigo}`} size="lg" loading={saving}>
        <form onSubmit={handleCreate} data-testid="nueva-subtarea-form">
          <div className="form-field" style={{ marginBottom: 10 }}>
            <label className="form-label" htmlFor="sub-titulo">Título *</label>
            <input
              id="sub-titulo"
              type="text"
              className="form-control"
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder="Ej: Ajustar validación en formulario de alta"
              required
            />
          </div>

          <div className="form-grid" style={{ marginBottom: 10 }}>
            <div className="form-field">
              <label className="form-label" htmlFor="sub-asignado">Responsable asignado</label>
              <select
                id="sub-asignado"
                className="form-control"
                value={asignadoId}
                onChange={(e) => setAsignadoId(e.target.value)}
              >
                <option value="">Sin asignar</option>
                {assignees.map((t) => (
                  <option key={t.id} value={t.id}>{t.nombre}</option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="sub-prioridad">Prioridad Sistemas</label>
              <PrioritySelect
                id="sub-prioridad"
                ariaLabel="Prioridad Sistemas"
                allowEmpty
                value={prioridad}
                onChange={setPrioridad}
              />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="sub-sprint">Sprint (opcional)</label>
              <select
                id="sub-sprint"
                className="form-control"
                value={sprintId}
                onChange={(e) => setSprintId(e.target.value)}
              >
                <option value="">Sin sprint (Backlog)</option>
                {sprints.map((sp) => (
                  <option key={sp.id} value={sp.id}>{sp.nombre}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-field" style={{ marginBottom: 14 }}>
            <label className="form-label" htmlFor="sub-descripcion">Descripción *</label>
            <RichTextEditor
              id="sub-descripcion"
              ariaLabel="Descripción de la subtarea"
              value={descripcion}
              onChange={setDescripcion}
              enableImagePaste
              onInlineImagesChange={setInlineImages}
              placeholder="Detallá el trabajo requerido, criterios de aceptación o pegá capturas (Ctrl+V)..."
              minHeight={160}
              required
            />
          </div>

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving} data-testid="subtarea-submit-btn">
              <Plus size={14} /> {saving ? 'Creando...' : 'Crear Subtarea'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
