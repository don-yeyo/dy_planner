import { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PlusCircle, Check, X } from 'lucide-react';
import { plannerApi } from '../services/api';
import { useAuth } from '../config/AuthContext';
import { useDialog } from '../config/DialogContext';
import { ResponsiveTable } from '../components/ResponsiveTable';
import { EstadoBadge, PriorityBadge, NivelBadge, AprobacionBadge } from '../components/Badges';

export function PortalPage() {
  const { isSystemsTeam, isLeader } = useAuth();
  const { showPrompt, showAlert } = useDialog();
  const navigate = useNavigate();

  const [vista, setVista] = useState(isSystemsTeam ? 'todas' : 'mias');
  const [items, setItems] = useState([]);
  const [catalogos, setCatalogos] = useState(null);
  const [loading, setLoading] = useState(true);

  const [q, setQ] = useState('');
  const [estadoId, setEstadoId] = useState('');
  const [categoria, setCategoria] = useState('');
  const [areaId, setAreaId] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [sols, cats] = await Promise.all([
        plannerApi.listSolicitudes({ vista, q, estado_id: estadoId, categoria, area_id: areaId }),
        catalogos ? Promise.resolve(catalogos) : plannerApi.getCatalogos()
      ]);
      setItems(sols);
      if (!catalogos) setCatalogos(cats);
    } finally {
      setLoading(false);
    }
  }, [vista, q, estadoId, categoria, areaId, catalogos]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAprobar = async (e, row, aprobar) => {
    e.stopPropagation();
    const comentario = await showPrompt({
      title: aprobar ? `Aprobar ${row.codigo}` : `Rechazar ${row.codigo}`,
      message: aprobar ? 'Comentario opcional de aprobación:' : 'Indicá el motivo de rechazo:',
      required: !aprobar
    });
    if (comentario === null) return;
    try {
      if (aprobar) await plannerApi.aprobarSolicitud(row.id, comentario);
      else await plannerApi.rechazarSolicitud(row.id, comentario);
      await loadData();
    } catch (err) {
      await showAlert({ title: 'Error', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const columns = [
    { key: 'codigo', label: 'Código', sortable: true, render: (r) => <strong>{r.codigo}</strong> },
    {
      key: 'titulo',
      label: 'Solicitud / Título',
      sortable: true,
      render: (r) => (
        <div>
          <div style={{ fontWeight: 600 }}>{r.titulo}</div>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
            {r.tipo_nombre} · {r.area_nombre || 'General'}
          </div>
        </div>
      )
    },
    { key: 'nivel_jerarquia', label: 'Nivel', hideMobile: true, render: (r) => <NivelBadge nivel={r.nivel_jerarquia} /> },
    { key: 'estado_nombre', label: 'Estado', sortable: true, render: (r) => <EstadoBadge nombre={r.estado_nombre} color={r.estado_color} /> },
    {
      key: 'prioridad',
      label: 'Prioridad (Usr / IT)',
      render: (r) => (
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <PriorityBadge value={r.prioridad_usuario} prefix="Usr" />
          <PriorityBadge value={r.prioridad_sistemas} prefix="IT" />
        </div>
      )
    },
    { key: 'solicitante_nombre', label: 'Solicitante', hideMobile: true, sortable: true },
    { key: 'asignado_nombre', label: 'Asignado', sortable: true, render: (r) => r.asignado_nombre || 'Sin asignar' },
    {
      key: 'estado_aprobacion',
      label: 'Aprobación',
      render: (r) => (
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <AprobacionBadge estado={r.estado_aprobacion} />
          {r.estado_aprobacion === 'pendiente' && (isLeader || isSystemsTeam) && (
            <>
              <button
                type="button"
                className="btn btn-success btn-sm"
                onClick={(e) => handleAprobar(e, r, true)}
                title="Aprobar"
              >
                <Check size={14} />
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={(e) => handleAprobar(e, r, false)}
                title="Rechazar"
              >
                <X size={14} />
              </button>
            </>
          )}
        </div>
      )
    }
  ];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Portal de Solicitudes</h1>
          <p className="page-subtitle">
            Seguimiento histórico de tus solicitudes, aprobaciones y atención de Sistemas
          </p>
        </div>
        <Link to="/nueva-solicitud" className="btn btn-primary">
          <PlusCircle size={17} /> Nueva Solicitud
        </Link>
      </div>

      <div className="tabs-bar">
        <button type="button" className={`tab-btn ${vista === 'mias' ? 'active' : ''}`} onClick={() => setVista('mias')}>
          Mis Solicitudes
        </button>
        {(isLeader || isSystemsTeam) && (
          <button type="button" className={`tab-btn ${vista === 'equipo' ? 'active' : ''}`} onClick={() => setVista('equipo')}>
            Mis Colaboradores / Área
          </button>
        )}
        {(isLeader || isSystemsTeam) && (
          <button type="button" className={`tab-btn ${vista === 'aprobaciones' ? 'active' : ''}`} onClick={() => setVista('aprobaciones')}>
            Pendientes de Aprobación
          </button>
        )}
        {isSystemsTeam && (
          <button type="button" className={`tab-btn ${vista === 'todas' ? 'active' : ''}`} onClick={() => setVista('todas')}>
            Todas (Equipo Sistemas)
          </button>
        )}
      </div>

      <div className="card">
        <ResponsiveTable
          data={items}
          columns={columns}
          onRowClick={(row) => navigate(`/solicitudes/${row.id}`)}
          emptyMessage={loading ? 'Cargando solicitudes...' : 'No se encontraron solicitudes con los filtros aplicados.'}
          filters={
            <>
              <input
                type="search"
                className="form-control"
                style={{ maxWidth: 260 }}
                placeholder="Buscar código, título o detalle..."
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
              <select className="form-control" style={{ maxWidth: 190 }} value={categoria} onChange={(e) => setCategoria(e.target.value)}>
                <option value="">Todas las categorías</option>
                <option value="software">Software</option>
                <option value="hardware">Hardware</option>
                <option value="infraestructura">Infraestructura</option>
                <option value="proyecto">Proyecto</option>
              </select>
              <select className="form-control" style={{ maxWidth: 190 }} value={estadoId} onChange={(e) => setEstadoId(e.target.value)}>
                <option value="">Todos los estados</option>
                {(catalogos?.workflow_estados || []).map((est) => (
                  <option key={est.id} value={est.id}>{est.nombre}</option>
                ))}
              </select>
              <select className="form-control" style={{ maxWidth: 190 }} value={areaId} onChange={(e) => setAreaId(e.target.value)}>
                <option value="">Todas las áreas</option>
                {(catalogos?.areas || []).map((a) => (
                  <option key={a.id} value={a.id}>{a.nombre}</option>
                ))}
              </select>
            </>
          }
        />
      </div>
    </div>
  );
}
