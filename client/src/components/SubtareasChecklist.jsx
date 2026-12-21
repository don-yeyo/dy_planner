import { useEffect, useState } from 'react';
import { Plus, Trash2, CheckSquare } from 'lucide-react';
import { plannerApi } from '../services/api';
import { useDialog } from '../config/DialogContext';

export function SubtareasChecklist({
  parentSolicitud,
  catalogos,
  canEdit = false,
  onChanged
}) {
  const { showAlert, showConfirm } = useDialog();
  const [newTitle, setNewTitle] = useState('');
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editingText, setEditingText] = useState('');
  const [optimisticDone, setOptimisticDone] = useState({});

  useEffect(() => {
    setOptimisticDone({});
  }, [parentSolicitud?.id, parentSolicitud?.subtareas]);

  if (!parentSolicitud || parentSolicitud.nivel_jerarquia !== 'tarea') return null;

  const subtareas = (parentSolicitud.subtareas || []).filter((sub) => sub.nivel_jerarquia === 'subtarea');
  const isSubDone = (sub) => (optimisticDone[sub.id] !== undefined ? optimisticDone[sub.id] : Boolean(sub.estado_es_final));
  const completedCount = subtareas.filter(isSubDone).length;

  const wfEstados = (catalogos?.workflow_estados || []).filter((e) => !e.workflow_id || e.workflow_id === parentSolicitud.workflow_id);
  const resolvedEstado = wfEstados.find((e) => e.codigo === 'RESUELTA') || wfEstados.find((e) => Boolean(e.es_final) && e.tipo_estado === 'completado') || wfEstados.find((e) => Boolean(e.es_final));
  const openEstado = wfEstados.find((e) => e.codigo === 'EN_PROGRESO') || wfEstados.find((e) => e.codigo === 'NUEVA') || wfEstados.find((e) => !e.es_final);
  const parentClosed = Boolean(parentSolicitud.estado_es_final);

  const handleToggle = async (sub) => {
    if (!canEdit) return;
    const currentlyDone = isSubDone(sub);
    const nextEstadoId = currentlyDone ? openEstado?.id : resolvedEstado?.id;
    if (!nextEstadoId) return;

    setOptimisticDone((prev) => ({ ...prev, [sub.id]: !currentlyDone }));
    try {
      await plannerApi.updateSolicitud(sub.id, { estado_id: nextEstadoId });
      await onChanged?.({ silent: true });
    } catch (err) {
      setOptimisticDone((prev) => {
        const copy = { ...prev };
        delete copy[sub.id];
        return copy;
      });
      await showAlert({
        title: 'No se pudo actualizar la subtarea',
        message: err?.response?.data?.error || err.message,
        variant: 'warning'
      });
    }
  };

  const handleSaveText = async (sub) => {
    const clean = editingText.trim();
    setEditingId(null);
    if (!clean || clean === sub.titulo) return;
    try {
      await plannerApi.updateSolicitud(sub.id, { titulo: clean });
      await onChanged?.({ silent: true });
    } catch (err) {
      await showAlert({
        title: 'No se pudo editar la subtarea',
        message: err?.response?.data?.error || err.message,
        variant: 'warning'
      });
    }
  };

  const handleDelete = async (sub) => {
    const ok = await showConfirm({
      title: `Eliminar subtarea ${sub.codigo}`,
      message: `¿Seguro que deseás eliminar la subtarea "${sub.titulo}"?`,
      variant: 'danger',
      confirmText: 'Eliminar'
    });
    if (!ok) return;
    try {
      await plannerApi.deleteSolicitud(sub.id);
      await onChanged?.({ silent: true });
    } catch (err) {
      await showAlert({
        title: 'No se pudo eliminar',
        message: err?.response?.data?.error || err.message,
        variant: 'warning'
      });
    }
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    const clean = newTitle.trim();
    if (!clean) return;
    setCreating(true);
    try {
      await plannerApi.createSolicitud({
        titulo: clean,
        descripcion: clean,
        nivel_jerarquia: 'subtarea',
        tipo_solicitud_id: parentSolicitud.tipo_solicitud_id,
        equipo_sistemas: parentSolicitud.equipo_sistemas || 'software',
        padre_id: parentSolicitud.id,
        epica_id: parentSolicitud.epica_id || null,
        sprint_id: parentSolicitud.sprint_id || null,
        area_id: parentSolicitud.area_id || null,
        prioridad_usuario: parentSolicitud.prioridad_usuario || 'media'
      });
      setNewTitle('');
      await onChanged?.({ silent: true });
    } catch (err) {
      await showAlert({
        title: 'No se pudo agregar la subtarea',
        message: err?.response?.data?.error || err.message,
        variant: 'warning'
      });
    } finally {
      setCreating(false);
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
      data-testid="subtareas-checklist"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <strong style={{ fontSize: '0.88rem', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <CheckSquare size={15} /> Subtareas ({completedCount}/{subtareas.length})
        </strong>
        {subtareas.length > 0 && (
          <span className={`subtask-counter-badge ${completedCount === subtareas.length ? 'done' : ''}`}>
            {Math.round((completedCount / subtareas.length) * 100)}%
          </span>
        )}
      </div>

      {subtareas.length === 0 ? (
        <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: '0 0 8px' }}>
          No hay subtareas cargadas.
        </p>
      ) : (
        <div className="subtask-checklist-list" style={{ marginBottom: canEdit && !parentClosed ? 10 : 0 }}>
          {subtareas.map((sub) => {
            const done = isSubDone(sub);
            const isEditing = editingId === sub.id;
            return (
              <div
                key={sub.id}
                className={`subtask-checklist-item ${done ? 'completed' : ''}`}
                data-testid={`subtask-item-${sub.id}`}
              >
                <input
                  type="checkbox"
                  checked={done}
                  disabled={!canEdit}
                  onChange={() => handleToggle(sub)}
                  aria-label={`Marcar subtarea ${sub.titulo}`}
                  style={{ width: 15, height: 15, cursor: canEdit ? 'pointer' : 'default' }}
                />
                {isEditing ? (
                  <input
                    type="text"
                    className="form-control"
                    style={{ minHeight: 28, padding: '2px 8px', fontSize: '0.84rem', flex: 1 }}
                    value={editingText}
                    autoFocus
                    onChange={(e) => setEditingText(e.target.value)}
                    onBlur={() => handleSaveText(sub)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.currentTarget.blur();
                      } else if (e.key === 'Escape') {
                        setEditingId(null);
                      }
                    }}
                  />
                ) : canEdit ? (
                  <button
                    type="button"
                    className="inline-editable-trigger subtask-text"
                    title="Clic para editar el texto"
                    onClick={() => {
                      setEditingText(sub.titulo);
                      setEditingId(sub.id);
                    }}
                  >
                    {sub.titulo}
                  </button>
                ) : (
                  <span className="subtask-text">{sub.titulo}</span>
                )}
                {canEdit && (
                  <button
                    type="button"
                    className="icon-btn icon-btn-danger"
                    style={{ width: 26, height: 26, borderRadius: 6 }}
                    title="Eliminar subtarea"
                    aria-label={`Eliminar subtarea ${sub.titulo}`}
                    onClick={() => handleDelete(sub)}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {canEdit && !parentClosed && (
        <form onSubmit={handleAdd} style={{ display: 'flex', gap: 8 }}>
          <input
            type="text"
            className="form-control"
            style={{ minHeight: 32, fontSize: '0.83rem' }}
            placeholder="Agregar ítem de subtarea..."
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
          />
          <button
            type="submit"
            className="btn btn-secondary btn-sm"
            disabled={creating || !newTitle.trim()}
            data-testid="add-subtask-btn"
          >
            <Plus size={14} /> Agregar
          </button>
        </form>
      )}
    </div>
  );
}
