import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Play, CheckCircle2 } from 'lucide-react';
import { plannerApi } from '../services/api';
import { useDialog } from '../config/DialogContext';
import { ResponsiveTable } from '../components/ResponsiveTable';
import { EstadoBadge, PriorityBadge, NivelBadge } from '../components/Badges';
import { Modal } from '../components/Modal';
import { UserAvatar } from '../components/UserAvatar';

export function BacklogPage() {
  const navigate = useNavigate();
  const { showAlert } = useDialog();
  const [sprints, setSprints] = useState([]);
  const [items, setItems] = useState([]);
  const [tareasAccesibles, setTareasAccesibles] = useState([]);
  const [catalogos, setCatalogos] = useState(null);
  const [filtroNivel, setFiltroNivel] = useState('');
  const [filtroSprint, setFiltroSprint] = useState('');
  const [filtroAsignado, setFiltroAsignado] = useState('');

  // Edición inline en tabla: { id, field: 'estado' | 'prioridad' | 'asignado' }
  const [editingCell, setEditingCell] = useState(null);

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

  const loadData = useCallback(async () => {
    const [spList, solList, tareaList, cats] = await Promise.all([
      plannerApi.listSprints(),
      plannerApi.listSolicitudes({
        nivel_jerarquia: filtroNivel,
        sprint_id: filtroSprint,
        asignado_a_id: filtroAsignado
      }),
      plannerApi.listSolicitudes({ nivel_jerarquia: 'tarea' }),
      catalogos ? Promise.resolve(catalogos) : plannerApi.getCatalogos()
    ]);
    setSprints(spList);
    setItems(solList);
    setTareasAccesibles(tareaList || []);
    if (!catalogos) setCatalogos(cats);
  }, [filtroNivel, filtroSprint, filtroAsignado, catalogos]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const epicas = items.filter((i) => i.nivel_jerarquia === 'epica');
  const assignees = catalogos?.tecnicos || catalogos?.usuarios_basicos || [];

  const handleCreateSprint = async (e) => {
    e.preventDefault();
    try {
      await plannerApi.createSprint({
        nombre: spNombre,
        objetivo_sprint: spObjetivo,
        fecha_inicio: spInicio,
        fecha_fin: spFin
      });
      setSprintModal(false);
      setSpNombre('');
      setSpObjetivo('');
      await loadData();
    } catch (err) {
      await showAlert({ title: 'Error', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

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
    try {
      const tipoCode = newNivel === 'epica' ? 'EPICA' : newNivel === 'subtarea' ? 'SUBTAREA' : 'TAREA';
      const tipoObj = catalogos.tipos_solicitud.find((t) => t.codigo === tipoCode) || catalogos.tipos_solicitud[0];
      await plannerApi.createSolicitud({
        titulo: newTitulo,
        descripcion: newDesc,
        nivel_jerarquia: newNivel,
        tipo_solicitud_id: tipoObj.id,
        padre_id: newNivel === 'subtarea' && newPadreId ? Number(newPadreId) : null,
        epica_id: newEpicaId ? Number(newEpicaId) : null,
        sprint_id: newSprintId ? Number(newSprintId) : null
      });
      setItemModal(false);
      setNewTitulo('');
      setNewDesc('');
      setNewPadreId('');
      await loadData();
    } catch (err) {
      await showAlert({ title: 'Error', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const handleInlinePatch = async (rowId, patch) => {
    setEditingCell(null);
    try {
      await plannerApi.updateSolicitud(rowId, patch);
      await loadData();
    } catch (err) {
      await showAlert({
        title: 'No se pudo actualizar',
        message: err?.response?.data?.error || err.message,
        variant: 'warning'
      });
    }
  };

  const columns = [
    { key: 'codigo', label: 'Código', sortable: true, render: (r) => <strong>{r.codigo}</strong> },
    {
      key: 'titulo',
      label: 'Ítem / Épica',
      sortable: true,
      render: (r) => (
        <div>
          <div style={{ fontWeight: 600 }}>{r.titulo}</div>
          {r.epica_codigo && <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Épica: {r.epica_codigo}</div>}
          {r.padre_codigo && r.nivel_jerarquia === 'subtarea' && (
            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Tarea padre: {r.padre_codigo}</div>
          )}
        </div>
      )
    },
    { key: 'nivel_jerarquia', label: 'Nivel', render: (r) => <NivelBadge nivel={r.nivel_jerarquia} /> },
    {
      key: 'estado_nombre',
      label: 'Estado',
      render: (r) => {
        const isEditing = editingCell?.id === r.id && editingCell?.field === 'estado';
        if (isEditing) {
          return (
            <select
              className="form-control"
              style={{ minHeight: 30, padding: '2px 8px', fontSize: '0.8rem', minWidth: 140 }}
              value={r.estado_id}
              autoFocus
              onClick={(e) => e.stopPropagation()}
              onBlur={() => setEditingCell(null)}
              onChange={(e) => handleInlinePatch(r.id, { estado_id: Number(e.target.value) })}
            >
              {(catalogos?.workflow_estados || []).map((est) => (
                <option key={est.id} value={est.id}>{est.nombre}</option>
              ))}
            </select>
          );
        }
        return (
          <button
            type="button"
            className="inline-editable-trigger"
            title="Clic para cambiar estado"
            onClick={(e) => {
              e.stopPropagation();
              setEditingCell({ id: r.id, field: 'estado' });
            }}
          >
            <EstadoBadge nombre={r.estado_nombre} color={r.estado_color} />
          </button>
        );
      }
    },
    {
      key: 'prioridad',
      label: 'Prioridad',
      render: (r) => {
        const isEditing = editingCell?.id === r.id && editingCell?.field === 'prioridad';
        if (isEditing) {
          return (
            <select
              className="form-control"
              style={{ minHeight: 30, padding: '2px 8px', fontSize: '0.8rem', minWidth: 115 }}
              value={r.prioridad_sistemas || r.prioridad_usuario || ''}
              autoFocus
              onClick={(e) => e.stopPropagation()}
              onBlur={() => setEditingCell(null)}
              onChange={(e) => handleInlinePatch(r.id, { prioridad_sistemas: e.target.value || null })}
            >
              <option value="baja">Baja</option>
              <option value="media">Media</option>
              <option value="alta">Alta</option>
              <option value="critica">Crítica</option>
            </select>
          );
        }
        return (
          <button
            type="button"
            className="inline-editable-trigger"
            title="Clic para cambiar prioridad"
            onClick={(e) => {
              e.stopPropagation();
              setEditingCell({ id: r.id, field: 'prioridad' });
            }}
          >
            <PriorityBadge value={r.prioridad_sistemas || r.prioridad_usuario} />
          </button>
        );
      }
    },
    {
      key: 'asignado_nombre',
      label: 'Asignado',
      sortable: true,
      render: (r) => {
        const isEditing = editingCell?.id === r.id && editingCell?.field === 'asignado';
        if (isEditing) {
          return (
            <select
              className="form-control"
              style={{ minHeight: 30, padding: '2px 8px', fontSize: '0.8rem', minWidth: 150 }}
              value={r.asignado_a_id || ''}
              autoFocus
              onClick={(e) => e.stopPropagation()}
              onBlur={() => setEditingCell(null)}
              onChange={(e) => handleInlinePatch(r.id, { asignado_a_id: e.target.value ? Number(e.target.value) : null })}
            >
              <option value="">Sin asignar</option>
              {assignees.map((t) => (
                <option key={t.id} value={t.id}>{t.nombre}</option>
              ))}
            </select>
          );
        }
        return (
          <button
            type="button"
            className="inline-editable-trigger"
            title="Clic para cambiar asignación"
            onClick={(e) => {
              e.stopPropagation();
              setEditingCell({ id: r.id, field: 'asignado' });
            }}
          >
            <UserAvatar name={r.asignado_nombre} size={22} />
          </button>
        );
      }
    },
    {
      key: 'sprint_id',
      label: 'Sprint asignado',
      render: (r) => (
        <select
          className="form-control"
          style={{ minHeight: 34, padding: '4px 8px', fontSize: '0.82rem' }}
          value={r.sprint_id || ''}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => handleInlinePatch(r.id, { sprint_id: e.target.value ? Number(e.target.value) : null })}
        >
          <option value="">Backlog</option>
          {sprints.map((sp) => (
            <option key={sp.id} value={sp.id}>{sp.nombre}</option>
          ))}
        </select>
      )
    }
  ];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Backlog, Épicas y Sprints</h1>
          <p className="page-subtitle">Planificación de iteraciones y organización jerárquica de tareas</p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary" onClick={() => setSprintModal(true)}>
            <Plus size={16} /> Nuevo Sprint
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setItemModal(true)}>
            <Plus size={16} /> Nueva Épica / Tarea
          </button>
        </div>
      </div>

      <div className="grid-3" style={{ marginBottom: 18 }}>
        {sprints.map((sp) => (
          <div key={sp.id} className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <strong>{sp.nombre}</strong>
              <span className="badge badge-muted">{sp.estado.toUpperCase()}</span>
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 8 }}>
              {sp.fecha_inicio} al {sp.fecha_fin} · {sp.completadas}/{sp.total_items} cerrados
            </div>
            <div style={{ fontSize: '0.84rem', marginBottom: 10 }}>{sp.objetivo_sprint}</div>
            <div style={{ display: 'flex', gap: 8 }}>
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
          </div>
        ))}
      </div>

      <div className="card">
        <ResponsiveTable
          data={items}
          columns={columns}
          onRowClick={(row) => navigate(`/solicitudes/${row.id}`)}
          filters={
            <>
              <select className="form-control" style={{ maxWidth: 190 }} value={filtroNivel} onChange={(e) => setFiltroNivel(e.target.value)}>
                <option value="">Todos los niveles</option>
                <option value="epica">Épicas</option>
                <option value="tarea">Tareas</option>
                <option value="subtarea">Subtareas</option>
                <option value="solicitud">Solicitudes</option>
              </select>
              <select className="form-control" style={{ maxWidth: 230 }} value={filtroSprint} onChange={(e) => setFiltroSprint(e.target.value)}>
                <option value="">Todos (Backlog + Sprints)</option>
                <option value="none">Solo Backlog (sin Sprint)</option>
                {sprints.map((sp) => (
                  <option key={sp.id} value={sp.id}>{sp.nombre}</option>
                ))}
              </select>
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
            </>
          }
        />
      </div>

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

      <Modal isOpen={itemModal} onClose={() => setItemModal(false)} title="Crear Épica, Tarea o Subtarea">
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
                  if (val === 'subtarea' && !newPadreId && tareasAccesibles[0]) {
                    setNewPadreId(String(tareasAccesibles[0].id));
                  } else if (val !== 'subtarea') {
                    setNewPadreId('');
                  }
                }}
              >
                <option value="epica">Épica</option>
                <option value="tarea">Tarea</option>
                {tareasAccesibles.length > 0 && <option value="subtarea">Subtarea</option>}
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

          {newNivel === 'subtarea' && tareasAccesibles.length > 0 && (
            <div className="form-field" style={{ marginBottom: 10 }}>
              <label className="form-label">Tarea padre asociada *</label>
              <select className="form-control" value={newPadreId} onChange={(e) => setNewPadreId(e.target.value)} required>
                <option value="">Seleccionar tarea...</option>
                {tareasAccesibles.map((tar) => (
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

          <div className="form-field" style={{ marginBottom: 10 }}>
            <label className="form-label">Título *</label>
            <input type="text" className="form-control" value={newTitulo} onChange={(e) => setNewTitulo(e.target.value)} required />
          </div>
          <div className="form-field">
            <label className="form-label">Descripción *</label>
            <textarea className="form-control" value={newDesc} onChange={(e) => setNewDesc(e.target.value)} required />
          </div>
          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setItemModal(false)}>Cancelar</button>
            <button type="submit" className="btn btn-primary">Guardar</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
