import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Play, CheckCircle2 } from 'lucide-react';
import { plannerApi } from '../services/api';
import { useDialog } from '../config/DialogContext';
import { ResponsiveTable } from '../components/ResponsiveTable';
import { EstadoBadge, PriorityBadge, NivelBadge } from '../components/Badges';
import { Modal } from '../components/Modal';

export function BacklogPage() {
  const navigate = useNavigate();
  const { showAlert } = useDialog();
  const [sprints, setSprints] = useState([]);
  const [items, setItems] = useState([]);
  const [catalogos, setCatalogos] = useState(null);
  const [filtroNivel, setFiltroNivel] = useState('');
  const [filtroSprint, setFiltroSprint] = useState('');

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
  const [newSprintId, setNewSprintId] = useState('');

  const loadData = useCallback(async () => {
    const [spList, solList, cats] = await Promise.all([
      plannerApi.listSprints(),
      plannerApi.listSolicitudes({ nivel_jerarquia: filtroNivel, sprint_id: filtroSprint }),
      catalogos ? Promise.resolve(catalogos) : plannerApi.getCatalogos()
    ]);
    setSprints(spList);
    setItems(solList);
    if (!catalogos) setCatalogos(cats);
  }, [filtroNivel, filtroSprint, catalogos]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const epicas = items.filter((i) => i.nivel_jerarquia === 'epica');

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
    try {
      const tipoCode = newNivel === 'epica' ? 'EPICA' : newNivel === 'subtarea' ? 'SUBTAREA' : 'TAREA';
      const tipoObj = catalogos.tipos_solicitud.find((t) => t.codigo === tipoCode) || catalogos.tipos_solicitud[0];
      await plannerApi.createSolicitud({
        titulo: newTitulo,
        descripcion: newDesc,
        nivel_jerarquia: newNivel,
        tipo_solicitud_id: tipoObj.id,
        epica_id: newEpicaId ? Number(newEpicaId) : null,
        sprint_id: newSprintId ? Number(newSprintId) : null
      });
      setItemModal(false);
      setNewTitulo('');
      setNewDesc('');
      await loadData();
    } catch (err) {
      await showAlert({ title: 'Error', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const handleAssignSprint = async (e, row, sprintVal) => {
    e.stopPropagation();
    await plannerApi.updateSolicitud(row.id, { sprint_id: sprintVal ? Number(sprintVal) : null });
    await loadData();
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
        </div>
      )
    },
    { key: 'nivel_jerarquia', label: 'Nivel', render: (r) => <NivelBadge nivel={r.nivel_jerarquia} /> },
    { key: 'estado_nombre', label: 'Estado', render: (r) => <EstadoBadge nombre={r.estado_nombre} color={r.estado_color} /> },
    { key: 'prioridad', label: 'Prioridad IT', render: (r) => <PriorityBadge value={r.prioridad_sistemas || r.prioridad_usuario} /> },
    {
      key: 'sprint_id',
      label: 'Sprint asignado',
      render: (r) => (
        <select
          className="form-control"
          style={{ minHeight: 34, padding: '4px 8px', fontSize: '0.82rem' }}
          value={r.sprint_id || ''}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => handleAssignSprint(e, r, e.target.value)}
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
              <select className="form-control" value={newNivel} onChange={(e) => setNewNivel(e.target.value)}>
                <option value="epica">Épica</option>
                <option value="tarea">Tarea</option>
                <option value="subtarea">Subtarea</option>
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
