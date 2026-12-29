import { Fragment, useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Plus,
  Play,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  GripVertical,
  ArrowUp,
  ArrowDown,
  Layers,
  Calendar,
  Link2,
  Trash2,
  CheckSquare,
  X
} from 'lucide-react';
import { plannerApi } from '../services/api';
import { useAuth } from '../config/AuthContext';
import { useDialog } from '../config/DialogContext';
import { EstadoBadge, PriorityBadge, NivelBadge } from '../components/Badges';
import { PrioritySelect } from '../components/PrioritySelect';
import { Modal } from '../components/Modal';
import { UserAvatar } from '../components/UserAvatar';
import { RichTextEditor } from '../components/RichTextEditor';
import { formatHumanDate } from '../utils/dates';
import { confirmAndDeleteSolicitud } from '../utils/deleteSolicitudFlow';

const SPRINT_STATUS_ORDER = { activo: 0, planificado: 1, cerrado: 2 };
const LAST_ASSIGNEE_KEY = 'dy_planner_last_assignee';

function PlanItemRow({
  item,
  index,
  totalCount,
  groupKey,
  sprints,
  epicas,
  catalogos,
  assignees,
  readOnly = false,
  editingCell,
  setEditingCell,
  editingTitleVal,
  setEditingTitleVal,
  onInlinePatch,
  onDeleteItem,
  onMoveStep,
  draggedItem,
  onDragStartItem,
  onDragEndItem,
  dropTarget,
  onSetDropTarget,
  onDropItem
}) {
  const isEditingTitle = editingCell?.id === item.id && editingCell?.field === 'titulo';
  const isEditingEstado = editingCell?.id === item.id && editingCell?.field === 'estado';
  const isEditingPrio = editingCell?.id === item.id && editingCell?.field === 'prioridad';
  const isEditingAsignado = editingCell?.id === item.id && editingCell?.field === 'asignado';
  const isEditingEpica = editingCell?.id === item.id && editingCell?.field === 'epica';

  const isEpic = item.nivel_jerarquia === 'epica';
  const showDropBefore =
    draggedItem &&
    dropTarget?.groupKey === groupKey &&
    dropTarget.index === index &&
    !(draggedItem.groupKey === groupKey && (draggedItem.index === index || draggedItem.index + 1 === index));

  return (
    <Fragment>
      {showDropBefore && (
        <div
          className="item-drop-line"
          data-testid={`backlog-drop-line-${groupKey}`}
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onDropItem(groupKey, item.sprint_id || null);
          }}
        >
          Soltar ítem aquí
        </div>
      )}
      <div
        data-testid={`plan-item-row-${item.id}`}
        className={`backlog-item-row ${isEpic ? 'epic-row' : ''} ${draggedItem?.id === item.id ? 'dragging' : ''}`}
        draggable={!readOnly && !editingCell}
        onDragStart={() => {
          if (!readOnly) onDragStartItem({ id: item.id, sprintId: item.sprint_id || null, groupKey, index });
        }}
        onDragEnd={onDragEndItem}
        onDragOver={(e) => {
          if (!draggedItem) return;
          e.preventDefault();
          e.stopPropagation();
          const rect = e.currentTarget.getBoundingClientRect();
          const before = e.clientY < rect.top + rect.height / 2;
          onSetDropTarget(groupKey, before ? index : index + 1);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onDropItem(groupKey, item.sprint_id || null);
        }}
      >
        <div className="backlog-item-main">
          {!readOnly && (
            <>
              <span className="drag-handle" title="Arrastrar para reordenar o mover entre Sprints y Backlog">
                <GripVertical size={16} />
              </span>

              <div className="reorder-btns">
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 24, height: 24, borderRadius: 6 }}
                  disabled={index === 0}
                  onClick={() => onMoveStep(groupKey, index, -1)}
                  aria-label="Subir ítem"
                  title="Subir ítem"
                >
                  <ArrowUp size={12} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 24, height: 24, borderRadius: 6 }}
                  disabled={index >= totalCount - 1}
                  onClick={() => onMoveStep(groupKey, index, 1)}
                  aria-label="Bajar ítem"
                  title="Bajar ítem"
                >
                  <ArrowDown size={12} />
                </button>
              </div>
            </>
          )}

          <Link
            to={`/solicitudes/${item.id}`}
            style={{ fontWeight: 800, color: 'var(--primary)', fontSize: '0.82rem', flexShrink: 0 }}
          >
            {item.codigo}
          </Link>

          <NivelBadge nivel={item.nivel_jerarquia} />

          <div style={{ minWidth: 0, flex: 1 }}>
            {isEditingTitle ? (
              <input
                type="text"
                className="form-control"
                style={{ minHeight: 28, padding: '2px 8px', fontSize: '0.84rem', fontWeight: 600 }}
                value={editingTitleVal}
                autoFocus
                onChange={(e) => setEditingTitleVal(e.target.value)}
                onBlur={() => {
                  const trimmed = editingTitleVal.trim();
                  if (trimmed && trimmed !== item.titulo) {
                    onInlinePatch(item.id, { titulo: trimmed });
                  } else {
                    setEditingCell(null);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.currentTarget.blur();
                  } else if (e.key === 'Escape') {
                    setEditingCell(null);
                  }
                }}
              />
            ) : (
              <button
                type="button"
                className={`inline-editable-trigger ${isEpic ? 'epic-row-title' : ''}`}
                style={{ fontWeight: isEpic ? 800 : 600, fontSize: isEpic ? '0.9rem' : '0.86rem', maxWidth: '100%' }}
                title="Clic para editar título"
                onClick={() => {
                  setEditingTitleVal(item.titulo);
                  setEditingCell({ id: item.id, field: 'titulo' });
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.titulo}</span>
              </button>
            )}
            {(!isEpic && (item.epica_codigo || !readOnly || Number(item.subtareas_total) > 0)) && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2, flexWrap: 'wrap' }}>
                {isEditingEpica ? (
                  <select
                    className="form-control"
                    style={{ minHeight: 24, padding: '1px 6px', fontSize: '0.73rem', maxWidth: 220 }}
                    value={item.epica_id || ''}
                    autoFocus
                    aria-label={`Asignar épica a ${item.codigo}`}
                    onBlur={() => setEditingCell(null)}
                    onChange={(e) => onInlinePatch(item.id, { epica_id: e.target.value ? Number(e.target.value) : null })}
                  >
                    <option value="">Sin épica</option>
                    {(epicas || []).map((ep) => (
                      <option key={ep.id} value={ep.id}>{ep.codigo} · {ep.titulo}</option>
                    ))}
                  </select>
                ) : item.epica_codigo ? (
                  <span className="epic-tag-badge epic-tag-wrap" title={item.epica_titulo || item.epica_codigo} data-testid={`epic-badge-${item.id}`}>
                    {readOnly ? (
                      <span>{item.epica_codigo}{item.epica_titulo ? ` · ${item.epica_titulo}` : ''}</span>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="epic-tag-btn"
                          title="Clic para reasignar épica"
                          onClick={() => setEditingCell({ id: item.id, field: 'epica' })}
                        >
                          {item.epica_codigo}{item.epica_titulo ? ` · ${item.epica_titulo}` : ''}
                        </button>
                        <button
                          type="button"
                          className="epic-tag-remove"
                          title="Quitar épica de esta tarea"
                          aria-label={`Quitar épica de ${item.codigo}`}
                          data-testid={`unlink-epic-${item.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onInlinePatch(item.id, { epica_id: null });
                          }}
                        >
                          <X size={11} />
                        </button>
                      </>
                    )}
                  </span>
                ) : (!readOnly && (epicas || []).length > 0) ? (
                  <button
                    type="button"
                    className="inline-editable-trigger"
                    style={{ fontSize: '0.7rem', color: 'var(--text-muted)', padding: '1px 6px' }}
                    title="Asignar una épica"
                    onClick={() => setEditingCell({ id: item.id, field: 'epica' })}
                  >
                    + Épica
                  </button>
                ) : null}

                {item.nivel_jerarquia === 'subtarea' && item.padre_codigo && (
                  <span className="kanban-parent-chip" title={item.padre_titulo || item.padre_codigo}>
                    Padre: {item.padre_codigo}
                  </span>
                )}

                {(() => {
                  const totalChk = item.checklist_total !== undefined ? Number(item.checklist_total) : Number(item.subtareas_total || 0);
                  const doneChk = item.checklist_total !== undefined ? Number(item.checklist_completados || 0) : Number(item.subtareas_completadas || 0);
                  if (totalChk <= 0) return null;
                  return (
                    <span className={`subtask-counter-badge ${doneChk === totalChk ? 'done' : ''}`} title="Checklist completado">
                      <CheckSquare size={11} /> {doneChk}/{totalChk}
                    </span>
                  );
                })()}
              </div>
            )}
          </div>
        </div>

        <div className="backlog-item-meta">
          {isEditingEstado ? (
            <select
              className="form-control"
              style={{ minHeight: 28, padding: '2px 8px', fontSize: '0.78rem', maxWidth: 145 }}
              value={item.estado_id}
              autoFocus
              onBlur={() => setEditingCell(null)}
              onChange={(e) => onInlinePatch(item.id, { estado_id: Number(e.target.value) })}
            >
              {(catalogos?.workflow_estados || []).map((est) => (
                <option key={est.id} value={est.id}>{est.nombre}</option>
              ))}
            </select>
          ) : (
            <button
              type="button"
              className="inline-editable-trigger"
              title="Clic para cambiar estado"
              onClick={() => setEditingCell({ id: item.id, field: 'estado' })}
            >
              <EstadoBadge nombre={item.estado_nombre} color={item.estado_color} />
            </button>
          )}

          {isEditingPrio ? (
            <PrioritySelect
              compact
              allowEmpty
              autoFocus
              ariaLabel="Cambiar prioridad"
              value={item.prioridad_sistemas || item.prioridad_usuario || ''}
              onBlur={() => setEditingCell(null)}
              onChange={(val) => onInlinePatch(item.id, { prioridad_sistemas: val || null })}
              style={{ maxWidth: 120 }}
            />
          ) : (
            <button
              type="button"
              className="inline-editable-trigger"
              title="Clic para cambiar prioridad"
              onClick={() => setEditingCell({ id: item.id, field: 'prioridad' })}
            >
              <PriorityBadge value={item.prioridad_sistemas || item.prioridad_usuario} />
            </button>
          )}

          {isEditingAsignado ? (
            <select
              className="form-control"
              style={{ minHeight: 28, padding: '2px 8px', fontSize: '0.78rem', maxWidth: 155 }}
              value={item.asignado_a_id || ''}
              autoFocus
              onBlur={() => setEditingCell(null)}
              onChange={(e) => onInlinePatch(item.id, { asignado_a_id: e.target.value ? Number(e.target.value) : null })}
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
              title="Clic para cambiar asignación"
              onClick={() => setEditingCell({ id: item.id, field: 'asignado' })}
            >
              <UserAvatar name={item.asignado_nombre} size={20} />
            </button>
          )}

          <select
            className="form-control"
            style={{ minHeight: 28, padding: '2px 8px', fontSize: '0.78rem', maxWidth: 165 }}
            value={item.sprint_id || ''}
            aria-label={`Sprint de ${item.codigo}`}
            disabled={readOnly}
            onChange={(e) => onInlinePatch(item.id, { sprint_id: e.target.value ? Number(e.target.value) : null })}
          >
            <option value="">Backlog</option>
            {sprints.map((sp) => (
              <option key={sp.id} value={sp.id}>{sp.nombre}</option>
            ))}
          </select>

          {!readOnly && (
            <button
              type="button"
              className="icon-btn icon-btn-danger"
              style={{ width: 28, height: 28, borderRadius: 7 }}
              title={isEpic ? 'Eliminar épica' : 'Eliminar tarea'}
              aria-label={`Eliminar ${item.codigo}`}
              data-testid={`delete-item-${item.id}`}
              onClick={() => onDeleteItem?.(item)}
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>
    </Fragment>
  );
}

export function BacklogPage() {
  const { user, isSystemsTeam, isGerencia, activeTeam, userTeam } = useAuth();
  const readOnly = isGerencia && !isSystemsTeam;
  const { showAlert, showConfirm } = useDialog();
  const [searchParams, setSearchParams] = useSearchParams();
  const deepLinkHandledRef = useRef('');
  const [sprints, setSprints] = useState([]);
  const [items, setItems] = useState([]);
  const [tareasAbiertas, setTareasAbiertas] = useState([]);
  const [catalogos, setCatalogos] = useState(null);

  const [q, setQ] = useState('');
  const [showEpics, setShowEpics] = useState(false);
  const [filtroAsignado, setFiltroAsignado] = useState('');

  const [expandedSprints, setExpandedSprints] = useState(null);
  const [editingCell, setEditingCell] = useState(null);
  const [editingTitleVal, setEditingTitleVal] = useState('');

  const [draggedItem, setDraggedItem] = useState(null); // { id, sprintId, groupKey, index }
  const [dropTarget, setDropTarget] = useState(null); // { groupKey, index }

  const [sprintModal, setSprintModal] = useState(false);
  const [spNombre, setSpNombre] = useState('');
  const [spObjetivo, setSpObjetivo] = useState('');
  const [spInicio, setSpInicio] = useState('2027-01-01');
  const [spFin, setSpFin] = useState('2027-01-14');

  const [itemModal, setItemModal] = useState(false);
  const [newNivel, setNewNivel] = useState('tarea');
  const [newTitulo, setNewTitulo] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newEpicaId, setNewEpicaId] = useState('');
  const [newPadreId, setNewPadreId] = useState('');
  const [newSprintId, setNewSprintId] = useState('');
  const [newPrioridadSistemas, setNewPrioridadSistemas] = useState('');
  const [newAsignadoId, setNewAsignadoId] = useState('');

  const loadData = useCallback(async () => {
    const teamParam = activeTeam && activeTeam !== 'todos' ? activeTeam : undefined;
    const [spList, solList, cats] = await Promise.all([
      plannerApi.listSprints(teamParam ? { equipo_sistemas: teamParam } : {}),
      plannerApi.listSolicitudes({
        q,
        niveles: 'epica,tarea',
        asignado_a_id: filtroAsignado,
        equipo_sistemas: teamParam,
        solo_mi_equipo: Boolean(teamParam),
        ordenar_por: 'backlog',
        incluir_novedades: '0'
      }),
      catalogos ? Promise.resolve(catalogos) : plannerApi.getCatalogos()
    ]);

    const sortedSprints = [...spList].sort(
      (a, b) => (SPRINT_STATUS_ORDER[a.estado] ?? 9) - (SPRINT_STATUS_ORDER[b.estado] ?? 9) || b.id - a.id
    );
    const planificables = (solList || []).filter((i) => i.nivel_jerarquia === 'epica' || i.nivel_jerarquia === 'tarea');
    setSprints(sortedSprints);
    setItems(planificables);
    setTareasAbiertas(planificables.filter((t) => t.nivel_jerarquia === 'tarea' && !t.estado_es_final));
    if (!catalogos) setCatalogos(cats);

    setExpandedSprints((prev) => {
      if (prev !== null) return prev;
      return new Set(sortedSprints.filter((sp) => sp.estado !== 'cerrado').map((sp) => sp.id));
    });
  }, [q, filtroAsignado, catalogos, activeTeam]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const epicas = useMemo(() => items.filter((i) => i.nivel_jerarquia === 'epica'), [items]);
  const visibleItems = useMemo(
    () => (showEpics ? items : items.filter((i) => i.nivel_jerarquia !== 'epica')),
    [items, showEpics]
  );
  const backlogItems = useMemo(() => visibleItems.filter((i) => !i.sprint_id), [visibleItems]);
  const assignees = catalogos?.tecnicos || catalogos?.usuarios_basicos || [];

  const getGroupItems = (groupKey) => {
    if (groupKey === 'backlog') return backlogItems;
    const spId = Number(groupKey.replace('sprint-', ''));
    return visibleItems.filter((i) => i.sprint_id === spId);
  };

  const toggleSprintExpand = (spId) => {
    setExpandedSprints((prev) => {
      const next = new Set(prev || []);
      if (next.has(spId)) next.delete(spId);
      else next.add(spId);
      return next;
    });
  };

  const handleCreateSprint = async (e) => {
    e.preventDefault();
    try {
      const sp = await plannerApi.createSprint({
        nombre: spNombre,
        equipo_sistemas: activeTeam !== 'todos' ? activeTeam : (userTeam || 'software'),
        objetivo_sprint: spObjetivo,
        fecha_inicio: spInicio,
        fecha_fin: spFin
      });
      setSprintModal(false);
      setSpNombre('');
      setSpObjetivo('');
      setExpandedSprints((prev) => new Set(prev || []).add(sp.id));
      await loadData();
    } catch (err) {
      await showAlert({ title: 'Error', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const clearNewQueryParam = useCallback(() => {
    if (searchParams.has('new')) {
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      setSearchParams(next, { replace: true });
    }
    deepLinkHandledRef.current = '';
  }, [searchParams, setSearchParams]);

  const openCreateItemModal = useCallback((presetSprintId = '') => {
    setNewSprintId(presetSprintId ? String(presetSprintId) : '');
    setNewNivel('tarea');
    setNewTitulo('');
    setNewDesc('');
    setNewEpicaId('');
    setNewPadreId('');
    setNewPrioridadSistemas('');
    let remembered = '';
    try {
      const saved = localStorage.getItem(LAST_ASSIGNEE_KEY);
      remembered = saved !== null ? saved : (user?.id ? String(user.id) : '');
    } catch {
      remembered = user?.id ? String(user.id) : '';
    }
    setNewAsignadoId(remembered);
    setItemModal(true);
  }, [user?.id]);

  const closeCreateItemModal = useCallback(() => {
    setItemModal(false);
    clearNewQueryParam();
  }, [clearNewQueryParam]);

  useEffect(() => {
    const newParam = (searchParams.get('new') || '').trim().toLowerCase();
    if (!newParam || !catalogos) return;
    if (deepLinkHandledRef.current === newParam) return;
    deepLinkHandledRef.current = newParam;

    if (newParam === 'backlog' || newParam === 'true') {
      openCreateItemModal('');
      return;
    }

    const sprintMatch = newParam.match(/^(?:sprint-)?(\d+)$/);
    if (sprintMatch) {
      const targetId = Number(sprintMatch[1]);
      const exists = sprints.some((sp) => sp.id === targetId);
      openCreateItemModal(exists ? targetId : '');
    }
  }, [searchParams, catalogos, sprints, openCreateItemModal]);

  const handleCreateItem = async (e) => {
    e.preventDefault();
    if (newNivel === 'subtarea' && !newPadreId) {
      await showAlert({
        title: 'Tarea padre requerida',
        message: 'Debés asociar la subtarea a una tarea existente.',
        variant: 'warning'
      });
      return;
    }
    const objetivoParam = searchParams.get('objetivo_id');
    try {
      const tipoCode = newNivel === 'epica' ? 'EPICA' : 'TAREA';
      const tipoObj = catalogos.tipos_solicitud.find((t) => t.codigo === tipoCode) || catalogos.tipos_solicitud[0];
      const padreObj = newNivel === 'subtarea' ? tareasAbiertas.find((t) => String(t.id) === String(newPadreId)) : null;
      await plannerApi.createSolicitud({
        titulo: newTitulo,
        descripcion: newDesc,
        equipo_sistemas: activeTeam !== 'todos' ? activeTeam : (userTeam || 'software'),
        nivel_jerarquia: newNivel,
        tipo_solicitud_id: padreObj?.tipo_solicitud_id || tipoObj.id,
        padre_id: newNivel === 'subtarea' && newPadreId ? Number(newPadreId) : null,
        epica_id: newEpicaId ? Number(newEpicaId) : null,
        sprint_id: newSprintId ? Number(newSprintId) : null,
        prioridad_sistemas: newPrioridadSistemas || null,
        asignado_a_id: newAsignadoId ? Number(newAsignadoId) : null,
        objetivo_id: objetivoParam ? Number(objetivoParam) : null
      });
      try {
        localStorage.setItem(LAST_ASSIGNEE_KEY, newAsignadoId);
      } catch {
        // Ignorar si storage está bloqueado
      }
      setItemModal(false);
      clearNewQueryParam();
      await loadData();
    } catch (err) {
      await showAlert({ title: 'Error', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const handleDeleteItem = async (item) => {
    const deleted = await confirmAndDeleteSolicitud({ id: item.id, showAlert, showConfirm });
    if (deleted) await loadData();
  };

  const handleInlinePatch = async (rowId, patch) => {
    setEditingCell(null);
    const prevItems = items;
    setItems((curr) =>
      curr.map((it) => {
        if (it.id !== rowId) return it;
        const next = { ...it, ...patch };
        if (patch.epica_id !== undefined) {
          if (patch.epica_id === null) {
            next.epica_codigo = null;
            next.epica_titulo = null;
          } else {
            const ep = epicas.find((e) => e.id === Number(patch.epica_id));
            next.epica_codigo = ep?.codigo || it.epica_codigo;
            next.epica_titulo = ep?.titulo || it.epica_titulo;
          }
        }
        if (patch.asignado_a_id !== undefined) {
          const usr = assignees.find((a) => a.id === Number(patch.asignado_a_id));
          next.asignado_nombre = usr?.nombre || null;
        }
        if (patch.estado_id !== undefined) {
          const est = (catalogos?.workflow_estados || []).find((e) => e.id === Number(patch.estado_id));
          if (est) {
            next.estado_nombre = est.nombre;
            next.estado_color = est.color_hex;
          }
        }
        return next;
      })
    );
    try {
      await plannerApi.updateSolicitud(rowId, patch);
      loadData();
    } catch (err) {
      setItems(prevItems);
      await showAlert({
        title: 'No se pudo actualizar',
        message: err?.response?.data?.error || err.message,
        variant: 'warning'
      });
    }
  };

  const handleMoveStep = async (groupKey, index, delta) => {
    const groupItems = getGroupItems(groupKey);
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= groupItems.length) return;

    const orderedIds = groupItems.map((it) => it.id);
    const [moved] = orderedIds.splice(index, 1);
    orderedIds.splice(nextIdx, 0, moved);
    const targetSprintId = groupKey === 'backlog' ? null : Number(groupKey.replace('sprint-', ''));

    try {
      await plannerApi.reordenarBacklog({
        sprint_id: targetSprintId,
        ordered_ids: orderedIds
      });
      await loadData();
    } catch (err) {
      await showAlert({ title: 'Error al reordenar', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const handleDropItem = async (groupKey, targetSprintId) => {
    if (!draggedItem) return;
    const groupItems = getGroupItems(groupKey);
    const rawTargetIdx = dropTarget?.groupKey === groupKey ? dropTarget.index : groupItems.length;
    const baseIds = groupItems.map((it) => it.id);
    const sameGroup = draggedItem.groupKey === groupKey;

    let finalIdx = rawTargetIdx;
    const filteredIds = baseIds.filter((id) => id !== draggedItem.id);
    if (sameGroup) {
      const sourceIdx = baseIds.indexOf(draggedItem.id);
      if (sourceIdx !== -1 && sourceIdx < rawTargetIdx) {
        finalIdx = Math.max(0, rawTargetIdx - 1);
      }
      if (sourceIdx === finalIdx) {
        setDraggedItem(null);
        setDropTarget(null);
        return;
      }
    }

    const clampedIdx = Math.max(0, Math.min(filteredIds.length, finalIdx));
    const orderedIds = [...filteredIds];
    orderedIds.splice(clampedIdx, 0, draggedItem.id);

    const movedId = draggedItem.id;
    setDraggedItem(null);
    setDropTarget(null);

    try {
      await plannerApi.reordenarBacklog({
        sprint_id: targetSprintId,
        ordered_ids: orderedIds,
        moved_solicitud_id: movedId
      });
      await loadData();
    } catch (err) {
      await showAlert({ title: 'Error al mover o reordenar', message: err?.response?.data?.error || err.message, variant: 'error' });
      await loadData();
    }
  };

  const clearDrag = () => {
    setDraggedItem(null);
    setDropTarget(null);
  };

  return (
    <div>
      {/* Filtros globales de la vista */}
      <div className="card" style={{ marginBottom: 18 }}>
        <div className="filter-bar" style={{ marginBottom: 0 }}>
          <input
            type="search"
            className="form-control"
            style={{ maxWidth: 240 }}
            placeholder="Buscar tarea, épica o código..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <select
            className="form-control"
            style={{ maxWidth: 230 }}
            value={filtroAsignado}
            onChange={(e) => setFiltroAsignado(e.target.value)}
            aria-label="Filtrar por asignado"
          >
            <option value="">Todos los asignados</option>
            <option value="none">Sin asignar</option>
            {assignees.map((t) => (
              <option key={t.id} value={t.id}>{t.nombre}</option>
            ))}
          </select>
          <label className="switch-toggle" data-testid="toggle-show-epics">
            <input
              type="checkbox"
              checked={showEpics}
              onChange={(e) => setShowEpics(e.target.checked)}
            />
            <span>Mostrar épicas ({epicas.length})</span>
          </label>
        </div>
      </div>

      {/* Sección Sprints (uno debajo del otro a ancho completo) */}
      <div className="section-header-bar">
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            Sprints
            {readOnly && <span className="badge badge-muted">Solo lectura · Gerencia</span>}
          </h1>
          <p className="page-subtitle">Iteraciones apiladas con sus épicas y tareas</p>
        </div>
        {!readOnly && (
          <button type="button" className="btn btn-secondary" onClick={() => setSprintModal(true)}>
            <Plus size={16} /> Nuevo Sprint
          </button>
        )}
      </div>

      <div className="sprints-stack" data-testid="sprints-stack">
        {sprints.map((sp) => {
          const groupKey = `sprint-${sp.id}`;
          const sprintItems = getGroupItems(groupKey);
          const isOpen = expandedSprints ? expandedSprints.has(sp.id) : sp.estado !== 'cerrado';
          const isDragOver = draggedItem && dropTarget?.groupKey === groupKey;
          const showTrailingDrop =
            isDragOver &&
            dropTarget.index >= sprintItems.length &&
            !(draggedItem.groupKey === groupKey && draggedItem.index === sprintItems.length - 1);

          return (
            <div
              key={sp.id}
              data-testid={`sprint-panel-${sp.id}`}
              className={`card sprint-panel ${isDragOver ? 'drag-over' : ''}`}
              onDragOver={(e) => {
                if (!draggedItem) return;
                e.preventDefault();
                if (dropTarget?.groupKey !== groupKey || e.target === e.currentTarget) {
                  setDropTarget({ groupKey, index: sprintItems.length });
                }
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) {
                  setDropTarget((curr) => (curr?.groupKey === groupKey ? null : curr));
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                handleDropItem(groupKey, sp.id);
              }}
            >
              <div className="sprint-panel-header">
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, minWidth: 0, flex: 1 }}>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 28, height: 28, borderRadius: 8, marginTop: 2 }}
                    onClick={() => toggleSprintExpand(sp.id)}
                    aria-label={isOpen ? `Contraer ${sp.nombre}` : `Expandir ${sp.nombre}`}
                  >
                    {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                  </button>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '1rem' }}>{sp.nombre}</strong>
                      <span className={`badge ${sp.estado === 'activo' ? 'badge-media' : 'badge-muted'}`}>
                        {sp.estado.toUpperCase()}
                      </span>
                      <span className="badge badge-muted">
                        <Calendar size={11} /> {formatHumanDate(sp.fecha_inicio)} al {formatHumanDate(sp.fecha_fin)}
                      </span>
                      <span className="badge badge-muted">
                        {sprintItems.length} ítem(s) · {sp.completadas}/{sp.total_items} cerrados
                      </span>
                    </div>
                    {sp.objetivo_sprint && (
                      <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: 4 }}>
                        {sp.objetivo_sprint}
                      </div>
                    )}
                  </div>
                </div>

                {!readOnly && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => openCreateItemModal(sp.id)}>
                      <Plus size={14} /> Agregar ítem
                    </button>
                    {sp.estado === 'planificado' && (
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => plannerApi.iniciarSprint(sp.id).then(loadData)}>
                        <Play size={13} /> Iniciar Sprint
                      </button>
                    )}
                    {sp.estado === 'activo' && (
                      <button type="button" className="btn btn-success btn-sm" onClick={() => plannerApi.cerrarSprint(sp.id).then(loadData)}>
                        <CheckCircle2 size={13} /> Cerrar Sprint
                      </button>
                    )}
                  </div>
                )}
              </div>

              {isOpen && (
                <div className="sprint-items-list" data-testid={`sprint-items-${sp.id}`}>
                  {sprintItems.length === 0 ? (
                    <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', padding: '8px 4px' }}>
                      Sin ítems en este sprint. Podés arrastrar tareas desde el Backlog o usar &ldquo;+ Agregar ítem&rdquo;.
                    </div>
                  ) : (
                    sprintItems.map((it, idx) => (
                      <PlanItemRow
                        key={it.id}
                        item={it}
                        index={idx}
                        totalCount={sprintItems.length}
                        groupKey={groupKey}
                        sprints={sprints}
                        epicas={epicas}
                        catalogos={catalogos}
                        assignees={assignees}
                        readOnly={readOnly}
                        editingCell={editingCell}
                        setEditingCell={setEditingCell}
                        editingTitleVal={editingTitleVal}
                        setEditingTitleVal={setEditingTitleVal}
                        onInlinePatch={handleInlinePatch}
                        onDeleteItem={handleDeleteItem}
                        onMoveStep={handleMoveStep}
                        draggedItem={draggedItem}
                        onDragStartItem={setDraggedItem}
                        onDragEndItem={clearDrag}
                        dropTarget={dropTarget}
                        onSetDropTarget={(gk, i) => setDropTarget({ groupKey: gk, index: i })}
                        onDropItem={() => handleDropItem(groupKey, sp.id)}
                      />
                    ))
                  )}
                  {showTrailingDrop && (
                    <div
                      className="item-drop-line"
                      data-testid={`backlog-drop-line-${groupKey}`}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        handleDropItem(groupKey, sp.id);
                      }}
                    >
                      Soltar en {sp.nombre}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Sección Backlog */}
      <div className="section-header-bar">
        <div>
          <h2 className="section-title">
            <Layers size={20} /> Backlog
            <span className="badge badge-muted">{backlogItems.length}</span>
          </h2>
          <p className="page-subtitle">Épicas, tareas y solicitudes priorizadas pendientes de asignación a un Sprint</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            title="Copiar enlace directo al formulario de nueva tarea en Backlog"
            onClick={async () => {
              const url = `${window.location.origin}/backlog?new=backlog`;
              try {
                await navigator.clipboard.writeText(url);
                await showAlert({
                  title: 'Enlace copiado',
                  message: `Se copió el acceso directo:\n${url}`,
                  variant: 'success'
                });
              } catch {
                await showAlert({
                  title: 'Enlace directo',
                  message: url,
                  variant: 'info'
                });
              }
            }}
          >
            <Link2 size={15} /> Enlace directo
          </button>
          {!readOnly && (
            <button type="button" className="btn btn-primary" onClick={() => openCreateItemModal('')}>
              <Plus size={16} /> Nueva Épica / Tarea
            </button>
          )}
        </div>
      </div>

      <div
        data-testid="backlog-panel"
        className={`card backlog-panel ${draggedItem && dropTarget?.groupKey === 'backlog' ? 'drag-over' : ''}`}
        onDragOver={(e) => {
          if (!draggedItem) return;
          e.preventDefault();
          if (dropTarget?.groupKey !== 'backlog' || e.target === e.currentTarget) {
            setDropTarget({ groupKey: 'backlog', index: backlogItems.length });
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) {
            setDropTarget((curr) => (curr?.groupKey === 'backlog' ? null : curr));
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          handleDropItem('backlog', null);
        }}
      >
        <div className="sprint-items-list" style={{ marginTop: 0, paddingTop: 0, borderTop: 'none' }} data-testid="backlog-items-list">
          {backlogItems.length === 0 ? (
            <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)', textAlign: 'center', padding: '14px 8px' }}>
              No hay ítems en el Backlog con los filtros aplicados.
            </div>
          ) : (
            backlogItems.map((it, idx) => (
              <PlanItemRow
                key={it.id}
                item={it}
                index={idx}
                totalCount={backlogItems.length}
                groupKey="backlog"
                sprints={sprints}
                epicas={epicas}
                catalogos={catalogos}
                assignees={assignees}
                readOnly={readOnly}
                editingCell={editingCell}
                setEditingCell={setEditingCell}
                editingTitleVal={editingTitleVal}
                setEditingTitleVal={setEditingTitleVal}
                onInlinePatch={handleInlinePatch}
                onDeleteItem={handleDeleteItem}
                onMoveStep={handleMoveStep}
                draggedItem={draggedItem}
                onDragStartItem={setDraggedItem}
                onDragEndItem={clearDrag}
                dropTarget={dropTarget}
                onSetDropTarget={(gk, i) => setDropTarget({ groupKey: gk, index: i })}
                onDropItem={() => handleDropItem('backlog', null)}
              />
            ))
          )}
          {draggedItem &&
            dropTarget?.groupKey === 'backlog' &&
            dropTarget.index >= backlogItems.length &&
            !(draggedItem.groupKey === 'backlog' && draggedItem.index === backlogItems.length - 1) && (
              <div
                className="item-drop-line"
                data-testid="backlog-drop-line-backlog"
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleDropItem('backlog', null);
                }}
              >
                Soltar en Backlog
              </div>
            )}
        </div>
      </div>

      {/* Modal Nuevo Sprint */}
      <Modal isOpen={sprintModal} onClose={() => setSprintModal(false)} title="Crear nuevo Sprint">
        <form onSubmit={handleCreateSprint}>
          <div className="form-field" style={{ marginBottom: 10 }}>
            <label className="form-label">Nombre del Sprint *</label>
            <input type="text" className="form-control" value={spNombre} onChange={(e) => setSpNombre(e.target.value)} required placeholder="Ej: Sprint 14 · Febrero" />
          </div>
          <div className="form-grid" style={{ marginBottom: 10 }}>
            <div className="form-field">
              <label className="form-label">Fecha inicio</label>
              <input type="date" className="form-control" value={spInicio} onChange={(e) => setSpInicio(e.target.value)} required />
            </div>
            <div className="form-field">
              <label className="form-label">Fecha fin</label>
              <input type="date" className="form-control" value={spFin} onChange={(e) => setSpFin(e.target.value)} required />
            </div>
          </div>
          <div className="form-field">
            <label className="form-label">Objetivo del Sprint</label>
            <textarea className="form-control" value={spObjetivo} onChange={(e) => setSpObjetivo(e.target.value)} />
          </div>
          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setSprintModal(false)}>Cancelar</button>
            <button type="submit" className="btn btn-primary">Crear Sprint</button>
          </div>
        </form>
      </Modal>

      {/* Modal Nueva Épica, Tarea o Subtarea */}
      <Modal isOpen={itemModal} onClose={closeCreateItemModal} title="Crear Épica, Tarea o Subtarea">
        <form onSubmit={handleCreateItem}>
          <div className="form-grid" style={{ marginBottom: 10 }}>
            <div className="form-field">
              <label className="form-label">Nivel</label>
              <select
                className="form-control"
                value={newNivel}
                onChange={(e) => {
                  const val = e.target.value;
                  setNewNivel(val);
                  if (val === 'subtarea' && !newPadreId && tareasAbiertas[0]) {
                    setNewPadreId(String(tareasAbiertas[0].id));
                  } else if (val !== 'subtarea') {
                    setNewPadreId('');
                  }
                }}
              >
                <option value="epica">Épica</option>
                <option value="tarea">Tarea</option>
                {tareasAbiertas.length > 0 && <option value="subtarea">Subtarea</option>}
              </select>
            </div>
            <div className="form-field">
              <label className="form-label">Sprint</label>
              <select className="form-control" value={newSprintId} onChange={(e) => setNewSprintId(e.target.value)}>
                <option value="">Backlog</option>
                {sprints.map((sp) => <option key={sp.id} value={sp.id}>{sp.nombre}</option>)}
              </select>
            </div>
          </div>

          {newNivel === 'subtarea' && tareasAbiertas.length > 0 && (
            <div className="form-field" style={{ marginBottom: 10 }}>
              <label className="form-label">Tarea padre abierta *</label>
              <select className="form-control" value={newPadreId} onChange={(e) => setNewPadreId(e.target.value)} required>
                <option value="">Seleccionar tarea...</option>
                {tareasAbiertas.map((tar) => (
                  <option key={tar.id} value={tar.id}>{tar.codigo} · {tar.titulo}</option>
                ))}
              </select>
            </div>
          )}

          {newNivel !== 'epica' && (
            <div className="form-field" style={{ marginBottom: 10 }}>
              <label className="form-label">Épica asociada</label>
              <select className="form-control" value={newEpicaId} onChange={(e) => setNewEpicaId(e.target.value)}>
                <option value="">Sin épica</option>
                {epicas.map((ep) => <option key={ep.id} value={ep.id}>{ep.codigo} · {ep.titulo}</option>)}
              </select>
            </div>
          )}

          <div className="form-grid" style={{ marginBottom: 10 }}>
            <div className="form-field">
              <label className="form-label" htmlFor="new-item-prioridad">Prioridad Sistemas (opcional)</label>
              <PrioritySelect
                id="new-item-prioridad"
                ariaLabel="Prioridad Sistemas"
                allowEmpty
                value={newPrioridadSistemas}
                onChange={setNewPrioridadSistemas}
              />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="new-item-asignado">Asignado a</label>
              <select
                id="new-item-asignado"
                className="form-control"
                value={newAsignadoId}
                onChange={(e) => setNewAsignadoId(e.target.value)}
              >
                <option value="">Sin asignar</option>
                {assignees.map((t) => (
                  <option key={t.id} value={t.id}>{t.nombre}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-field" style={{ marginBottom: 10 }}>
            <label className="form-label">Título *</label>
            <input type="text" className="form-control" value={newTitulo} onChange={(e) => setNewTitulo(e.target.value)} required />
          </div>
          <div className="form-field">
            <label className="form-label">Descripción *</label>
            <RichTextEditor
              id="new-item-desc"
              compact
              minHeight={130}
              ariaLabel="Descripción"
              value={newDesc}
              onChange={setNewDesc}
              placeholder="Describí el alcance o detalle del ítem..."
              required
            />
          </div>
          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={closeCreateItemModal}>Cancelar</button>
            <button type="submit" className="btn btn-primary">Guardar</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
