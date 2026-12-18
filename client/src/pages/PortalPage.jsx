import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { PlusCircle, Check, X, MessageSquareText, Lock, ExternalLink } from 'lucide-react';
import { plannerApi } from '../services/api';
import { useAuth } from '../config/AuthContext';
import { useDialog } from '../config/DialogContext';
import { ResponsiveTable } from '../components/ResponsiveTable';
import { EstadoBadge, PriorityBadge, NivelBadge, AprobacionBadge } from '../components/Badges';
import { UserAvatar } from '../components/UserAvatar';

export function PortalPage() {
  const { isSystemsTeam, isLeader } = useAuth();
  const { showPrompt, showAlert } = useDialog();

  const [vista, setVista] = useState(isSystemsTeam ? 'todas' : 'mias');
  const [items, setItems] = useState([]);
  const [catalogos, setCatalogos] = useState(null);
  const [loading, setLoading] = useState(true);

  const [q, setQ] = useState('');
  const [estadoId, setEstadoId] = useState('');
  const [categoria, setCategoria] = useState('');
  const [areaId, setAreaId] = useState('');

  const [expandedIds, setExpandedIds] = useState(() => new Set());
  const [detailsById, setDetailsById] = useState({});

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

  const toggleExpand = async (row) => {
    const id = row.id;
    const isCurrentlyOpen = expandedIds.has(id);

    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (isCurrentlyOpen) next.delete(id);
      else next.add(id);
      return next;
    });

    if (!isCurrentlyOpen && !detailsById[id]?.loaded) {
      setDetailsById((prev) => ({ ...prev, [id]: { loading: true, novedades: [], loaded: false } }));
      try {
        const detail = await plannerApi.getSolicitud(id);
        setDetailsById((prev) => ({
          ...prev,
          [id]: { loading: false, novedades: detail.novedades || [], loaded: true }
        }));
      } catch (err) {
        setDetailsById((prev) => ({
          ...prev,
          [id]: {
            loading: false,
            novedades: [],
            error: err?.response?.data?.error || 'No se pudieron cargar las novedades.',
            loaded: false
          }
        }));
      }
    }
  };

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
      setDetailsById((prev) => {
        const copy = { ...prev };
        delete copy[row.id];
        return copy;
      });
      await loadData();
    } catch (err) {
      await showAlert({ title: 'Error', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const renderExpandedRow = (row) => {
    const entry = detailsById[row.id];
    if (!entry || entry.loading) {
      return <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>Cargando historial de novedades...</div>;
    }
    if (entry.error) {
      return <div style={{ fontSize: '0.84rem', color: 'var(--alert-danger-text)' }}>{entry.error}</div>;
    }

    const novedades = entry.novedades || [];
    return (
      <div className="accordion-novedades-box">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <strong style={{ fontSize: '0.84rem', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <MessageSquareText size={15} />
            Encadenado de novedades ({novedades.length})
          </strong>
          <Link
            to={`/solicitudes/${row.id}`}
            className="btn btn-primary btn-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <ExternalLink size={13} /> Abrir detalle completo
          </Link>
        </div>

        {novedades.length === 0 ? (
          <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', padding: '6px 0' }}>
            Aún no hay novedades registradas para esta solicitud.
          </div>
        ) : (
          <div>
            {novedades.map((nov) => (
              <div
                key={nov.id}
                className={`timeline-item ${nov.visibilidad === 'interna' ? 'internal' : ''}`}
                style={{ marginBottom: 8, background: 'var(--surface)' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 3 }}>
                  <span style={{ fontWeight: 700, fontSize: '0.8rem' }}>
                    {nov.autor_nombre} · {String(nov.tipo_novedad || '').replace(/_/g, ' ')}
                  </span>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    {nov.visibilidad === 'interna' && (
                      <span className="badge badge-alta"><Lock size={10} /> Privada</span>
                    )}
                    {Number(nov.horas_hombre) > 0 && (
                      <span className="badge badge-muted">{nov.horas_hombre} hs</span>
                    )}
                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{nov.creado_en}</span>
                  </div>
                </div>
                <div style={{ whiteSpace: 'pre-line', fontSize: '0.84rem' }}>{nov.contenido}</div>
                {nov.url_referencia && (
                  <div style={{ marginTop: 4, fontSize: '0.78rem' }}>
                    <a href={nov.url_referencia} target="_blank" rel="noreferrer" style={{ color: '#2563eb' }}>
                      {nov.url_referencia}
                    </a>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const columns = [
    {
      key: 'codigo',
      label: 'Código',
      sortable: true,
      render: (r) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Link
            to={`/solicitudes/${r.id}`}
            style={{ fontWeight: 800, color: 'var(--primary)' }}
            onClick={(e) => e.stopPropagation()}
          >
            {r.codigo}
          </Link>
          {Number(r.cantidad_novedades || 0) > 0 && (
            <span className="badge badge-muted" title="Cantidad de novedades">
              {r.cantidad_novedades} nov.
            </span>
          )}
        </div>
      )
    },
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
      label: 'Prioridad (Solicitante / Equipo)',
      render: (r) => (
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <PriorityBadge value={r.prioridad_usuario} prefix="Sol" />
          <PriorityBadge value={r.prioridad_sistemas} prefix="Eq" />
        </div>
      )
    },
    { key: 'solicitante_nombre', label: 'Solicitante', hideMobile: true, sortable: true },
    {
      key: 'asignado_nombre',
      label: 'Asignado',
      sortable: true,
      render: (r) => <UserAvatar name={r.asignado_nombre} size={22} />
    },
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
            Seguimiento histórico de tus solicitudes, aprobaciones y novedades (hacé clic en una fila para desplegar su historial)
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
            Todas
          </button>
        )}
      </div>

      <div className="card">
        <ResponsiveTable
          data={items}
          columns={columns}
          expandable
          expandedIds={expandedIds}
          onToggleExpand={toggleExpand}
          renderExpandedRow={renderExpandedRow}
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
