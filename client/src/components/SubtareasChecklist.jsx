import { useEffect, useState } from 'react';
import { Plus, Trash2, CheckSquare } from 'lucide-react';
import { plannerApi } from '../services/api';
import { useDialog } from '../config/DialogContext';

/**
 * Checklist rápido propio de una Tarea o Subtarea (tabla pl_solicitud_checklist).
 * Independiente de las Subtareas completas, que tienen su propia ficha y novedades.
 */
export function SubtareasChecklist({
  parentSolicitud,
  canEdit = false,
  onChanged
}) {
  const { showAlert, showConfirm } = useDialog();
  const [newText, setNewText] = useState('');
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editingText, setEditingText] = useState('');
  const [optimisticDone, setOptimisticDone] = useState({});

  useEffect(() => {
    setOptimisticDone({});
  }, [parentSolicitud?.id, parentSolicitud?.checklist]);

  if (!parentSolicitud || !['tarea', 'subtarea'].includes(parentSolicitud.nivel_jerarquia)) return null;

  const items = Array.isArray(parentSolicitud.checklist) ? parentSolicitud.checklist : [];
  const isItemDone = (item) => (optimisticDone[item.id] !== undefined ? optimisticDone[item.id] : Boolean(item.completado));
  const completedCount = items.filter(isItemDone).length;
  const parentClosed = Boolean(parentSolicitud.estado_es_final);

  const handleToggle = async (item) => {
    if (!canEdit) return;
    const currentlyDone = isItemDone(item);
    setOptimisticDone((prev) => ({ ...prev, [item.id]: !currentlyDone }));
    try {
      await plannerApi.updateChecklistItem(parentSolicitud.id, item.id, { completado: !currentlyDone });
      await onChanged?.({ silent: true });
    } catch (err) {
      setOptimisticDone((prev) => {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      });
      await showAlert({
        title: 'No se pudo actualizar el ítem',
        message: err?.response?.data?.error || err.message,
        variant: 'warning'
      });
    }
  };

  const handleSaveText = async (item) => {
    const clean = editingText.trim();
    setEditingId(null);
    if (!clean || clean === item.texto) return;
    try {
      await plannerApi.updateChecklistItem(parentSolicitud.id, item.id, { texto: clean });
      await onChanged?.({ silent: true });
    } catch (err) {
      await showAlert({
        title: 'No se pudo editar el ítem',
        message: err?.response?.data?.error || err.message,
        variant: 'warning'
      });
    }
  };

  const handleDelete = async (item) => {
    const ok = await showConfirm({
      title: 'Eliminar ítem del checklist',
      message: `¿Seguro que deseás eliminar "${item.texto}"?`,
      variant: 'danger',
      confirmText: 'Eliminar'
    });
    if (!ok) return;
    try {
      await plannerApi.deleteChecklistItem(parentSolicitud.id, item.id);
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
    const clean = newText.trim();
    if (!clean) return;
    setCreating(true);
    try {
      await plannerApi.addChecklistItem(parentSolicitud.id, { texto: clean });
      setNewText('');
      await onChanged?.({ silent: true });
    } catch (err) {
      await showAlert({
        title: 'No se pudo agregar al checklist',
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
          <CheckSquare size={15} /> Checklist ({completedCount}/{items.length})
        </strong>
        {items.length > 0 && (
          <span className={`subtask-counter-badge ${completedCount === items.length ? 'done' : ''}`}>
            {Math.round((completedCount / items.length) * 100)}%
          </span>
        )}
      </div>

      {items.length === 0 ? (
        <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: '0 0 8px' }}>
          No hay ítems en el checklist.
        </p>
      ) : (
        <div className="subtask-checklist-list" style={{ marginBottom: canEdit && !parentClosed ? 10 : 0 }}>
          {items.map((item) => {
            const done = isItemDone(item);
            const isEditing = editingId === item.id;
            return (
              <div
                key={item.id}
                className={`subtask-checklist-item ${done ? 'completed' : ''}`}
                data-testid={`subtask-item-${item.id}`}
              >
                <input
                  type="checkbox"
                  checked={done}
                  disabled={!canEdit}
                  onChange={() => handleToggle(item)}
                  aria-label={`Marcar ítem ${item.texto}`}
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
                    onBlur={() => handleSaveText(item)}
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
                      setEditingText(item.texto);
                      setEditingId(item.id);
                    }}
                  >
                    {item.texto}
                  </button>
                ) : (
                  <span className="subtask-text">{item.texto}</span>
                )}
                {canEdit && (
                  <button
                    type="button"
                    className="icon-btn icon-btn-danger"
                    style={{ width: 26, height: 26, borderRadius: 6 }}
                    title="Eliminar ítem"
                    aria-label={`Eliminar ítem ${item.texto}`}
                    onClick={() => handleDelete(item)}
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
            placeholder="Agregar ítem rápido de verificación..."
            value={newText}
            onChange={(e) => setNewText(e.target.value)}
          />
          <button
            type="submit"
            className="btn btn-secondary btn-sm"
            disabled={creating || !newText.trim()}
            data-testid="add-subtask-btn"
          >
            <Plus size={14} /> Agregar
          </button>
        </form>
      )}
    </div>
  );
}
