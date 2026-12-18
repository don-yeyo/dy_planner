import { useEffect, useState, useCallback, useRef } from 'react';
import { ArrowRight, Lock } from 'lucide-react';
import { plannerApi } from '../services/api';
import { useDialog } from '../config/DialogContext';
import { PriorityBadge, NivelBadge } from '../components/Badges';
import { UserAvatar } from '../components/UserAvatar';
import { SolicitudDetailModal } from '../components/SolicitudDetailModal';

export function KanbanPage() {
  const { showAlert } = useDialog();
  const [board, setBoard] = useState({ columnas: [] });
  const [catalogos, setCatalogos] = useState(null);
  const [sprintId, setSprintId] = useState('');
  const [asignadoId, setAsignadoId] = useState('');
  const [q, setQ] = useState('');

  const [draggedCard, setDraggedCard] = useState(null);
  const [dragOverColId, setDragOverColId] = useState(null);
  const [selectedCardId, setSelectedCardId] = useState(null);

  // Edición inline en la card
  const [editingField, setEditingField] = useState(null); // { id, field: 'titulo' | 'prioridad' | 'asignado' }
  const [editingTitleVal, setEditingTitleVal] = useState('');

  const boardRef = useRef(null);
  const pointerPosRef = useRef({ x: 0, y: 0, active: false });

  const loadBoard = useCallback(async () => {
    const [data, cats] = await Promise.all([
      plannerApi.getKanban({ sprint_id: sprintId, asignado_a_id: asignadoId, q }),
      catalogos ? Promise.resolve(catalogos) : plannerApi.getCatalogos()
    ]);
    setBoard(data);
    if (!catalogos) setCatalogos(cats);
  }, [sprintId, asignadoId, q, catalogos]);

  useEffect(() => {
    loadBoard();
  }, [loadBoard]);

  // Auto-scroll vertical y horizontal al arrastrar cerca de los bordes
  useEffect(() => {
    if (!draggedCard) {
      pointerPosRef.current.active = false;
      return undefined;
    }

    const pointerPos = pointerPosRef.current;
    pointerPos.active = true;
    let rafId = 0;

    const handleWindowDragOver = (e) => {
      if (e.clientX || e.clientY) {
        pointerPos.x = e.clientX;
        pointerPos.y = e.clientY;
      }
    };

    const tick = () => {
      if (!pointerPos.active) return;
      const { x, y } = pointerPos;
      const EDGE = 90;
      const MAX_SPEED = 18;

      if (y > 0 && y < EDGE) {
        const factor = (EDGE - y) / EDGE;
        window.scrollBy(0, -Math.ceil(MAX_SPEED * factor));
      } else if (y > window.innerHeight - EDGE) {
        const factor = (y - (window.innerHeight - EDGE)) / EDGE;
        window.scrollBy(0, Math.ceil(MAX_SPEED * factor));
      }

      const container = boardRef.current;
      if (container) {
        const rect = container.getBoundingClientRect();
        if (x > 0 && x < rect.left + EDGE) {
          const factor = (rect.left + EDGE - x) / EDGE;
          container.scrollLeft -= Math.ceil(MAX_SPEED * factor);
        } else if (x > rect.right - EDGE) {
          const factor = (x - (rect.right - EDGE)) / EDGE;
          container.scrollLeft += Math.ceil(MAX_SPEED * factor);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    window.addEventListener('dragover', handleWindowDragOver);
    rafId = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener('dragover', handleWindowDragOver);
      cancelAnimationFrame(rafId);
      pointerPos.active = false;
    };
  }, [draggedCard]);

  const clearDragState = () => {
    setDraggedCard(null);
    setDragOverColId(null);
  };

  const moveCard = async (solicitudId, estadoDestinoId) => {
    try {
      await plannerApi.moverKanban({ solicitud_id: solicitudId, estado_destino_id: estadoDestinoId });
      await loadBoard();
    } catch (err) {
      await showAlert({
        title: 'Movimiento no permitido por el workflow',
        message: err?.response?.data?.error || err.message,
        variant: 'warning'
      });
    }
  };

  const saveInlineField = async (cardId, patch) => {
    setEditingField(null);
    try {
      await plannerApi.updateSolicitud(cardId, patch);
      await loadBoard();
    } catch (err) {
      await showAlert({
        title: 'No se pudo actualizar la tarea',
        message: err?.response?.data?.error || err.message,
        variant: 'warning'
      });
    }
  };

  const assignees = catalogos?.tecnicos || catalogos?.usuarios_basicos || [];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Tablero Kanban</h1>
          <p className="page-subtitle">
            Arrastrá tarjetas entre columnas o hacé clic en una tarjeta para ver su detalle completo
          </p>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="filter-bar" style={{ marginBottom: 0 }}>
          <input
            type="search"
            className="form-control"
            style={{ maxWidth: 240 }}
            placeholder="Filtrar tarjeta..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <select className="form-control" style={{ maxWidth: 220 }} value={sprintId} onChange={(e) => setSprintId(e.target.value)}>
            <option value="">Todos los Sprints</option>
            {(catalogos?.sprints || []).map((sp) => (
              <option key={sp.id} value={sp.id}>{sp.nombre} ({sp.estado})</option>
            ))}
          </select>
          <select
            className="form-control"
            style={{ maxWidth: 230 }}
            value={asignadoId}
            onChange={(e) => setAsignadoId(e.target.value)}
            aria-label="Filtrar por asignado"
          >
            <option value="">Todos los asignados</option>
            <option value="none">Sin asignar</option>
            {assignees.map((t) => (
              <option key={t.id} value={t.id}>{t.nombre}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="kanban-board" data-testid="kanban-board" ref={boardRef}>
        {(board.columnas || []).map((col, colIdx) => {
          const nextCol = board.columnas[colIdx + 1];
          const isDropTarget = Boolean(draggedCard && dragOverColId === col.id && draggedCard.estadoId !== col.id);

          return (
            <div
              key={col.id}
              data-testid={`kanban-col-${col.id}`}
              className={`kanban-column ${isDropTarget ? 'drag-over' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverColId !== col.id) setDragOverColId(col.id);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) {
                  setDragOverColId((curr) => (curr === col.id ? null : curr));
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (draggedCard && draggedCard.estadoId !== col.id) {
                  moveCard(draggedCard.id, col.id);
                }
                clearDragState();
              }}
            >
              <div className="kanban-col-header" style={{ borderBottomColor: col.color_hex }}>
                <span>{col.nombre}</span>
                <span className="badge badge-muted">{col.items.length}</span>
              </div>

              {col.items.map((card) => {
                const isEditingTitle = editingField?.id === card.id && editingField?.field === 'titulo';
                const isEditingPrio = editingField?.id === card.id && editingField?.field === 'prioridad';
                const isEditingAsignado = editingField?.id === card.id && editingField?.field === 'asignado';

                return (
                  <div
                    key={card.id}
                    data-testid={`kanban-card-${card.id}`}
                    className={`kanban-card ${draggedCard?.id === card.id ? 'dragging' : ''}`}
                    draggable={!editingField}
                    onDragStart={() => setDraggedCard({ id: card.id, estadoId: col.id })}
                    onDragEnd={clearDragState}
                    onClick={() => {
                      if (!editingField) setSelectedCardId(card.id);
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontWeight: 800, fontSize: '0.84rem', color: 'var(--primary)' }}>
                        {card.codigo}
                      </span>
                      <NivelBadge nivel={card.nivel_jerarquia} />
                    </div>

                    {isEditingTitle ? (
                      <input
                        type="text"
                        className="form-control"
                        style={{ fontSize: '0.84rem', fontWeight: 600 }}
                        value={editingTitleVal}
                        autoFocus
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setEditingTitleVal(e.target.value)}
                        onBlur={() => {
                          const trimmed = editingTitleVal.trim();
                          if (trimmed && trimmed !== card.titulo) {
                            saveInlineField(card.id, { titulo: trimmed });
                          } else {
                            setEditingField(null);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            e.currentTarget.blur();
                          } else if (e.key === 'Escape') {
                            setEditingField(null);
                          }
                        }}
                      />
                    ) : (
                      <button
                        type="button"
                        className="inline-editable-trigger"
                        style={{ fontWeight: 600, fontSize: '0.88rem', width: '100%' }}
                        title="Clic para editar el título"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingTitleVal(card.titulo);
                          setEditingField({ id: card.id, field: 'titulo' });
                        }}
                      >
                        {card.titulo}
                      </button>
                    )}

                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      {isEditingPrio ? (
                        <select
                          className="form-control"
                          style={{ maxWidth: 140, minHeight: 28, padding: '2px 8px', fontSize: '0.78rem' }}
                          value={card.prioridad_sistemas || card.prioridad_usuario || ''}
                          autoFocus
                          onClick={(e) => e.stopPropagation()}
                          onBlur={() => setEditingField(null)}
                          onChange={(e) => saveInlineField(card.id, { prioridad_sistemas: e.target.value || null })}
                        >
                          <option value="baja">Baja</option>
                          <option value="media">Media</option>
                          <option value="alta">Alta</option>
                          <option value="critica">Crítica</option>
                        </select>
                      ) : (
                        <button
                          type="button"
                          className="inline-editable-trigger"
                          title="Clic para cambiar prioridad"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingField({ id: card.id, field: 'prioridad' });
                          }}
                        >
                          <PriorityBadge value={card.prioridad_sistemas || card.prioridad_usuario} />
                        </button>
                      )}

                      {card.esta_bloqueada && (
                        <span className="badge badge-critica"><Lock size={11} /> Bloqueada</span>
                      )}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                      {isEditingAsignado ? (
                        <select
                          className="form-control"
                          style={{ minHeight: 28, padding: '2px 8px', fontSize: '0.78rem' }}
                          value={card.asignado_a_id || ''}
                          autoFocus
                          onClick={(e) => e.stopPropagation()}
                          onBlur={() => setEditingField(null)}
                          onChange={(e) =>
                            saveInlineField(card.id, { asignado_a_id: e.target.value ? Number(e.target.value) : null })
                          }
                        >
                          <option value="">Sin asignar</option>
                          {assignees.map((t) => (
                            <option key={t.id} value={t.id}>{t.nombre}</option>
                          ))}
                        </select>
                      ) : (
                        <button
                          type="button"
                          className="inline-editable-trigger"
                          style={{ maxWidth: '65%' }}
                          title="Clic para cambiar asignación"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingField({ id: card.id, field: 'asignado' });
                          }}
                        >
                          <UserAvatar name={card.asignado_nombre} size={20} />
                        </button>
                      )}

                      {nextCol && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            moveCard(card.id, nextCol.id);
                          }}
                          title={`Mover a ${nextCol.nombre}`}
                        >
                          <ArrowRight size={13} /> {nextCol.nombre}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {isDropTarget && (
                <div className="kanban-drop-placeholder" data-testid={`kanban-drop-placeholder-${col.id}`}>
                  Soltar tarjeta aquí
                </div>
              )}
            </div>
          );
        })}
      </div>

      <SolicitudDetailModal
        solicitudId={selectedCardId}
        onClose={() => setSelectedCardId(null)}
        onUpdated={loadBoard}
      />
    </div>
  );
}
