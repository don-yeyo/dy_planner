import { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Plus,
  Link2,
  Trash2,
  Pencil,
  CheckCircle2,
  RotateCcw,
  MessageSquarePlus,
  PlusCircle,
  Calendar
} from 'lucide-react';
import { plannerApi } from '../services/api';
import { useAuth } from '../config/AuthContext';
import { useDialog } from '../config/DialogContext';
import { Modal } from '../components/Modal';
import { EstadoBadge } from '../components/Badges';
import { UserAvatar } from '../components/UserAvatar';
import { buildAuthorColorMap, getCommentBorderColor } from '../utils/authorColors';

const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

const ANIOS = ['2025', '2026', '2027', '2028', '2029', '2030'];

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

export function ObjetivosPage() {
  const { user, isSystemsTeam, isGerencia, activeTeam, userTeam } = useAuth();
  const readOnly = isGerencia && !isSystemsTeam;
  const { showAlert, showConfirm } = useDialog();
  const navigate = useNavigate();

  const now = new Date();
  const [objetivos, setObjetivos] = useState([]);
  const [catalogos, setCatalogos] = useState(null);
  const [solicitudes, setSolicitudes] = useState([]);

  // Filtros: por defecto objetivos no finalizados al mes y año actuales
  const [anio, setAnio] = useState(String(now.getFullYear()));
  const [mes, setMes] = useState(String(now.getMonth() + 1));
  const [estadoCierre, setEstadoCierre] = useState('no_finalizados');
  const [estadoFilter, setEstadoFilter] = useState('');
  const [propietarioId, setPropietarioId] = useState('');
  const [q, setQ] = useState('');

  // Modal Crear / Editar Objetivo
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingObj, setEditingObj] = useState(null);
  const [formTitulo, setFormTitulo] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formFechaInicio, setFormFechaInicio] = useState(todayIsoDate());
  const [formPeso, setFormPeso] = useState('25');
  const [formEstado, setFormEstado] = useState('');
  const [formOwnersIds, setFormOwnersIds] = useState([]);

  // Modal Finalizar Objetivo
  const [finishModalObj, setFinishModalObj] = useState(null);
  const [finishDate, setFinishDate] = useState(todayIsoDate());
  const [finishEstado, setFinishEstado] = useState('Completado');

  // Modal Asociar Épica/Tarea existente
  const [linkModalObj, setLinkModalObj] = useState(null);
  const [linkSolId, setLinkSolId] = useState('');

  // Log de novedades por objetivo
  const [openLogs, setOpenLogs] = useState(() => new Set());
  const [novDrafts, setNovDrafts] = useState({});

  const loadData = useCallback(async () => {
    const teamParam = activeTeam && activeTeam !== 'todos' ? activeTeam : undefined;
    const [objs, cats, sols] = await Promise.all([
      plannerApi.listObjetivos({
        anio,
        mes,
        estado_cierre: estadoCierre,
        estado: estadoFilter,
        propietario_id: propietarioId,
        equipo_sistemas: teamParam,
        q
      }),
      catalogos ? Promise.resolve(catalogos) : plannerApi.getCatalogos(),
      plannerApi.listSolicitudes(teamParam ? { equipo_sistemas: teamParam, solo_mi_equipo: true } : {})
    ]);
    setObjetivos(objs);
    setSolicitudes(sols);
    if (!catalogos) {
      setCatalogos(cats);
    }
  }, [anio, mes, estadoCierre, estadoFilter, propietarioId, q, catalogos, activeTeam]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const objetivoEstados = catalogos?.objetivo_estados || [
    'Pendiente', 'En Progreso', 'Standby', 'Bloqueado', 'En Pruebas', 'Completado', 'Descartado'
  ];
  const tecnicos = catalogos?.tecnicos || [];

  const openCreateModal = () => {
    setEditingObj(null);
    setFormTitulo('');
    setFormDesc('');
    setFormFechaInicio(todayIsoDate());
    setFormPeso('25');
    setFormEstado(objetivoEstados[0] || 'Pendiente');
    const defaultOwner = user?.id || tecnicos[0]?.id;
    setFormOwnersIds(defaultOwner ? [Number(defaultOwner)] : []);
    setFormModalOpen(true);
  };

  const openEditModal = (obj) => {
    setEditingObj(obj);
    setFormTitulo(obj.titulo || '');
    setFormDesc(obj.descripcion || '');
    setFormFechaInicio(obj.fecha_inicio || todayIsoDate());
    setFormPeso(String(obj.peso_porcentaje || 25));
    setFormEstado(obj.estado || objetivoEstados[0] || 'Pendiente');
    const owners = (obj.propietarios || []).map((p) => Number(p.id));
    setFormOwnersIds(owners.length > 0 ? owners : (obj.usuario_id ? [Number(obj.usuario_id)] : []));
    setFormModalOpen(true);
  };

  const toggleOwnerSelection = (uid) => {
    const idNum = Number(uid);
    setFormOwnersIds((prev) =>
      prev.includes(idNum) ? prev.filter((id) => id !== idNum) : [...prev, idNum]
    );
  };

  const handleSaveObjetivo = async (e) => {
    e.preventDefault();
    if (formOwnersIds.length === 0) {
      await showAlert({
        title: 'Propietario requerido',
        message: 'Seleccioná al menos un propietario responsable para el objetivo.',
        variant: 'warning'
      });
      return;
    }

    const payload = {
      titulo: formTitulo.trim(),
      descripcion: formDesc,
      fecha_inicio: formFechaInicio,
      peso_porcentaje: Number(formPeso || 25),
      estado: formEstado || objetivoEstados[0],
      propietarios_ids: formOwnersIds,
      equipo_sistemas: editingObj?.equipo_sistemas || (activeTeam !== 'todos' ? activeTeam : (userTeam || 'software'))
    };

    try {
      if (editingObj) {
        await plannerApi.updateObjetivo(editingObj.id, payload);
      } else {
        await plannerApi.createObjetivo(payload);
      }
      setFormModalOpen(false);
      await loadData();
    } catch (err) {
      await showAlert({ title: 'Error', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const handleProgressChange = async (obj, progreso) => {
    try {
      await plannerApi.updateObjetivo(obj.id, { progreso_porcentaje: Number(progreso) });
      await loadData();
    } catch (err) {
      await showAlert({ title: 'Error', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const handleEstadoChange = async (obj, nextEstado) => {
    try {
      await plannerApi.updateObjetivo(obj.id, { estado: nextEstado });
      await loadData();
    } catch (err) {
      await showAlert({ title: 'Error', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const openFinishModal = (obj) => {
    setFinishModalObj(obj);
    setFinishDate(obj.fecha_fin || todayIsoDate());
    const completedCandidate =
      objetivoEstados.find((e) => e.toLowerCase() === 'completado') ||
      objetivoEstados[objetivoEstados.length - 1] ||
      'Completado';
    setFinishEstado(completedCandidate);
  };

  const handleConfirmFinish = async (e) => {
    e.preventDefault();
    if (!finishModalObj) return;
    try {
      await plannerApi.updateObjetivo(finishModalObj.id, {
        fecha_fin: finishDate || todayIsoDate(),
        estado: finishEstado,
        progreso_porcentaje: finishEstado.toLowerCase() === 'completado' ? 100 : finishModalObj.progreso_porcentaje
      });
      setFinishModalObj(null);
      await loadData();
    } catch (err) {
      await showAlert({ title: 'Error', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const handleReopenObjetivo = async (obj) => {
    const reopenEstado =
      objetivoEstados.find((e) => e.toLowerCase() === 'en progreso') || objetivoEstados[0] || 'En Progreso';
    try {
      await plannerApi.updateObjetivo(obj.id, { fecha_fin: null, estado: reopenEstado });
      await loadData();
    } catch (err) {
      await showAlert({ title: 'Error', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const handleVincular = async (e) => {
    e.preventDefault();
    await plannerApi.vincularObjetivo(linkModalObj.id, Number(linkSolId));
    setLinkModalObj(null);
    setLinkSolId('');
    await loadData();
  };

  const handleDelete = async (obj) => {
    const ok = await showConfirm({
      title: 'Eliminar objetivo',
      message: `¿Seguro que querés eliminar "${obj.titulo}"?`,
      variant: 'danger'
    });
    if (!ok) return;
    await plannerApi.deleteObjetivo(obj.id);
    await loadData();
  };

  const toggleLog = (objId) => {
    setOpenLogs((prev) => {
      const next = new Set(prev);
      if (next.has(objId)) next.delete(objId);
      else next.add(objId);
      return next;
    });
  };

  const handleAddNovedad = async (e, obj) => {
    e.preventDefault();
    const text = (novDrafts[obj.id] || '').trim();
    if (!text) return;
    try {
      await plannerApi.addObjetivoNovedad(obj.id, { contenido: text });
      setNovDrafts((prev) => ({ ...prev, [obj.id]: '' }));
      setOpenLogs((prev) => new Set(prev).add(obj.id));
      await loadData();
    } catch (err) {
      await showAlert({ title: 'Error', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            Objetivos
            {readOnly && <span className="badge badge-muted">Solo lectura · Gerencia</span>}
          </h1>
          <p className="page-subtitle">
            Seguimiento continuo de objetivos, múltiples propietarios, log de novedades y vinculación con Épicas y Tareas
          </p>
        </div>
        {!readOnly && (
          <button type="button" className="btn btn-primary" onClick={openCreateModal}>
            <Plus size={16} /> Nuevo Objetivo
          </button>
        )}
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="filter-bar" style={{ marginBottom: 0 }}>
          <input
            type="search"
            className="form-control"
            style={{ maxWidth: 220 }}
            placeholder="Buscar objetivo..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <select className="form-control" style={{ maxWidth: 130 }} value={anio} onChange={(e) => setAnio(e.target.value)} aria-label="Año">
            <option value="">Todos los años</option>
            {ANIOS.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
          <select
            className="form-control"
            style={{ maxWidth: 165 }}
            value={mes}
            onChange={(e) => setMes(e.target.value)}
            disabled={!anio}
            aria-label="Mes"
          >
            <option value="">Todos los meses</option>
            {MESES.map((m, idx) => (
              <option key={m} value={idx + 1}>{m}</option>
            ))}
          </select>
          <select
            className="form-control"
            style={{ maxWidth: 215 }}
            value={estadoCierre}
            onChange={(e) => setEstadoCierre(e.target.value)}
            aria-label="Vigencia de finalización"
          >
            <option value="no_finalizados">No finalizados al período</option>
            <option value="finalizados">Finalizados en el período</option>
            <option value="todos">Todos (activos y finalizados)</option>
          </select>
          <select
            className="form-control"
            style={{ maxWidth: 175 }}
            value={estadoFilter}
            onChange={(e) => setEstadoFilter(e.target.value)}
            aria-label="Estado del objetivo"
          >
            <option value="">Todos los estados</option>
            {objetivoEstados.map((est) => (
              <option key={est} value={est}>{est}</option>
            ))}
          </select>
          <select
            className="form-control"
            style={{ maxWidth: 210 }}
            value={propietarioId}
            onChange={(e) => setPropietarioId(e.target.value)}
            aria-label="Propietario"
          >
            <option value="">Todos los propietarios</option>
            {tecnicos.map((t) => (
              <option key={t.id} value={t.id}>{t.nombre}</option>
            ))}
          </select>
        </div>
      </div>

      {objetivos.length === 0 ? (
        <div className="card" style={{ color: 'var(--text-muted)' }}>
          No hay objetivos que coincidan con los filtros seleccionados.
        </div>
      ) : (
        <div className="grid-2">
          {objetivos.map((obj) => {
            const owners = obj.propietarios?.length
              ? obj.propietarios
              : (obj.usuario_nombre ? [{ id: obj.usuario_id, nombre: obj.usuario_nombre }] : []);
            const novedades = obj.novedades || [];
            const logExpanded = openLogs.has(obj.id);

            return (
              <div key={obj.id} className="card" data-testid={`objetivo-card-${obj.id}`}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginBottom: 6 }}>
                      <span className="badge badge-muted">
                        <Calendar size={11} /> Inicio: {obj.fecha_inicio || `${obj.anio}-${String(obj.mes).padStart(2, '0')}-01`}
                      </span>
                      {obj.fecha_fin && (
                        <span className="badge badge-baja">Finalizado: {obj.fecha_fin}</span>
                      )}
                      <span className="badge badge-media">Peso {obj.peso_porcentaje}%</span>
                    </div>
                    <h3 style={{ margin: '4px 0' }}>{obj.titulo}</h3>
                  </div>

                  {!readOnly && (
                    <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => openEditModal(obj)}
                        title="Editar objetivo"
                        aria-label="Editar objetivo"
                      >
                        <Pencil size={14} />
                      </button>
                      {!obj.fecha_fin ? (
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => openFinishModal(obj)}
                          title="Finalizar objetivo"
                          aria-label="Finalizar objetivo"
                        >
                          <CheckCircle2 size={15} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => handleReopenObjetivo(obj)}
                          title="Reabrir objetivo"
                          aria-label="Reabrir objetivo"
                        >
                          <RotateCcw size={14} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => handleDelete(obj)}
                        title="Eliminar objetivo"
                        aria-label="Eliminar objetivo"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', margin: '8px 0' }}>
                  <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontWeight: 600 }}>Propietarios:</span>
                  {owners.map((p) => (
                    <span key={p.id || p.nombre} className="badge badge-muted" style={{ padding: '2px 8px' }}>
                      <UserAvatar name={p.nombre} size={18} />
                    </span>
                  ))}
                </div>

                {obj.descripcion && (
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.86rem', marginTop: 4 }}>{obj.descripcion}</p>
                )}

                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
                  <div style={{ flex: 1, minWidth: 160 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: 4 }}>
                      <span>Avance</span>
                      <strong>{obj.progreso_porcentaje}%</strong>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="5"
                      disabled={readOnly}
                      value={obj.progreso_porcentaje}
                      onChange={(e) => handleProgressChange(obj, e.target.value)}
                      style={{ width: '100%' }}
                    />
                  </div>
                  <div style={{ minWidth: 150 }}>
                    <div className="form-label" style={{ fontSize: '0.72rem', marginBottom: 2 }}>Estado del objetivo</div>
                    <select
                      className="form-control"
                      style={{ minHeight: 32, padding: '4px 8px', fontSize: '0.8rem' }}
                      disabled={readOnly}
                      value={obj.estado}
                      onChange={(e) => handleEstadoChange(obj, e.target.value)}
                    >
                      {objetivoEstados.map((est) => (
                        <option key={est} value={est}>{est}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10, marginBottom: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                    <strong style={{ fontSize: '0.84rem' }}>
                      Épicas y Tareas asociadas ({obj.vinculadas?.length || 0})
                    </strong>
                    {!readOnly && (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLinkModalObj(obj)}>
                          <Link2 size={13} /> Asociar
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => navigate(`/backlog?new=backlog&objetivo_id=${obj.id}`)}
                        >
                          <PlusCircle size={13} /> Crear Épica / Tarea
                        </button>
                      </div>
                    )}
                  </div>
                  {(obj.vinculadas || []).map((v) => (
                    <div
                      key={v.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                        padding: '6px 8px',
                        borderRadius: 8,
                        background: 'var(--surface-hover)',
                        marginBottom: 4,
                        fontSize: '0.8rem'
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <Link to={`/solicitudes/${v.id}`} style={{ fontWeight: 600 }}>
                          {v.codigo} ({v.nivel_jerarquia}) · {v.titulo}
                        </Link>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 3, flexWrap: 'wrap' }}>
                          <EstadoBadge nombre={v.estado_nombre} color={v.estado_color} />
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            Ejecutor: <UserAvatar name={v.asignado_nombre} size={18} />
                          </span>
                        </div>
                      </div>
                      {!readOnly && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => plannerApi.desvincularObjetivo(obj.id, v.id).then(loadData)}
                        >
                          Quitar
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => toggleLog(obj.id)}
                    >
                      <MessageSquarePlus size={13} /> Log de novedades ({novedades.length})
                    </button>
                  </div>

                  {logExpanded && (
                    <div style={{ marginBottom: 8, maxHeight: 190, overflowY: 'auto' }}>
                      {novedades.length === 0 ? (
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', paddingBottom: 6 }}>
                          Aún no hay anotaciones registradas en este objetivo.
                        </div>
                      ) : (() => {
                        const objAuthorColors = buildAuthorColorMap(novedades);
                        return novedades.map((nov) => {
                          const borderColor = getCommentBorderColor(nov, objAuthorColors);
                          return (
                            <div
                              key={nov.id}
                              className="timeline-item"
                              style={{
                                marginBottom: 6,
                                padding: '8px 10px',
                                ...(borderColor ? { borderLeftColor: borderColor } : {})
                              }}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', marginBottom: 2 }}>
                                <strong>{nov.autor_nombre}</strong>
                                <span style={{ color: 'var(--text-muted)' }}>{nov.creado_en}</span>
                              </div>
                              <div style={{ fontSize: '0.82rem', whiteSpace: 'pre-line' }}>{nov.contenido}</div>
                            </div>
                          );
                        });
                      })()}
                    </div>
                  )}

                  {!readOnly && (
                    <form onSubmit={(e) => handleAddNovedad(e, obj)} style={{ display: 'flex', gap: 6 }}>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="Registrar anotación o progreso del objetivo..."
                        value={novDrafts[obj.id] || ''}
                        onChange={(e) => setNovDrafts((prev) => ({ ...prev, [obj.id]: e.target.value }))}
                      />
                      <button type="submit" className="btn btn-secondary btn-sm">
                        Anotar
                      </button>
                    </form>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        isOpen={formModalOpen}
        onClose={() => setFormModalOpen(false)}
        title={editingObj ? 'Editar Objetivo' : 'Nuevo Objetivo'}
      >
        <form onSubmit={handleSaveObjetivo}>
          <div className="form-field" style={{ marginBottom: 10 }}>
            <label className="form-label">Título del Objetivo *</label>
            <input type="text" className="form-control" value={formTitulo} onChange={(e) => setFormTitulo(e.target.value)} required />
          </div>

          <div className="form-grid" style={{ marginBottom: 10 }}>
            <div className="form-field">
              <label className="form-label">Fecha de inicio *</label>
              <input type="date" className="form-control" value={formFechaInicio} onChange={(e) => setFormFechaInicio(e.target.value)} required />
            </div>
            <div className="form-field">
              <label className="form-label">Estado</label>
              <select className="form-control" value={formEstado} onChange={(e) => setFormEstado(e.target.value)}>
                {objetivoEstados.map((est) => (
                  <option key={est} value={est}>{est}</option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label className="form-label">Peso (%)</label>
              <input type="number" min="1" max="100" className="form-control" value={formPeso} onChange={(e) => setFormPeso(e.target.value)} required />
            </div>
          </div>

          <div className="form-field" style={{ marginBottom: 10 }}>
            <label className="form-label">Propietarios responsables (podés elegir más de uno) *</label>
            <div className="owner-chips-grid">
              {tecnicos.map((t) => {
                const selected = formOwnersIds.includes(Number(t.id));
                return (
                  <button
                    key={t.id}
                    type="button"
                    className={`owner-chip-btn ${selected ? 'selected' : ''}`}
                    onClick={() => toggleOwnerSelection(t.id)}
                  >
                    <UserAvatar name={t.nombre} size={18} />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="form-field">
            <label className="form-label">Descripción / Criterio de éxito</label>
            <textarea className="form-control" value={formDesc} onChange={(e) => setFormDesc(e.target.value)} />
          </div>
          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setFormModalOpen(false)}>Cancelar</button>
            <button type="submit" className="btn btn-primary">{editingObj ? 'Guardar cambios' : 'Crear Objetivo'}</button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(finishModalObj)}
        onClose={() => setFinishModalObj(null)}
        title={`Finalizar objetivo: ${finishModalObj?.titulo || ''}`}
      >
        <form onSubmit={handleConfirmFinish}>
          <div className="form-grid" style={{ marginBottom: 10 }}>
            <div className="form-field">
              <label className="form-label">Fecha de finalización *</label>
              <input
                type="date"
                className="form-control"
                value={finishDate}
                onChange={(e) => setFinishDate(e.target.value)}
                required
              />
            </div>
            <div className="form-field">
              <label className="form-label">Estado final</label>
              <select className="form-control" value={finishEstado} onChange={(e) => setFinishEstado(e.target.value)}>
                {objetivoEstados.map((est) => (
                  <option key={est} value={est}>{est}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setFinishModalObj(null)}>Cancelar</button>
            <button type="submit" className="btn btn-primary">Confirmar finalización</button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={Boolean(linkModalObj)} onClose={() => setLinkModalObj(null)} title={`Vincular Épica/Tarea a: ${linkModalObj?.titulo || ''}`}>
        <form onSubmit={handleVincular}>
          <div className="form-field">
            <label className="form-label">Seleccionar Épica, Tarea o Solicitud</label>
            <select className="form-control" value={linkSolId} onChange={(e) => setLinkSolId(e.target.value)} required>
              <option value="">Seleccionar...</option>
              {solicitudes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.codigo} [{s.nivel_jerarquia}] · {s.titulo}
                </option>
              ))}
            </select>
          </div>
          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setLinkModalObj(null)}>Cancelar</button>
            <button type="submit" className="btn btn-primary">Vincular</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
