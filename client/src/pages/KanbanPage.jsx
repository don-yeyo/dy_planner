import { Fragment, useEffect, useState, useCallback, useRef } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Lock, CheckSquare } from 'lucide-react';
import { plannerApi } from '../services/api';
import { useAuth } from '../config/AuthContext';
import { useDialog } from '../config/DialogContext';
import { PriorityBadge, NivelBadge } from '../components/Badges';
import { PrioritySelect } from '../components/PrioritySelect';
import { UserAvatar } from '../components/UserAvatar';
import { SolicitudDetailModal } from '../components/SolicitudDetailModal';

export function KanbanPage() {
  const { isSystemsTeam, isGerencia, activeTeam } = useAuth();
  const readOnly = isGerencia && !isSystemsTeam;
  const { showAlert } = useDialog();
  const [board, setBoard] = useState({ columnas: [] });
  const [catalogos, setCatalogos] = useState(null);
  const [sprintId, setSprintId] = useState('');
  const [asignadoId, setAsignadoId] = useState('');
  const [incluirEpicas, setIncluirEpicas] = useState(false);
  const [q, setQ] = useState('');

  const [draggedCard, setDraggedCard] = useState(null); // { id, estadoId, index }
  const [dropTarget, setDropTarget] = useState(null); // { colId, index }
  const [selectedCardId, setSelectedCardId] = useState(null);

  // Edición inline en la card
  const [editingField, setEditingField] = useState(null); // { id, field: 'titulo' | 'prioridad' | 'asignado' }
  const [editingTitleVal, setEditingTitleVal] = useState('');

  const boardRef = useRef(null);
  const pointerPosRef = useRef({ x: 0, y: 0, active: false });
  const [scrollNav, setScrollNav] = useState({ left: false, right: false });

  const updateScrollNav = useCallback(() => {
    const el = boardRef.current;
    if (!el) return;
    const left = el.scrollLeft > 2;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setScrollNav((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  const scrollBoardBy = useCallback((direction) => {
    const el = boardRef.current;
    if (!el) return;
    const step = Math.max(260, Math.min(380, Math.round(el.clientWidth * 0.4)));
    el.scrollBy({ left: direction * step, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const el = boardRef.current;
    const rafId = requestAnimationFrame(updateScrollNav);
    window.addEventListener('resize', updateScrollNav);
    let ro;
    if (el && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(updateScrollNav);
      ro.observe(el);
    }
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', updateScrollNav);
      if (ro) ro.disconnect();
    };
  }, [board.columnas, updateScrollNav]);

  const loadBoard = useCallback(async () => {
    const teamParam = activeTeam && activeTeam !== 'todos' ? activeTeam : undefined;
    const [data, cats] = await Promise.all([
      plannerApi.getKanban({
        sprint_id: sprintId,
        asignado_a_id: asignadoId,
        q,
        equipo_sistemas: teamParam,
        incluir_epicas: incluirEpicas ? '1' : undefined
      }),
      catalogos ? Promise.resolve(catalogos) : plannerApi.getCatalogos()
    ]);
    setBoard(data);
    if (!catalogos) setCatalogos(cats);
  }, [sprintId, asignadoId, q, incluirEpicas, catalogos, activeTeam]);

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
    setDropTarget(null);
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

  const handleDropInColumn = async (col) => {
    if (!draggedCard) return;
    const rawTargetIdx = dropTarget?.colId === col.id ? dropTarget.index : col.items.length;
    const baseIds = col.items.map((c) => c.id);
    const sameColumn = draggedCard.estadoId === col.id;

    let finalIdx = rawTargetIdx;
    const filteredIds = baseIds.filter((id) => id !== draggedCard.id);
    if (sameColumn) {
      const sourceIdx = baseIds.indexOf(draggedCard.id);
      if (sourceIdx !== -1 && sourceIdx < rawTargetIdx) {
        finalIdx = Math.max(0, rawTargetIdx - 1);
      }
      if (sourceIdx === finalIdx) {
        clearDragState();
        return;
      }
    }

    const clampedIdx = Math.max(0, Math.min(filteredIds.length, finalIdx));
    const orderedIds = [...filteredIds];
    orderedIds.splice(clampedIdx, 0, draggedCard.id);

    const movedId = draggedCard.id;
    clearDragState();

    try {
      await plannerApi.reordenarKanban({
        estado_id: col.id,
        ordered_ids: orderedIds,
        moved_solicitud_id: movedId
      });
      await loadBoard();
    } catch (err) {
      await showAlert({
        title: 'No se pudo reordenar o mover la tarjeta',
        message: err?.response?.data?.error || err.message,
        variant: 'warning'
      });
      await loadBoard();
    }
  };

  const saveInlineField = async (cardId, patch) => {
    setEditingField(null);
    setBoard((prev) => ({
      ...prev,
      columnas: prev.columnas.map((col) => ({
        ...col,
        items: col.items.map((c) => {
          if (c.id !== cardId) return c;
          const next = { ...c, ...patch };
          if (patch.asignado_a_id !== undefined) {
            const tech = (catalogos?.tecnicos || catalogos?.usuarios_basicos || []).find((t) => t.id === Number(patch.asignado_a_id));
            next.asignado_nombre = tech?.nombre || null;
          }
          return next;
        })
      }))
    }));
    try {
      await plannerApi.updateSolicitud(cardId, patch);
      loadBoard();
    } catch (err) {
      await showAlert({
        title: 'No se pudo actualizar la tarea',
        message: err?.response?.data?.error || err.message,
        variant: 'warning'
      });
      loadBoard();
    }
  };

  const assignees = catalogos?.tecnicos || catalogos?.usuarios_basicos || [];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            Tablero
            {readOnly && <span className="badge badge-muted">Solo lectura · Gerencia</span>}
          </h1>
          <p className="page-subtitle">
            {readOnly
              ? 'Vista de seguimiento de solo lectura. Hacé clic en una tarjeta para ver su detalle y comentar.'
              : 'Arrastrá tarjetas dentro o entre columnas para ordenarlas, o hacé clic en una tarjeta para ver su detalle'}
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
          <select className="form-control" style={{ maxWidth: 220 }} value={sprintId} onChange={(e) => setSprintId(e.target.value)} aria-label="Filtrar por sprint">
            <option value="">Todos (con y sin sprint)</option>
            <option value="none">Sin sprint (Backlog)</option>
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
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              fontSize: '0.84rem',
              fontWeight: 600,
              cursor: 'pointer',
              padding: '6px 10px',
              borderRadius: 10,
              border: '1px solid var(--border)',
              background: incluirEpicas ? 'rgba(124, 58, 237, 0.1)' : 'var(--surface)'
            }}
          >
            <input
              type="checkbox"
              checked={incluirEpicas}
              onChange={(e) => setIncluirEpicas(e.target.checked)}
              data-testid="kanban-toggle-epicas"
            />
            Mostrar épicas
          </label>
        </div>
      </div>

      <div className="kanban-board-shell">
        {scrollNav.left && (
          <button
            type="button"
            className="kanban-scroll-arrow kanban-scroll-arrow-left"
            data-testid="kanban-scroll-left"
            aria-label="Desplazar tablero a la izquierda"
            title="Desplazar a la izquierda"
            onClick={() => scrollBoardBy(-1)}
          >
            <ChevronLeft size={22} />
          </button>
        )}
        {scrollNav.right && (
          <button
            type="button"
            className="kanban-scroll-arrow kanban-scroll-arrow-right"
            data-testid="kanban-scroll-right"
            aria-label="Desplazar tablero a la derecha"
            title="Desplazar a la derecha"
            onClick={() => scrollBoardBy(1)}
          >
            <ChevronRight size={22} />
          </button>
        )}

        <div className="kanban-board" data-testid="kanban-board" ref={boardRef} onScroll={updateScrollNav}>
        {(board.columnas || []).map((col, colIdx) => {
          const nextCol = board.columnas[colIdx + 1];
          const isColTargeted = Boolean(draggedCard && dropTarget?.colId === col.id);

          const shouldShowPlaceholderAt = (idx) => {
            if (!isColTargeted || dropTarget.index !== idx) return false;
            if (draggedCard.estadoId === col.id && (idx === draggedCard.index || idx === draggedCard.index + 1)) {
              return false;
            }
            return true;
          };

          return (
            <div
              key={col.id}
              data-testid={`kanban-col-${col.id}`}
              className={`kanban-column ${isColTargeted ? 'drag-over' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                if (!draggedCard) return;
                if (col.items.length === 0) {
                  if (dropTarget?.colId !== col.id || dropTarget?.index !== 0) {
                    setDropTarget({ colId: col.id, index: 0 });
                  }
                  return;
                }
                if (e.target === e.currentTarget || dropTarget?.colId !== col.id) {
                  const cards = e.currentTarget.querySelectorAll('.kanban-card');
                  let nextIdx = col.items.length;
                  if (cards.length > 0) {
                    const firstRect = cards[0].getBoundingClientRect();
                    if (e.clientY <= firstRect.top + firstRect.height / 2) {
                      nextIdx = 0;
                    } else {
                      for (let i = 0; i < cards.length; i += 1) {
                        const r = cards[i].getBoundingClientRect();
                        if (e.clientY < r.top + r.height / 2) {
                          nextIdx = i;
                          break;
                        }
                      }
                    }
                  }
                  if (dropTarget?.colId !== col.id || dropTarget?.index !== nextIdx) {
                    setDropTarget({ colId: col.id, index: nextIdx });
                  }
                }
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) {
                  setDropTarget((curr) => (curr?.colId === col.id ? null : curr));
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                handleDropInColumn(col);
              }}
            >
              <div
                className="kanban-col-header"
                style={{ borderBottomColor: col.color_hex }}
                onDragOver={(e) => {
                  if (!draggedCard) return;
                  e.preventDefault();
                  e.stopPropagation();
                  if (dropTarget?.colId !== col.id || dropTarget?.index !== 0) {
                    setDropTarget({ colId: col.id, index: 0 });
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleDropInColumn(col);
                }}
              >
                <span>{col.nombre}</span>
                <span className="badge badge-muted">{col.items.length}</span>
              </div>

              {col.items.map((card, cardIdx) => {
                const isEditingTitle = editingField?.id === card.id && editingField?.field === 'titulo';
                const isEditingPrio = editingField?.id === card.id && editingField?.field === 'prioridad';
                const isEditingAsignado = editingField?.id === card.id && editingField?.field === 'asignado';

                return (
                  <Fragment key={card.id}>
                    {shouldShowPlaceholderAt(cardIdx) && (
                      <div
                        className="kanban-drop-placeholder"
                        data-testid={`kanban-drop-placeholder-${col.id}`}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          handleDropInColumn(col);
                        }}
                      >
                        Soltar tarjeta aquí
                      </div>
                    )}
                    <div
                      data-testid={`kanban-card-${card.id}`}
                      className={`kanban-card ${card.nivel_jerarquia === 'epica' ? 'epic-card' : ''} ${draggedCard?.id === card.id ? 'dragging' : ''}`}
                      draggable={!readOnly && !editingField}
                      onDragStart={() => {
                        if (!readOnly) setDraggedCard({ id: card.id, estadoId: col.id, index: cardIdx });
                      }}
                      onDragEnd={clearDragState}
                      onDragOver={(e) => {
                        if (!draggedCard) return;
                        e.preventDefault();
                        e.stopPropagation();
                        const rect = e.currentTarget.getBoundingClientRect();
                        const insertBefore = e.clientY < rect.top + rect.height / 2;
                        const nextIdx = insertBefore ? cardIdx : cardIdx + 1;
                        if (dropTarget?.colId !== col.id || dropTarget?.index !== nextIdx) {
                          setDropTarget({ colId: col.id, index: nextIdx });
                        }
                      }}
                      onClick={() => {
                        if (!editingField) setSelectedCardId(card.id);
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 800, fontSize: '0.84rem', color: 'var(--primary)' }}>
                            {card.codigo}
                          </span>
                          {(card.nivel_jerarquia === 'epica' || card.nivel_jerarquia === 'subtarea') && (
                            <NivelBadge nivel={card.nivel_jerarquia} />
                          )}
                          {!card.sprint_id && (
                            <span className="kanban-no-sprint-chip" title="Ítem sin sprint asignado">Sin sprint</span>
                          )}
                        </span>
                        {(() => {
                          const totalChk = card.checklist_total !== undefined ? Number(card.checklist_total) : Number(card.subtareas_total || 0);
                          const doneChk = card.checklist_total !== undefined ? Number(card.checklist_completados || 0) : Number(card.subtareas_completadas || 0);
                          if (totalChk <= 0) return null;
                          return (
                            <span
                              className={`subtask-counter-badge ${doneChk === totalChk ? 'done' : ''}`}
                              data-testid={`kanban-subtask-counter-${card.id}`}
                              title="Checklist completado"
                            >
                              <CheckSquare size={11} /> {doneChk}/{totalChk}
                            </span>
                          );
                        })()}
                      </div>

                      {card.nivel_jerarquia === 'subtarea' && card.padre_codigo && (
                        <div className="kanban-parent-chip" title={card.padre_titulo || card.padre_codigo} data-testid={`kanban-parent-badge-${card.id}`}>
                          Padre: {card.padre_codigo}{card.padre_titulo ? ` · ${card.padre_titulo}` : ''}
                        </div>
                      )}

                      {card.epica_codigo && card.nivel_jerarquia !== 'epica' && (
                        <div className="epic-tag-badge" title={card.epica_titulo || card.epica_codigo} data-testid={`kanban-epic-badge-${card.id}`}>
                          {card.epica_codigo}{card.epica_titulo ? ` · ${card.epica_titulo}` : ''}
                        </div>
                      )}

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
                      ) : readOnly ? (
                        <div style={{ fontWeight: 600, fontSize: '0.88rem', width: '100%' }}>
                          {card.titulo}
                        </div>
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
                          <PrioritySelect
                            compact
                            autoFocus
                            ariaLabel="Cambiar prioridad"
                            value={card.prioridad_sistemas || card.prioridad_usuario || ''}
                            onClick={(e) => e.stopPropagation()}
                            onBlur={() => setEditingField(null)}
                            onChange={(val) => saveInlineField(card.id, { prioridad_sistemas: val || null })}
                            style={{ maxWidth: 130 }}
                          />
                        ) : readOnly ? (
                          <PriorityBadge value={card.prioridad_sistemas || card.prioridad_usuario} />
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
                        ) : readOnly ? (
                          <UserAvatar name={card.asignado_nombre} size={20} />
                        ) : (
                          <button
                            type="button"
                            className="inline-editable-trigger"
                            style={{ maxWidth: '100%' }}
                            title="Clic para cambiar asignación"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingField({ id: card.id, field: 'asignado' });
                            }}
                          >
                            <UserAvatar name={card.asignado_nombre} size={20} />
                          </button>
                        )}
                      </div>

                      {!readOnly && nextCol && (
                        <div className="kanban-card-advance-row">
                          <button
                            type="button"
                            className="kanban-card-advance-btn"
                            data-testid={`kanban-advance-${card.id}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              moveCard(card.id, nextCol.id);
                            }}
                            title={`Avanzar a ${nextCol.nombre}`}
                            aria-label={`Avanzar a ${nextCol.nombre}`}
                          >
                            <ArrowRight size={14} />
                          </button>
                        </div>
                      )}
                    </div>
                  </Fragment>
                );
              })}

              {shouldShowPlaceholderAt(col.items.length) && (
                <div
                  className="kanban-drop-placeholder"
                  data-testid={`kanban-drop-placeholder-${col.id}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleDropInColumn(col);
                  }}
                >
                  Soltar tarjeta aquí
                </div>
              )}
            </div>
          );
        })}
        </div>
      </div>

      <SolicitudDetailModal
        solicitudId={selectedCardId}
        onClose={() => setSelectedCardId(null)}
        onUpdated={loadBoard}
      />
    </div>
  );
}
