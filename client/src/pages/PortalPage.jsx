import { useEffect, useState, useCallback, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PlusCircle, Check, X, Link2, CheckCircle2, RotateCcw, Info } from 'lucide-react';
import { plannerApi } from '../services/api';
import { useAuth } from '../config/AuthContext';
import { useDialog } from '../config/DialogContext';
import { ResponsiveTable } from '../components/ResponsiveTable';
import { EstadoBadge, PriorityBadge, NivelBadge, AprobacionBadge, TeamBadge, ModalidadBadge } from '../components/Badges';
import { PrioritySelect } from '../components/PrioritySelect';
import { AprobarSistemasModal } from '../components/AprobarSistemasModal';
import { ReabrirSolicitudModal } from '../components/ReabrirSolicitudModal';
import { RelacionesList } from '../components/RelacionesList';
import { UserAvatar } from '../components/UserAvatar';
import { CommentThread } from '../components/CommentThread';
import { formatHumanDateTime, formatCompactDateTime } from '../utils/dates';

export function PortalPage() {
  const { user, isSystemsTeam, isGerencia, canViewManagement, canSwitchTeam, isLeader, userTeam, activeTeam, refreshProfile } = useAuth();
  const { showPrompt, showConfirm, showAlert } = useDialog();
  const [searchParams, setSearchParams] = useSearchParams();

  const onlyPendingApprovals = searchParams.get('aprobaciones') === '1';

  const [items, setItems] = useState([]);
  const [catalogos, setCatalogos] = useState(null);
  const [loading, setLoading] = useState(true);

  const [q, setQ] = useState('');
  const [estadoId, setEstadoId] = useState('');
  const [categoria, setCategoria] = useState('');
  const [areaId, setAreaId] = useState('');
  const [asignadoId, setAsignadoId] = useState('');

  // Cache de novedades completas por solicitud cuando se pulsa "Ver novedades anteriores" o se comenta
  const [fullNovedadesById, setFullNovedadesById] = useState({});
  const [loadingOlderById, setLoadingOlderById] = useState({});

  // Edición inline (solo equipo de sistemas)
  const [editingCell, setEditingCell] = useState(null);
  const [editingTitleVal, setEditingTitleVal] = useState('');
  const [triageSolicitud, setTriageSolicitud] = useState(null);
  const [reabrirSolicitud, setReabrirSolicitud] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const teamParam = canSwitchTeam && activeTeam && activeTeam !== 'todos' ? activeTeam : undefined;
      const params = canViewManagement
        ? {
            estado_id: estadoId || undefined,
            categoria: categoria || undefined,
            area_id: areaId || undefined,
            asignado_a_id: asignadoId || undefined,
            equipo_sistemas: teamParam
          }
        : {};

      const [sols, cats] = await Promise.all([
        plannerApi.listSolicitudes(params),
        catalogos ? Promise.resolve(catalogos) : plannerApi.getCatalogos()
      ]);

      const sortedNewestFirst = [...(sols || [])].sort((a, b) => {
        const cmp = String(b.creado_en || '').localeCompare(String(a.creado_en || ''));
        return cmp !== 0 ? cmp : b.id - a.id;
      });

      setItems(sortedNewestFirst);
      if (!catalogos) setCatalogos(cats);
    } finally {
      setLoading(false);
    }
  }, [canViewManagement, canSwitchTeam, activeTeam, estadoId, categoria, areaId, asignadoId, catalogos]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredItems = useMemo(() => {
    let list = items;
    if (onlyPendingApprovals) {
      list = list.filter((s) => s.estado_aprobacion === 'pendiente');
    }
    const needle = q.trim().toLowerCase();
    if (!needle) return list;

    return list.filter((s) => {
      const haystack = [
        s.codigo,
        s.titulo,
        s.descripcion,
        s.tipo_nombre,
        s.area_nombre,
        s.estado_nombre,
        s.solicitante_nombre,
        s.asignado_nombre
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [items, q, onlyPendingApprovals]);

  const handleLoadOlder = async (rowId) => {
    setLoadingOlderById((prev) => ({ ...prev, [rowId]: true }));
    try {
      const detail = await plannerApi.getSolicitud(rowId);
      setFullNovedadesById((prev) => ({ ...prev, [rowId]: detail.novedades || [] }));
    } catch (err) {
      await showAlert({
        title: 'Error',
        message: err?.response?.data?.error || 'No se pudieron cargar las novedades anteriores.',
        variant: 'error'
      });
    } finally {
      setLoadingOlderById((prev) => ({ ...prev, [rowId]: false }));
    }
  };

  const handleCommentAdded = async (rowId) => {
    try {
      const detail = await plannerApi.getSolicitud(rowId);
      setFullNovedadesById((prev) => ({ ...prev, [rowId]: detail.novedades || [] }));
      setItems((prev) =>
        prev.map((it) =>
          it.id === rowId
            ? {
                ...it,
                actualizado_en: detail.actualizado_en || it.actualizado_en,
                cantidad_novedades: (detail.novedades || []).length,
                ultimas_novedades: (detail.novedades || []).slice(-2)
              }
            : it
        )
      );
    } catch {
      await loadData();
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

  const handleAprobar = async (e, row, aprobar) => {
    e.stopPropagation();
    const comentario = await showPrompt({
      title: aprobar ? `Aprobar ${row.codigo}` : `Rechazar ${row.codigo}`,
      message: aprobar ? 'Comentario opcional de aprobación:' : 'Indicá el motivo del rechazo:',
      notice: aprobar
        ? 'Este comentario será visible para quien ingresó la solicitud.'
        : 'Este comentario será visible para quien ingresó la solicitud (y su responsable de área).',
      placeholder: aprobar ? 'Comentario opcional...' : 'Escribí el motivo del rechazo...',
      confirmText: aprobar ? 'Aprobar' : 'Rechazar',
      variant: aprobar ? 'success' : 'danger',
      required: !aprobar
    });
    if (comentario === null) return;
    try {
      if (aprobar) await plannerApi.aprobarSolicitud(row.id, comentario);
      else await plannerApi.rechazarSolicitud(row.id, comentario);
      setFullNovedadesById((prev) => {
        if (!prev[row.id]) return prev;
        const copy = { ...prev };
        delete copy[row.id];
        return copy;
      });
      await Promise.all([loadData(), refreshProfile?.()]);
    } catch (err) {
      await showAlert({ title: 'Error', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const handleCopyTrackingLink = async (e, rowId) => {
    e.stopPropagation();
    const url = `${window.location.origin}/tracking/${rowId}`;
    try {
      await navigator.clipboard.writeText(url);
      await showAlert({
        title: 'Enlace copiado',
        message: `Enlace directo de seguimiento:\n${url}`,
        variant: 'success'
      });
    } catch {
      await showAlert({
        title: 'Enlace directo',
        message: url,
        variant: 'info'
      });
    }
  };

  const clearPendingFilter = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('aprobaciones');
    setSearchParams(next, { replace: true });
  };

  const renderCommentsSubRow = (row) => {
    const allLoaded = Object.prototype.hasOwnProperty.call(fullNovedadesById, row.id);
    const novedadesToShow = allLoaded ? fullNovedadesById[row.id] : (row.ultimas_novedades || []);
    const totalCount = allLoaded
      ? novedadesToShow.length
      : Math.max(Number(row.cantidad_novedades || 0), novedadesToShow.length);

    return (
      <CommentThread
        solicitudId={row.id}
        novedades={novedadesToShow}
        totalCount={totalCount}
        allLoaded={allLoaded}
        loadingOlder={Boolean(loadingOlderById[row.id])}
        onLoadOlder={() => handleLoadOlder(row.id)}
        onCommentAdded={() => handleCommentAdded(row.id)}
        isSystemsTeam={isSystemsTeam}
        compact
      />
    );
  };

  const handleDerivarEquipo = async (e, row) => {
    e.stopPropagation();
    const currentTeam = row.equipo_sistemas || 'sin_clasificar';
    const nextTeam = currentTeam === 'sin_clasificar'
      ? (userTeam || 'software')
      : (currentTeam === 'software' ? 'hardware' : 'software');
    const nextLabel = nextTeam === 'hardware' ? 'Hardware, Redes e Infraestructura (Técnico)' : 'Software y Consultoría (Desarrollo)';
    const ok = await showConfirm({
      title: currentTeam === 'sin_clasificar' ? `Clasificar ${row.codigo}` : `Derivar ${row.codigo}`,
      message: currentTeam === 'sin_clasificar'
        ? `¿Asignar esta solicitud al equipo ${nextLabel}?`
        : `¿Derivar esta solicitud al equipo ${nextLabel}? Se quitará del Sprint actual y se limpiará el asignado si pertenece al otro equipo.`
    });
    if (!ok) return;
    await handleInlinePatch(row.id, { equipo_sistemas: nextTeam });
  };

  const assignees = catalogos?.tecnicos || catalogos?.usuarios_basicos || [];
  const showAprobacionCol = canViewManagement || isLeader || items.some((s) => s.estado_aprobacion && s.estado_aprobacion !== 'no_requerida');

  const columns = [
    {
      key: 'codigo',
      label: 'Código',
      sortable: true,
      render: (r) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}>
          <Link
            to={canViewManagement ? `/solicitudes/${r.id}` : `/tracking/${r.id}`}
            style={{ fontWeight: 800, color: 'var(--primary)' }}
            onClick={(e) => e.stopPropagation()}
          >
            {r.codigo}
          </Link>
          <button
            type="button"
            className="icon-btn"
            style={{ width: 24, height: 24, borderRadius: 6 }}
            title="Copiar enlace directo de tracking"
            aria-label={`Copiar enlace de tracking de ${r.codigo}`}
            onClick={(e) => handleCopyTrackingLink(e, r.id)}
          >
            <Link2 size={12} />
          </button>
        </div>
      )
    },
    {
      key: 'titulo',
      label: 'Solicitud / Título',
      sortable: true,
      render: (r) => {
        const isEditing = isSystemsTeam && editingCell?.id === r.id && editingCell?.field === 'titulo';
        const canTriaje =
          isSystemsTeam &&
          r.nivel_jerarquia === 'solicitud' &&
          !r.estado_es_final &&
          ['NUEVA', 'PEND_APROBACION'].includes(r.estado_codigo);
        const canAreaApprove = r.estado_aprobacion === 'pendiente' && !canTriaje && (isLeader || isGerencia);
        const canRejectPending = r.estado_aprobacion === 'pendiente' && (isLeader || isSystemsTeam || isGerencia);
        const canReopen = isSystemsTeam && (r.estado_aprobacion === 'rechazada' || r.estado_codigo === 'RECHAZADA');
        const externalAlreadyDecided =
          !isSystemsTeam &&
          ['aprobada', 'rechazada'].includes(r.estado_aprobacion) &&
          (isLeader || isGerencia || Number(r.aprobado_por_id) === Number(user?.id));
        const showInlineApproval =
          showAprobacionCol &&
          ((r.estado_aprobacion && r.estado_aprobacion !== 'no_requerida') || canTriaje || canAreaApprove || canRejectPending || canReopen || externalAlreadyDecided);

        return (
          <div style={{ minWidth: 165 }}>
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
                style={{ fontWeight: 600, textAlign: 'left' }}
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
            <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
              {r.nivel_jerarquia === 'solicitud' && r.equipo_sistemas === 'sin_clasificar'
                ? `Solicitud sin clasificar · ${r.area_nombre || 'Sin área'}`
                : `${r.tipo_nombre} · ${r.area_nombre || 'Sin área'}`}
            </div>
            {(r.relaciones || []).length > 0 && (
              <RelacionesList relaciones={r.relaciones} isSystemsTeam={isSystemsTeam} compact />
            )}
            {showInlineApproval && (
              <div className="portal-approval-inline">
                <AprobacionBadge estado={r.estado_aprobacion} />
                {canTriaje && (
                  <>
                    <button
                      type="button"
                      className="btn btn-success btn-sm"
                      style={{ padding: '2px 7px', minHeight: 22, fontSize: '0.71rem' }}
                      data-testid={`btn-triaje-${r.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setTriageSolicitud(r);
                      }}
                      title="Aprobar solicitud"
                    >
                      <CheckCircle2 size={12} /> Aprobar
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      style={{ padding: '2px 7px', minHeight: 22, fontSize: '0.71rem' }}
                      data-testid={`btn-rechazar-${r.id}`}
                      onClick={(e) => handleAprobar(e, r, false)}
                      title="Rechazar solicitud"
                    >
                      <X size={12} /> Rechazar
                    </button>
                  </>
                )}
                {canAreaApprove && (
                  <button
                    type="button"
                    className="btn btn-success btn-sm"
                    style={{ padding: '2px 7px', minHeight: 22, fontSize: '0.71rem' }}
                    onClick={(e) => handleAprobar(e, r, true)}
                    title="Aprobar solicitud"
                  >
                    <Check size={12} /> Aprobar
                  </button>
                )}
                {canRejectPending && !canTriaje && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    style={{ padding: '2px 7px', minHeight: 22, fontSize: '0.71rem' }}
                    onClick={(e) => handleAprobar(e, r, false)}
                    title="Rechazar solicitud"
                  >
                    <X size={12} /> Rechazar
                  </button>
                )}
                {canReopen && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ padding: '2px 7px', minHeight: 22, fontSize: '0.71rem' }}
                    data-testid={`btn-reabrir-${r.id}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setReabrirSolicitud(r);
                    }}
                    title="Reabrir solicitud rechazada"
                  >
                    <RotateCcw size={12} /> Reabrir
                  </button>
                )}
                {externalAlreadyDecided && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ padding: '2px 7px', minHeight: 22, fontSize: '0.71rem' }}
                    data-testid={`btn-estado-ya-decidido-${r.id}`}
                    onClick={async (e) => {
                      e.stopPropagation();
                      const label = r.estado_aprobacion === 'aprobada' ? 'Aprobada' : 'Rechazada';
                      await showAlert({
                        title: 'Estado ya determinado',
                        message: `Ya determinaste un estado (${label}) para esta solicitud. Si necesitás cambiar tu decisión, comunicate con el equipo de Sistemas para reabrir el caso.`,
                        variant: 'info'
                      });
                    }}
                    title="Ver aviso sobre cambio de estado"
                  >
                    <Info size={12} /> Cambiar
                  </button>
                )}
              </div>
            )}
          </div>
        );
      }
    },
    ...(canViewManagement
      ? [
          {
            key: 'equipo_sistemas',
            label: 'Equipo',
            hideMobile: true,
            render: (r) => {
              const isUnclassified = !r.equipo_sistemas || r.equipo_sistemas === 'sin_clasificar';
              const highlightOther = Boolean(!isUnclassified && userTeam && r.equipo_sistemas !== userTeam);
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'flex-start' }}>
                  {isSystemsTeam ? (
                    <button
                      type="button"
                      className="inline-editable-trigger"
                      title={isUnclassified ? 'Clic para clasificar equipo' : 'Clic para derivar al otro equipo'}
                      onClick={(e) => handleDerivarEquipo(e, r)}
                    >
                      <TeamBadge equipo={r.equipo_sistemas} highlightOther={highlightOther} />
                    </button>
                  ) : (
                    <TeamBadge equipo={r.equipo_sistemas} highlightOther={false} />
                  )}
                  <ModalidadBadge modalidad={r.modalidad} />
                </div>
              );
            }
          }
        ]
      : []),
    ...(isSystemsTeam
      ? [{ key: 'nivel_jerarquia', label: 'Nivel', hideMobile: true, render: (r) => <NivelBadge nivel={r.nivel_jerarquia} /> }]
      : []),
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
      key: 'prioridad_usuario',
      label: 'Prioridad Solicitante',
      sortable: true,
      thStyle: { maxWidth: 92, whiteSpace: 'normal' },
      render: (r) => <PriorityBadge value={r.prioridad_usuario} />
    },
    {
      key: 'prioridad_sistemas',
      label: 'Prioridad Sistemas',
      sortable: true,
      thStyle: { maxWidth: 92, whiteSpace: 'normal' },
      render: (r) => {
        const isEditing = isSystemsTeam && editingCell?.id === r.id && editingCell?.field === 'prioridad';
        if (isEditing) {
          return (
            <PrioritySelect
              compact
              allowEmpty
              autoFocus
              ariaLabel="Cambiar prioridad de Sistemas"
              value={r.prioridad_sistemas || ''}
              onClick={(e) => e.stopPropagation()}
              onBlur={() => setEditingCell(null)}
              onChange={(val) => handleInlinePatch(r.id, { prioridad_sistemas: val || null })}
              style={{ maxWidth: 125 }}
            />
          );
        }
        if (isSystemsTeam) {
          return (
            <button
              type="button"
              className="inline-editable-trigger"
              title="Clic para cambiar prioridad de Sistemas"
              onClick={(e) => {
                e.stopPropagation();
                setEditingCell({ id: r.id, field: 'prioridad' });
              }}
            >
              <PriorityBadge value={r.prioridad_sistemas} />
            </button>
          );
        }
        return <PriorityBadge value={r.prioridad_sistemas} />;
      }
    },
    ...(canViewManagement || isLeader
      ? [{
          key: 'solicitante_nombre',
          label: 'Solicitante',
          hideMobile: true,
          sortable: true,
          tdStyle: { maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
        }]
      : []),
    {
      key: 'creado_en',
      label: 'Fechas',
      hideMobile: true,
      sortable: true,
      sortValue: (r) => r.creado_en || '',
      render: (r) => (
        <div className="portal-dates-cell">
          <span title={`Ingreso: ${formatHumanDateTime(r.creado_en)}`}>
            <strong className="portal-date-label">Ing:</strong> {formatCompactDateTime(r.creado_en)}
          </span>
          <span title={`Última modificación: ${formatHumanDateTime(r.actualizado_en)}`}>
            <strong className="portal-date-label">Mod:</strong> {formatCompactDateTime(r.actualizado_en)}
          </span>
        </div>
      )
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
              style={{ minHeight: 30, padding: '2px 8px', fontSize: '0.8rem', minWidth: 140 }}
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
    }
  ];

  return (
    <div data-testid="portal-page">
      <div className="portal-topbar">
        <div className="portal-topbar-filters">
          <input
            type="search"
            className="form-control"
            style={{ maxWidth: isSystemsTeam ? 260 : 340, flex: '1 1 200px' }}
            placeholder="Buscar solicitud..."
            aria-label="Buscar solicitud"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />

          {onlyPendingApprovals && (
            <button
              type="button"
              className="badge badge-alta"
              style={{ border: 'none', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4, padding: '6px 10px' }}
              onClick={clearPendingFilter}
              title="Quitar filtro de pendientes de aprobación"
            >
              Pendientes de aprobación <X size={12} />
            </button>
          )}

          {canViewManagement && (
            <>
              <select className="form-control" style={{ maxWidth: 170 }} value={categoria} onChange={(e) => setCategoria(e.target.value)} aria-label="Filtrar por categoría">
                <option value="">Todas las categorías</option>
                <option value="software">Software</option>
                <option value="hardware">Hardware</option>
                <option value="infraestructura">Infraestructura</option>
                <option value="proyecto">Proyecto</option>
              </select>
              <select className="form-control" style={{ maxWidth: 170 }} value={estadoId} onChange={(e) => setEstadoId(e.target.value)} aria-label="Filtrar por estado">
                <option value="">Todos los estados</option>
                {(catalogos?.workflow_estados || []).map((est) => (
                  <option key={est.id} value={est.id}>{est.nombre}</option>
                ))}
              </select>
              <select className="form-control" style={{ maxWidth: 170 }} value={areaId} onChange={(e) => setAreaId(e.target.value)} aria-label="Filtrar por área">
                <option value="">Todas las áreas</option>
                {(catalogos?.areas || []).map((a) => (
                  <option key={a.id} value={a.id}>{a.nombre}</option>
                ))}
              </select>
              <select
                className="form-control"
                style={{ maxWidth: 185 }}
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
            </>
          )}
        </div>

        <Link to="/nueva-solicitud" className="btn btn-primary" style={{ flexShrink: 0 }}>
          <PlusCircle size={17} /> Nueva Solicitud
        </Link>
      </div>

      <div className="card">
        <ResponsiveTable
          data={filteredItems}
          columns={columns}
          tableClassName="portal-table"
          alwaysRenderSubRow
          indentSubRowByFirstCol
          renderExpandedRow={renderCommentsSubRow}
          emptyMessage={loading ? 'Cargando solicitudes...' : 'No se encontraron solicitudes.'}
        />
      </div>

      <AprobarSistemasModal
        solicitud={triageSolicitud}
        catalogos={catalogos}
        onClose={() => setTriageSolicitud(null)}
        onApproved={async () => {
          setTriageSolicitud(null);
          await Promise.all([loadData(), refreshProfile?.()]);
        }}
      />

      <ReabrirSolicitudModal
        solicitud={reabrirSolicitud}
        isOpen={Boolean(reabrirSolicitud)}
        onClose={() => setReabrirSolicitud(null)}
        onReopened={async () => {
          setReabrirSolicitud(null);
          await Promise.all([loadData(), refreshProfile?.()]);
        }}
      />
    </div>
  );
}
