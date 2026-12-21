import { useEffect, useState, useCallback } from 'react';
import { Eye } from 'lucide-react';
import { plannerApi } from '../services/api';
import { useAuth } from '../config/AuthContext';
import { ResponsiveTable } from '../components/ResponsiveTable';
import { Modal } from '../components/Modal';

export function AuditoriaPage() {
  const { isSysadmin, activeTeam } = useAuth();
  const [items, setItems] = useState([]);
  const [tabla, setTabla] = useState('');
  const [operacion, setOperacion] = useState('');
  const [actor, setActor] = useState('');
  const [selected, setSelected] = useState(null);

  const loadAuditoria = useCallback(async () => {
    const teamParam = activeTeam && activeTeam !== 'todos' ? activeTeam : undefined;
    const data = await plannerApi.listAuditoria({
      tabla_nombre: tabla,
      operacion,
      usuario_actor: actor,
      equipo_sistemas: teamParam
    });
    setItems(data);
  }, [tabla, operacion, actor, activeTeam]);

  useEffect(() => {
    loadAuditoria();
  }, [loadAuditoria]);

  const columns = [
    { key: 'creado_en', label: 'Fecha y Hora', sortable: true },
    { key: 'tabla_nombre', label: 'Tabla', sortable: true, render: (r) => <strong>{r.tabla_nombre}</strong> },
    { key: 'registro_id', label: 'Registro ID' },
    { key: 'operacion', label: 'Operación', render: (r) => <span className="badge badge-muted">{r.operacion}</span> },
    { key: 'usuario_actor', label: 'Actor' },
    {
      key: 'acciones',
      label: 'Detalle',
      render: (r) => (
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelected(r)}>
          <Eye size={14} /> Ver JSON
        </button>
      )
    }
  ];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Auditoría del Sistema</h1>
          <p className="page-subtitle">Trazabilidad completa generada por triggers sobre solicitudes, novedades, objetivos, roles y configuraciones</p>
        </div>
      </div>

      <div className="card">
        <ResponsiveTable
          data={items}
          columns={columns}
          filters={
            <>
              <select className="form-control" style={{ maxWidth: 200 }} value={tabla} onChange={(e) => setTabla(e.target.value)}>
                <option value="">Todas las tablas</option>
                <option value="solicitudes">solicitudes</option>
                <option value="novedades">novedades</option>
                <option value="objetivos">objetivos</option>
                <option value="sprints">sprints</option>
                {isSysadmin && <option value="configuraciones">configuraciones</option>}
                {isSysadmin && <option value="usuarios">usuarios</option>}
              </select>
              <select className="form-control" style={{ maxWidth: 160 }} value={operacion} onChange={(e) => setOperacion(e.target.value)}>
                <option value="">Todas las ops.</option>
                <option value="INSERT">INSERT</option>
                <option value="UPDATE">UPDATE</option>
                <option value="DELETE">DELETE</option>
              </select>
              <input
                type="search"
                className="form-control"
                style={{ maxWidth: 220 }}
                placeholder="Filtrar por usuario actor..."
                value={actor}
                onChange={(e) => setActor(e.target.value)}
              />
            </>
          }
        />
      </div>

      <Modal isOpen={Boolean(selected)} onClose={() => setSelected(null)} title={`Auditoría #${selected?.id} · ${selected?.tabla_nombre}`} size="lg">
        {selected && (
          <div className="grid-2">
            <div>
              <div className="form-label" style={{ marginBottom: 6 }}>Valores Anteriores</div>
              <pre style={{ background: 'var(--surface-hover)', padding: 12, borderRadius: 12, overflow: 'auto', fontSize: '0.78rem' }}>
                {JSON.stringify(selected.datos_anteriores_json, null, 2) || 'null'}
              </pre>
            </div>
            <div>
              <div className="form-label" style={{ marginBottom: 6 }}>Valores Nuevos</div>
              <pre style={{ background: 'var(--surface-hover)', padding: 12, borderRadius: 12, overflow: 'auto', fontSize: '0.78rem' }}>
                {JSON.stringify(selected.datos_nuevos_json, null, 2) || 'null'}
              </pre>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
