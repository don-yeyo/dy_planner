import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { PlusCircle, Check, X, MessageSquareText, Lock, ExternalLink } from 'lucide-react';
import { plannerApi } from '../services/api';
import { useAuth } from '../config/AuthContext';
import { useDialog } from '../config/DialogContext';
import { ResponsiveTable } from '../components/ResponsiveTable';
import { EstadoBadge, PriorityBadge, NivelBadge, AprobacionBadge } from '../components/Badges';
import { UserAvatar } from '../components/UserAvatar';

function formatDateTime(val) {
  if (!val) return '-';
  const raw = String(val).trim();
  const normalized = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
}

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
  const [asignadoId, setAsignadoId] = useState('');

  const [expandedIds, setExpandedIds] = useState(() => new Set());
  const [detailsById, setDetailsById] = useState({});

  // Edición inline: { id, field: 'titulo' | 'estado' | 'prioridad' | 'asignado' }
  const [editingCell, setEditingCell] = useState(null);
  const [editingTitleVal, setEditingTitleVal] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [sols, cats] = await Promise.all([
        plannerApi.listSolicitudes({
          vista,
          q,
          estado_id: estadoId,
          categoria,
          area_id: areaId,
          asignado_a_id: asignadoId
        }),
        catalogos ? Promise.resolve(catalogos) : plannerApi.getCatalogos()
      ]);
      setItems(sols);
      if (!catalogos) setCatalogos(cats);
    } finally {
      setLoading(false);
    }
  }, [vista, q, estadoId, categoria, areaId, asignadoId, catalogos]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const invalidateDetailCache = (id) => {
    setDetailsById((prev) => {
      if (!prev[id]) return prev;
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  };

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

  const handleInlinePatch = async (rowId, patch) => {
    setEditingCell(null);
    try {
      await plannerApi.updateSolicitud(rowId, patch);
      if (patch.estado_id !== undefined) {
        invalidateDetailCache(rowId);
      }
      await loadData();
    } catch (err) {
      await showAlert({
        title: 'No se pudo actualizar',
        message: err?.response?.data?.error || err.message,
        variant: 'warning'
      });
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
      invalidateDetailCache(row.id);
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

  const assignees = catalogos?.tecnicos || catalogos?.usuarios_basicos || [];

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
      render: (r) => {
        const isEditing = isSystemsTeam && editingCell?.id === r.id && editingCell?.field === 'titulo';
        return (
          <div>
            {isEditing ? (
              <input
                type="text"
                className="form-control"
                style={{ minHeight: 28, padding: '2px 8px', fontSize: '0.84rem', fontWeight: 600 }}
                value={editingTitleVal}
                autoFocus
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setEditingTitleVal(e.target.value)}
                onBlur={() => {
                  const trimmed = editingTitleVal.trim();
                  if (trimmed && trimmed !== r.titulo) {
                    handleInlinePatch(r.id, { titulo: trimmed });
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
            ) : isSystemsTeam ? (
              <button
                type="button"
                className="inline-editable-trigger"
                style={{ fontWeight: 600 }}
                title="Clic para editar título"
                onClick={(e) => {
                  e.stopPropagation();
                  setEditingTitleVal(r.titulo);
                  setEditingCell({ id: r.id, field: 'titulo' });
                }}
              >
                {r.titulo}
              </button>
            ) : (
              <div style={{ fontWeight: 600 }}>{r.titulo}</div>
            )}
            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
              {r.tipo_nombre} · {r.area_nombre || 'General'}
            </div>
          </div>
        );
      }
    },
    { key: 'nivel_jerarquia', label: 'Nivel', hideMobile: true, render: (r) => <NivelBadge nivel={r.nivel_jerarquia} /> },
    {
      key: 'estado_nombre',
      label: 'Estado',
      sortable: true,
      render: (r) => {
        if (isSystemsTeam && editingCell?.id === r.id && editingCell?.field === 'estado') {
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
        if (isSystemsTeam) {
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
        return <EstadoBadge nombre={r.estado_nombre} color={r.estado_color} />;
      }
    },
    {
      key: 'prioridad',
      label: 'Prioridad (Solicitante / Equipo)',
      render: (r) => {
        const isEditing = isSystemsTeam && editingCell?.id === r.id && editingCell?.field === 'prioridad';
        return (
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center' }}>
            <PriorityBadge value={r.prioridad_usuario} prefix="Sol" />
            {isEditing ? (
              <select
                className="form-control"
                style={{ minHeight: 28, padding: '2px 6px', fontSize: '0.78rem', maxWidth: 110 }}
                value={r.prioridad_sistemas || ''}
                autoFocus
                onClick={(e) => e.stopPropagation()}
                onBlur={() => setEditingCell(null)}
                onChange={(e) => handleInlinePatch(r.id, { prioridad_sistemas: e.target.value || null })}
              >
                <option value="">Sin definir</option>
                <option value="baja">Baja</option>
                <option value="media">Media</option>
                <option value="alta">Alta</option>
                <option value="critica">Crítica</option>
              </select>
            ) : isSystemsTeam ? (
              <button
                type="button"
                className="inline-editable-trigger"
                title="Clic para cambiar prioridad de equipo"
                onClick={(e) => {
                  e.stopPropagation();
                  setEditingCell({ id: r.id, field: 'prioridad' });
                }}
              >
                <PriorityBadge value={r.prioridad_sistemas} prefix="Eq" />
              </button>
            ) : (
              <PriorityBadge value={r.prioridad_sistemas} prefix="Eq" />
            )}
          </div>
        );
      }
    },
    { key: 'solicitante_nombre', label: 'Solicitante', hideMobile: true, sortable: true },
    {
      key: 'creado_en',
      label: 'Fecha ingreso',
      hideMobile: true,
      sortable: true,
      sortValue: (r) => r.creado_en || '',
      render: (r) => <span style={{ whiteSpace: 'nowrap', fontSize: '0.8rem' }}>{formatDateTime(r.creado_en)}</span>
    },
    {
      key: 'actualizado_en',
      label: 'Última mod.',
      hideMobile: true,
      sortable: true,
      sortValue: (r) => r.actualizado_en || '',
      render: (r) => <span style={{ whiteSpace: 'nowrap', fontSize: '0.8rem' }}>{formatDateTime(r.actualizado_en)}</span>
    },
    {
      key: 'asignado_nombre',
      label: 'Asignado',
      sortable: true,
      render: (r) => {
        if (isSystemsTeam && editingCell?.id === r.id && editingCell?.field === 'asignado') {
          return (
            <select
              className="form-control"
              style={{ minHeight: 30, padding: '2px 8px', fontSize: '0.8rem', minWidth: 150 }}
              value={r.asignado_a_id || ''}
              autoFocus
              onClick={(e) => e.stopPropagation()}
              onBlur={() => setEditingCell(null)}
              onChange={(e) =>
                handleInlinePatch(r.id, { asignado_a_id: e.target.value ? Number(e.target.value) : null })
              }
            >
              <option value="">Sin asignar</option>
              {assignees.map((t) => (
                <option key={t.id} value={t.id}>{t.nombre}</option>
              ))}
            </select>
          );
        }
        if (isSystemsTeam) {
          return (
            <button
              type="button"
              className="inline-editable-trigger"
              title="Clic para reasignar"
              onClick={(e) => {
                e.stopPropagation();
                setEditingCell({ id: r.id, field: 'asignado' });
              }}
            >
              <UserAvatar name={r.asignado_nombre} size={22} />
            </button>
          );
        }
        return <UserAvatar name={r.asignado_nombre} size={22} />;
      }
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
                style={{ maxWidth: 240 }}
                placeholder="Buscar código, título o detalle..."
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
              <select className="form-control" style={{ maxWidth: 180 }} value={categoria} onChange={(e) => setCategoria(e.target.value)}>
                <option value="">Todas las categorías</option>
                <option value="software">Software</option>
                <option value="hardware">Hardware</option>
                <option value="infraestructura">Infraestructura</option>
                <option value="proyecto">Proyecto</option>
              </select>
              <select className="form-control" style={{ maxWidth: 180 }} value={estadoId} onChange={(e) => setEstadoId(e.target.value)}>
                <option value="">Todos los estados</option>
                {(catalogos?.workflow_estados || []).map((est) => (
                  <option key={est.id} value={est.id}>{est.nombre}</option>
                ))}
              </select>
              <select className="form-control" style={{ maxWidth: 180 }} value={areaId} onChange={(e) => setAreaId(e.target.value)}>
                <option value="">Todas las áreas</option>
                {(catalogos?.areas || []).map((a) => (
                  <option key={a.id} value={a.id}>{a.nombre}</option>
                ))}
              </select>
              {isSystemsTeam && (
                <select
                  className="form-control"
                  style={{ maxWidth: 195 }}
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
              )}
            </>
          }
        />
      </div>
    </div>
  );
}
