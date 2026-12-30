import { useEffect, useMemo, useState, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  Copy,
  Link2,
  Download,
  Send,
  Check,
  X,
  Lock,
  Trash2,
  ArrowLeft,
  CheckCircle2,
  Pencil,
  RotateCcw,
  Info
} from 'lucide-react';
import { plannerApi } from '../services/api';
import { useAuth } from '../config/AuthContext';
import { useDialog } from '../config/DialogContext';
import { EstadoBadge, PriorityBadge, NivelBadge, AprobacionBadge, TeamBadge, ModalidadBadge } from '../components/Badges';
import { PrioritySelect } from '../components/PrioritySelect';
import { SubtareasChecklist } from '../components/SubtareasChecklist';
import { SubtareasListPanel } from '../components/SubtareasListPanel';
import { RelacionesList } from '../components/RelacionesList';
import { AutorizadoresPanel } from '../components/AutorizadoresPanel';
import { AprobarSistemasModal } from '../components/AprobarSistemasModal';
import { ReabrirSolicitudModal } from '../components/ReabrirSolicitudModal';
import { AttachmentUploader } from '../components/AttachmentUploader';
import { Modal } from '../components/Modal';
import { RichTextContent } from '../components/RichTextContent';
import { RichTextEditor } from '../components/RichTextEditor';
import { hasRichContent, stripHtmlToText } from '../utils/richHtml';
import { uploadAndReplaceInlineImagesForNovedad } from '../utils/clipboardImage';
import { uploadFilesSequentially, formatUploadError } from '../utils/attachmentUpload';
import { formatHumanDateTime } from '../utils/dates';
import { confirmAndDeleteSolicitud } from '../utils/deleteSolicitudFlow';
import { beginLoading, updateLoading, endLoading } from '../services/loadingTracker';
import { buildAuthorColorMap, getCommentBorderColor } from '../utils/authorColors';
import {
  NOVEDAD_TIPO_EVENT,
  getStoredSystemsNovedadTipo,
  saveStoredSystemsNovedadTipo,
  confirmPublicNovedadIfNeeded
} from '../utils/novedadTipoPrefs';

export function SolicitudDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, isSystemsTeam, isGerencia, isLeader, refreshProfile } = useAuth();
  const { showAlert, showConfirm, showPrompt } = useDialog();

  const [sol, setSol] = useState(null);
  const [catalogos, setCatalogos] = useState(null);
  const [allSolicitudes, setAllSolicitudes] = useState([]);
  const [loading, setLoading] = useState(true);

  // Novedad form
  const [tipoNovedad, setTipoNovedad] = useState(() =>
    isSystemsTeam ? getStoredSystemsNovedadTipo('respuesta_sistemas') : 'mensaje_usuario'
  );
  const [contenidoNov, setContenidoNov] = useState('');
  const [inlineImagesNov, setInlineImagesNov] = useState([]);
  const [horasNov, setHorasNov] = useState('0');
  const [urlNov, setUrlNov] = useState('');
  const [extEmailsNov, setExtEmailsNov] = useState('');
  const [filesNov, setFilesNov] = useState([]);

  // Relación modal
  const [relModalOpen, setRelModalOpen] = useState(false);
  const [relDestinoId, setRelDestinoId] = useState('');
  const [relTipo, setRelTipo] = useState('bloquea');

  // Gestión Sistemas
  const [prioSistemas, setPrioSistemas] = useState('');
  const [justifPrio, setJustifPrio] = useState('');
  const [asignadoId, setAsignadoId] = useState('');
  const [sprintId, setSprintId] = useState('');
  const [epicaId, setEpicaId] = useState('');
  const [epicasList, setEpicasList] = useState([]);
  const [equipoDestino, setEquipoDestino] = useState('sin_clasificar');
  const [modalidad, setModalidad] = useState('');
  const [triageOpen, setTriageOpen] = useState(false);
  const [reabrirOpen, setReabrirOpen] = useState(false);

  // Edición de comentarios (<= 6hs)
  const [editingNovId, setEditingNovId] = useState(null);
  const [editingNovText, setEditingNovText] = useState('');
  const [editingNovInlineImages, setEditingNovInlineImages] = useState([]);
  const [savingNovEdit, setSavingNovEdit] = useState(false);

  const authorColorMap = useMemo(() => buildAuthorColorMap(sol?.novedades || []), [sol?.novedades]);

  const loadDetail = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const [detail, cats] = await Promise.all([
        plannerApi.getSolicitud(id),
        plannerApi.getCatalogos()
      ]);
      setSol(detail);
      setCatalogos(cats);
      setPrioSistemas(detail.prioridad_sistemas || '');
      setJustifPrio(detail.justificacion_prioridad || '');
      setAsignadoId(detail.asignado_a_id ? String(detail.asignado_a_id) : '');
      setSprintId(detail.sprint_id ? String(detail.sprint_id) : '');
      setEpicaId(detail.epica_id ? String(detail.epica_id) : '');
      setEquipoDestino(detail.equipo_sistemas || 'sin_clasificar');
      setModalidad(detail.modalidad || '');

      if (isSystemsTeam) {
        const list = await plannerApi.listSolicitudes({ incluir_novedades: '0' });
        setAllSolicitudes(list.filter((item) => item.id !== detail.id));
        setEpicasList(list.filter((item) => item.nivel_jerarquia === 'epica' && item.id !== detail.id));
      }
    } catch (err) {
      await showAlert({
        title: 'Error',
        message: err?.response?.data?.error || 'No se pudo cargar la solicitud.',
        variant: 'error'
      });
      navigate('/portal');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [id, isSystemsTeam, navigate, showAlert]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    if (!isSystemsTeam) {
      setTipoNovedad('mensaje_usuario');
      return undefined;
    }
    setTipoNovedad(getStoredSystemsNovedadTipo('respuesta_sistemas'));
    const onTipoChanged = (e) => {
      if (e?.detail) setTipoNovedad(e.detail);
    };
    window.addEventListener(NOVEDAD_TIPO_EVENT, onTipoChanged);
    return () => window.removeEventListener(NOVEDAD_TIPO_EVENT, onTipoChanged);
  }, [isSystemsTeam]);

  const handleEstadoChange = async (nuevoEstadoId) => {
    try {
      await plannerApi.updateSolicitud(sol.id, { estado_id: Number(nuevoEstadoId) });
      await loadDetail();
    } catch (err) {
      await showAlert({ title: 'Transición bloqueada', message: err?.response?.data?.error || err.message, variant: 'warning' });
    }
  };

  const handleSaveGestion = async () => {
    try {
      const updated = await plannerApi.updateSolicitud(sol.id, {
        equipo_sistemas: equipoDestino,
        modalidad: modalidad || null,
        prioridad_sistemas: prioSistemas || null,
        justificacion_prioridad: justifPrio || null,
        asignado_a_id: asignadoId ? Number(asignadoId) : null,
        sprint_id: sprintId ? Number(sprintId) : null,
        ...(sol.nivel_jerarquia === 'tarea' ? { epica_id: epicaId ? Number(epicaId) : null } : {})
      });
      if (updated) {
        setSol((prev) => (prev ? { ...prev, ...updated } : updated));
        setEquipoDestino(updated.equipo_sistemas || 'sin_clasificar');
        setModalidad(updated.modalidad || '');
        setAsignadoId(updated.asignado_a_id ? String(updated.asignado_a_id) : '');
        setSprintId(updated.sprint_id ? String(updated.sprint_id) : '');
        setEpicaId(updated.epica_id ? String(updated.epica_id) : '');
      }
      await showAlert({ title: 'Guardado', message: 'Gestión actualizada correctamente.', variant: 'success' });
      try {
        await loadDetail({ silent: true });
      } catch {
        // Conservar estado actualizado si ya no pertenece al equipo del usuario
      }
    } catch (err) {
      await showAlert({ title: 'Error', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const handleUnlinkEpicFromTask = async () => {
    const ok = await showConfirm({
      title: 'Desasociar épica',
      message: `¿Seguro que deseás desasociar ${sol.codigo} de la épica ${sol.epica_codigo || ''}?`,
      confirmText: 'Desasociar'
    });
    if (!ok) return;
    try {
      await plannerApi.updateSolicitud(sol.id, { epica_id: null });
      await loadDetail({ silent: true });
    } catch (err) {
      await showAlert({ title: 'Error', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const handleUnlinkTaskFromEpic = async (task) => {
    const ok = await showConfirm({
      title: 'Desasociar tarea',
      message: `¿Seguro que deseás desasociar la tarea ${task.codigo} · "${task.titulo}" de esta épica?`,
      confirmText: 'Desasociar'
    });
    if (!ok) return;
    try {
      await plannerApi.updateSolicitud(task.id, { epica_id: null });
      await loadDetail({ silent: true });
    } catch (err) {
      await showAlert({ title: 'Error', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const handleSaveNovEdit = async (novId) => {
    const hasText = hasRichContent(editingNovText);
    const hasImgs = editingNovInlineImages.length > 0 && /data-inline-key="/i.test(editingNovText);
    if (!hasText && !hasImgs) return;
    setSavingNovEdit(true);
    const loaderId = beginLoading('Actualizando comentario...', { immediate: true });
    try {
      const initial = stripHtmlToText(editingNovText).length > 0 ? editingNovText.trim() : '<p>Captura adjunta.</p>';
      await plannerApi.updateNovedad(sol.id, novId, { contenido: initial });
      if (hasImgs) {
        updateLoading(loaderId, { message: 'Subiendo capturas...' });
        await uploadAndReplaceInlineImagesForNovedad({
          solicitudId: sol.id,
          novedadId: novId,
          html: editingNovText,
          inlineImages: editingNovInlineImages,
          api: plannerApi
        });
      }
      setEditingNovId(null);
      setEditingNovText('');
      setEditingNovInlineImages([]);
      endLoading(loaderId);
      await loadDetail({ silent: true });
    } catch (err) {
      endLoading(loaderId);
      await showAlert({ title: 'No se pudo editar', message: err?.response?.data?.error || err.message, variant: 'warning' });
    } finally {
      endLoading(loaderId);
      setSavingNovEdit(false);
    }
  };

  const canEditNov = (nov) => {
    if (!nov || !user?.id) return false;
    if (['sistema', 'cambio_estado', 'aprobacion'].includes(nov.tipo_novedad)) return false;
    if (Number(nov.autor_id) !== Number(user.id)) return false;
    return Date.now() - new Date(nov.creado_en).getTime() <= 6 * 60 * 60 * 1000;
  };

  const handleClonar = async () => {
    const ok = await showConfirm({
      title: `Clonar ${sol.codigo}`,
      message: 'Se creará una nueva solicitud clonada con los mismos datos y una relación "clonada_de". ¿Continuar?'
    });
    if (!ok) return;
    try {
      const cloned = await plannerApi.clonarSolicitud(sol.id, { incluir_subtareas: true });
      navigate(`/solicitudes/${cloned.id}`);
    } catch (err) {
      await showAlert({ title: 'Error', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const handleAddNovedad = async (e) => {
    e.preventDefault();
    const hasText = stripHtmlToText(contenidoNov).length > 0 || /<table\b/i.test(contenidoNov);
    const hasImgs = inlineImagesNov.length > 0 && /data-inline-key="/i.test(contenidoNov);
    if (!hasText && !hasImgs && filesNov.length === 0) {
      await showAlert({ title: 'Contenido requerido', message: 'Escribí la novedad, pegá una captura o adjuntá un archivo.', variant: 'warning' });
      return;
    }

    const confirmed = await confirmPublicNovedadIfNeeded({
      isSystemsTeam,
      tipoNovedad,
      showConfirm
    });
    if (!confirmed) return;

    const loaderId = beginLoading('Enviando comentario...', { immediate: true });
    try {
      const extList = isSystemsTeam
        ? extEmailsNov.split(/[,;\s]+/).map((s) => s.trim().toLowerCase()).filter((s) => s.includes('@'))
        : [];
      const initialContent = hasText
        ? contenidoNov.trim()
        : hasImgs
          ? '<p>Captura adjunta.</p>'
          : `(Archivo adjunto: ${filesNov.map((f) => f.name).join(', ')})`;
      const { novedad } = await plannerApi.addNovedad(sol.id, {
        tipo_novedad: tipoNovedad,
        visibilidad: tipoNovedad === 'nota_interna' ? 'interna' : 'publica',
        contenido: initialContent,
        horas_hombre: Number(horasNov || 0),
        url_referencia: urlNov || null,
        ...(extList.length > 0 ? { destinatarios_externos: extList } : {})
      });

      if (hasImgs && novedad?.id) {
        updateLoading(loaderId, { message: 'Subiendo capturas de pantalla...' });
        await uploadAndReplaceInlineImagesForNovedad({
          solicitudId: sol.id,
          novedadId: novedad.id,
          html: contenidoNov,
          inlineImages: inlineImagesNov,
          api: plannerApi
        });
      }

      if (filesNov.length > 0 && novedad?.id) {
        await uploadFilesSequentially({
          solicitudId: sol.id,
          files: filesNov,
          novedadId: novedad.id,
          api: plannerApi,
          onStatus: (message) => updateLoading(loaderId, { message })
        });
      }

      setContenidoNov('');
      setInlineImagesNov([]);
      setHorasNov('0');
      setUrlNov('');
      setExtEmailsNov('');
      setFilesNov([]);
      endLoading(loaderId);
      await loadDetail();
    } catch (err) {
      endLoading(loaderId);
      await showAlert({ title: 'Error al registrar novedad', message: formatUploadError(err), variant: 'error' });
    } finally {
      endLoading(loaderId);
    }
  };

  const handleDownload = async (adj) => {
    try {
      const res = await plannerApi.downloadAdjunto(adj.id);
      const url = URL.createObjectURL(res.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = adj.nombre_original;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      await showAlert({ title: 'Error', message: 'No se pudo descargar el adjunto.', variant: 'error' });
    }
  };

  const handleAddRelacion = async (e) => {
    e.preventDefault();
    try {
      await plannerApi.addRelacion(sol.id, {
        solicitud_destino_id: Number(relDestinoId),
        tipo_relacion: relTipo
      });
      setRelModalOpen(false);
      setRelDestinoId('');
      await loadDetail();
    } catch (err) {
      await showAlert({ title: 'Error', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const handleAprobar = async (aprobar) => {
    const comentario = await showPrompt({
      title: aprobar ? `Aprobar ${sol.codigo}` : `Rechazar ${sol.codigo}`,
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
    if (aprobar) await plannerApi.aprobarSolicitud(sol.id, comentario);
    else await plannerApi.rechazarSolicitud(sol.id, comentario);
    await Promise.all([loadDetail(), refreshProfile?.()]);
  };

  const handleCopyTrackingLink = async () => {
    const url = `${window.location.origin}/tracking/${sol.id}`;
    try {
      await navigator.clipboard.writeText(url);
      await showAlert({ title: 'Enlace copiado', message: `Enlace directo de tracking:\n${url}`, variant: 'success' });
    } catch {
      await showAlert({ title: 'Enlace directo', message: url, variant: 'info' });
    }
  };

  if (loading || !sol) return <div className="card">Cargando solicitud...</div>;

  const isAgileItem = ['tarea', 'epica', 'subtarea'].includes(sol.nivel_jerarquia);
  const backPath = isAgileItem ? '/backlog' : '/portal';
  const backLabel = isAgileItem ? 'Volver a Backlog y Sprints' : 'Volver a Solicitudes';
  const canTriaje =
    isSystemsTeam &&
    sol.nivel_jerarquia === 'solicitud' &&
    !sol.estado_es_final &&
    ['NUEVA', 'PEND_APROBACION'].includes(sol.estado_codigo);
  const myDecidedAutorizador = (sol.autorizadores || []).find(
    (a) => Number(a.usuario_id) === Number(user?.id) && a.estado !== 'pendiente'
  );
  const externalAlreadyDecided = Boolean(
    !isSystemsTeam &&
    ['aprobada', 'rechazada'].includes(sol.estado_aprobacion) &&
    (isLeader || isGerencia || Number(sol.aprobado_por_id) === Number(user?.id) || Boolean(myDecidedAutorizador))
  );
  const decidedStateLabel =
    (myDecidedAutorizador?.estado || sol.estado_aprobacion) === 'aprobada' ? 'Aprobada' : 'Rechazada';

  const handleAlreadyDecidedAlert = async () => {
    await showAlert({
      title: 'Estado ya determinado',
      message: `Ya determinaste un estado (${decidedStateLabel}) para esta solicitud. Si necesitás cambiar tu decisión, comunicate con el equipo de Sistemas para reabrir el caso.`,
      variant: 'info'
    });
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <Link to={backPath} className="btn btn-secondary btn-sm" style={{ marginBottom: 8 }} data-testid="detail-back-link">
            <ArrowLeft size={14} /> {backLabel}
          </Link>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h1 className="page-title">{sol.codigo} · {sol.titulo}</h1>
            <TeamBadge equipo={sol.equipo_sistemas} />
            <ModalidadBadge modalidad={sol.modalidad} />
            <NivelBadge nivel={sol.nivel_jerarquia} />
            <EstadoBadge nombre={sol.estado_nombre} color={sol.estado_color} />
            <PriorityBadge value={sol.prioridad_usuario} prefix="Solicitante" />
            <AprobacionBadge estado={sol.estado_aprobacion} />
            {sol.nivel_jerarquia === 'subtarea' && sol.padre_codigo && (
              <Link
                to={`/solicitudes/${sol.padre_id}`}
                className="kanban-parent-chip"
                style={{ textDecoration: 'none' }}
                data-testid="detail-parent-badge"
              >
                Tarea padre: {sol.padre_codigo}{sol.padre_titulo ? ` · ${sol.padre_titulo}` : ''}
              </Link>
            )}
            {sol.nivel_jerarquia === 'tarea' && sol.epica_codigo && (
              <span className="epic-tag-badge epic-tag-wrap" data-testid="detail-epic-badge">
                <Link to={`/solicitudes/${sol.epica_id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
                  Épica: {sol.epica_codigo}{sol.epica_titulo ? ` · ${sol.epica_titulo}` : ''}
                </Link>
                {isSystemsTeam && (
                  <button
                    type="button"
                    className="epic-tag-remove"
                    title="Desasociar épica"
                    aria-label="Desasociar épica"
                    onClick={handleUnlinkEpicFromTask}
                  >
                    <X size={12} />
                  </button>
                )}
              </span>
            )}
          </div>
          <p className="page-subtitle">
            Solicitante: {sol.solicitante_nombre} · Área: {sol.area_nombre || 'Sin área'} · Horas acumuladas: <strong>{sol.horas_registradas} hs</strong>
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {canTriaje && (
            <>
              <button
                type="button"
                className="btn btn-success btn-sm"
                data-testid="detail-btn-aprobar"
                onClick={() => setTriageOpen(true)}
              >
                <CheckCircle2 size={15} /> Aprobar
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                data-testid="detail-btn-rechazar"
                onClick={() => handleAprobar(false)}
              >
                <X size={15} /> Rechazar
              </button>
            </>
          )}
          {isSystemsTeam && (sol.estado_aprobacion === 'rechazada' || sol.estado_codigo === 'RECHAZADA') && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              data-testid="btn-reabrir-solicitud"
              onClick={() => setReabrirOpen(true)}
            >
              <RotateCcw size={15} /> Reabrir solicitud
            </button>
          )}
          {sol.estado_aprobacion === 'pendiente' && !canTriaje && (isLeader || isGerencia) && (
            <button type="button" className="btn btn-success btn-sm" onClick={() => handleAprobar(true)}>
              <Check size={15} /> Aprobar
            </button>
          )}
          {sol.estado_aprobacion === 'pendiente' && !canTriaje && (isLeader || isSystemsTeam || isGerencia) && (
            <button type="button" className="btn btn-danger btn-sm" onClick={() => handleAprobar(false)}>
              <X size={15} /> Rechazar
            </button>
          )}
          {externalAlreadyDecided && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              data-testid="btn-estado-ya-decidido"
              onClick={handleAlreadyDecidedAlert}
            >
              <Info size={15} /> Cambiar estado
            </button>
          )}
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopyTrackingLink}>
            <Link2 size={15} /> Copiar enlace tracking
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleClonar}>
            <Copy size={15} /> Clonar
          </button>
          {isSystemsTeam && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRelModalOpen(true)}>
              <Link2 size={15} /> Relacionar / Bloqueos
            </button>
          )}
          {isSystemsTeam && ['epica', 'tarea', 'subtarea'].includes(sol.nivel_jerarquia) && (
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={async () => {
                const deleted = await confirmAndDeleteSolicitud({ id: sol.id, showAlert, showConfirm });
                if (deleted) navigate('/backlog');
              }}
            >
              <Trash2 size={15} /> Eliminar
            </button>
          )}
        </div>
      </div>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        {externalAlreadyDecided && (
          <div className="alert-box alert-info" style={{ gridColumn: '1 / -1' }} data-testid="banner-estado-ya-decidido">
            <Info size={18} />
            <span>
              Ya determinaste un estado (<strong>{decidedStateLabel}</strong>) para esta solicitud. Si necesitás cambiar tu decisión, comunicate con el equipo de Sistemas para reabrir el caso.
            </span>
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Detalle de la Solicitud</h3>
            <div style={{ marginTop: 0 }}>
              <RichTextContent text={sol.descripcion} />
            </div>
            {sol.solucion_propuesta && (
              <div style={{ marginTop: 12, padding: 12, borderRadius: 12, background: 'var(--surface-hover)' }}>
                <strong>Solución propuesta:</strong>
                <div style={{ marginTop: 4 }}>{sol.solucion_propuesta}</div>
              </div>
            )}

            {sol.datos_dinamicos_json && Object.keys(sol.datos_dinamicos_json).length > 0 && (
              <div style={{ marginTop: 14 }}>
                <strong style={{ fontSize: '0.86rem' }}>Datos específicos:</strong>
                <div className="form-grid" style={{ marginTop: 8 }}>
                  {Object.entries(sol.datos_dinamicos_json).map(([k, v]) => (
                    <div key={k} style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--surface-hover)', fontSize: '0.84rem' }}>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{k.replace(/_/g, ' ')}</div>
                      <strong>{String(v)}</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
              <PriorityBadge value={sol.prioridad_usuario} prefix="Prioridad solicitante" />
              <PriorityBadge value={sol.prioridad_sistemas} prefix="Prioridad de gestión" />
            </div>
            {sol.justificacion_prioridad && (
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: 0 }}>
                Justificación de prioridad: {sol.justificacion_prioridad}
              </p>
            )}
          </div>

          {isSystemsTeam && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Gestión & Workflow</h3>
              <div style={{ marginBottom: 12 }}>
                <div className="form-label" style={{ marginBottom: 6 }}>Mover estado en Workflow:</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {(sol.transiciones_permitidas || []).map((est) => (
                    <button
                      key={est.id}
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleEstadoChange(est.id)}
                    >
                      Pasar a {est.nombre}
                    </button>
                  ))}
                </div>
              </div>

              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label">Equipo destino</label>
                  <select className="form-control" value={equipoDestino} onChange={(e) => setEquipoDestino(e.target.value)}>
                    <option value="sin_clasificar">Sin clasificar</option>
                    <option value="software">Software y Consultoría (Desarrollo)</option>
                    <option value="hardware">Hardware, Redes e Infraestructura (Técnico)</option>
                  </select>
                </div>
                <div className="form-field">
                  <label className="form-label">Clasificación</label>
                  <select className="form-control" value={modalidad} onChange={(e) => setModalidad(e.target.value)}>
                    <option value="">Sin definir</option>
                    <option value="soporte">Soporte / Ayuda</option>
                    <option value="proyecto">Proyecto nuevo</option>
                  </select>
                </div>
                <div className="form-field">
                  <label className="form-label">Prioridad de gestión</label>
                  <PrioritySelect
                    ariaLabel="Prioridad de gestión"
                    allowEmpty
                    value={prioSistemas}
                    onChange={setPrioSistemas}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">Asignado a</label>
                  <select className="form-control" value={asignadoId} onChange={(e) => setAsignadoId(e.target.value)}>
                    <option value="">Sin asignar</option>
                    {(catalogos?.tecnicos || []).map((t) => (
                      <option key={t.id} value={t.id}>{t.nombre}</option>
                    ))}
                  </select>
                </div>
                <div className="form-field">
                  <label className="form-label">Sprint</label>
                  <select className="form-control" value={sprintId} onChange={(e) => setSprintId(e.target.value)}>
                    <option value="">Backlog (sin Sprint)</option>
                    {(catalogos?.sprints || []).map((sp) => (
                      <option key={sp.id} value={sp.id}>{sp.nombre}</option>
                    ))}
                  </select>
                </div>
                {sol.nivel_jerarquia === 'tarea' && (
                  <div className="form-field">
                    <label className="form-label">Épica asociada</label>
                    <select className="form-control" value={epicaId} onChange={(e) => setEpicaId(e.target.value)}>
                      <option value="">Sin épica</option>
                      {epicasList.map((ep) => (
                        <option key={ep.id} value={ep.id}>{ep.codigo} · {ep.titulo}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              <div className="form-field" style={{ marginTop: 10 }}>
                <label className="form-label">Justificación de prioridad / impacto objetivos</label>
                <input
                  type="text"
                  className="form-control"
                  value={justifPrio}
                  onChange={(e) => setJustifPrio(e.target.value)}
                  placeholder="Ej: Impacta objetivo Q1 2027 de Planta"
                />
              </div>
              <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={handleSaveGestion}>
                  Guardar gestión
                </button>
              </div>
            </div>
          )}

          {sol.nivel_jerarquia === 'solicitud' && (
            <div className="card">
              <AutorizadoresPanel
                solicitud={sol}
                catalogos={catalogos}
                canEdit={isSystemsTeam}
                onUpdated={(updatedSol) => {
                  if (updatedSol) setSol(updatedSol);
                  loadDetail({ silent: true });
                }}
              />
            </div>
          )}

          {(sol.nivel_jerarquia === 'tarea' || sol.nivel_jerarquia === 'subtarea') && (
            <div className="card">
              <SubtareasChecklist
                parentSolicitud={sol}
                canEdit={isSystemsTeam}
                onChanged={() => loadDetail({ silent: true })}
              />
            </div>
          )}

          {sol.nivel_jerarquia === 'tarea' && (
            <div className="card">
              <SubtareasListPanel
                parentSolicitud={sol}
                catalogos={catalogos}
                canEdit={isSystemsTeam}
                onChanged={() => loadDetail({ silent: true })}
              />
            </div>
          )}

          {(sol.relaciones?.length > 0 || (sol.nivel_jerarquia !== 'tarea' && sol.subtareas?.length > 0) || sol.adjuntos?.length > 0) && (
            <div className="card">
              {sol.relaciones?.length > 0 && (
                <div style={{ marginBottom: 14 }}>
                  <h4 style={{ marginTop: 0, marginBottom: 8 }}>Relaciones y Bloqueos</h4>
                  <RelacionesList
                    relaciones={sol.relaciones}
                    isSystemsTeam={isSystemsTeam}
                    canEdit={isSystemsTeam}
                    onDelete={(rel) => plannerApi.deleteRelacion(sol.id, rel.id).then(loadDetail)}
                  />
                </div>
              )}

              {sol.nivel_jerarquia !== 'tarea' && sol.subtareas?.length > 0 && (
                <div style={{ marginBottom: 14 }}>
                  <h4 style={{ marginTop: 0, marginBottom: 8 }}>Tareas asociadas</h4>
                  {sol.subtareas.map((sub) => (
                    <div key={sub.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '6px 10px', borderRadius: 10, background: 'var(--surface-hover)', marginBottom: 6 }}>
                      <Link to={`/solicitudes/${sub.id}`} style={{ fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {sub.codigo} · {sub.titulo}
                      </Link>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                        <EstadoBadge nombre={sub.estado_nombre} color={sub.estado_color} />
                        {isSystemsTeam && sol.nivel_jerarquia === 'epica' && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ padding: '2px 8px', fontSize: '0.74rem' }}
                            title="Desasociar tarea de esta épica"
                            data-testid={`unlink-task-${sub.id}`}
                            onClick={() => handleUnlinkTaskFromEpic(sub)}
                          >
                            <X size={12} /> Desasociar
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {sol.adjuntos?.some((a) => !a.es_inline) && (
                <div>
                  <h4 style={{ marginTop: 0, marginBottom: 8 }}>Archivos Adjuntos</h4>
                  {sol.adjuntos.filter((a) => !a.es_inline).map((adj) => (
                    <div key={adj.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px', borderRadius: 10, background: 'var(--surface-hover)', marginBottom: 6 }}>
                      <span>{adj.nombre_original} ({Math.max(1, Math.round(adj.tamano_bytes / 1024))} KB)</span>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleDownload(adj)}>
                        <Download size={14} /> Descargar
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0 }}>Línea de Tiempo de Novedades</h3>
          {(sol.novedades || []).length === 0 ? (
            <p style={{ color: 'var(--text-muted)' }}>Aún no hay novedades registradas.</p>
          ) : (
            <div style={{ marginBottom: 18 }}>
              {sol.novedades.map((nov) => {
                const borderColor = getCommentBorderColor(nov, authorColorMap);
                return (
                  <div
                    key={nov.id}
                    className={`timeline-item ${nov.visibilidad === 'interna' ? 'internal' : ''}`}
                    style={borderColor ? { borderLeftColor: borderColor } : undefined}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                      <span style={{ fontWeight: 700, fontSize: '0.84rem' }}>
                        {nov.autor_nombre} · {nov.tipo_novedad.replace(/_/g, ' ')}
                      </span>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        {nov.visibilidad === 'interna' && (
                          <span className="badge badge-alta"><Lock size={11} /> Privada IT</span>
                        )}
                        {Number(nov.horas_hombre) > 0 && (
                          <span className="badge badge-muted">{nov.horas_hombre} hs</span>
                        )}
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          {formatHumanDateTime(nov.creado_en)}
                          {nov.actualizado_en && new Date(nov.actualizado_en).getTime() - new Date(nov.creado_en).getTime() > 1500 && (
                            <span className="comment-edited-tag">(editado)</span>
                          )}
                        </span>
                        {canEditNov(nov) && editingNovId !== nov.id && (
                          <button
                            type="button"
                            className="comment-edit-btn"
                            onClick={() => {
                              setEditingNovId(nov.id);
                              setEditingNovText(nov.contenido || '');
                            }}
                            title="Editar comentario (hasta 6 hs)"
                          >
                            <Pencil size={11} /> Editar
                          </button>
                        )}
                      </div>
                    </div>
                    {editingNovId === nov.id ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
                        <RichTextEditor
                          id={`detail-edit-nov-${nov.id}`}
                          compact
                          enableImagePaste
                          minHeight={90}
                          ariaLabel="Editar novedad"
                          value={editingNovText}
                          onChange={setEditingNovText}
                          onInlineImagesChange={setEditingNovInlineImages}
                          onCtrlEnter={() => handleSaveNovEdit(nov.id)}
                        />
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setEditingNovId(null); setEditingNovInlineImages([]); }}>Cancelar</button>
                          <button type="button" className="btn btn-primary btn-sm" disabled={savingNovEdit || !hasRichContent(editingNovText)} onClick={() => handleSaveNovEdit(nov.id)}>
                            {savingNovEdit ? 'Guardando...' : 'Guardar'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div style={{ fontSize: '0.88rem' }}><RichTextContent text={nov.contenido} /></div>
                    )}
                    {(nov.adjuntos || []).some((a) => !a.es_inline) && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                        {nov.adjuntos.filter((a) => !a.es_inline).map((adj) => (
                          <button key={adj.id} type="button" className="comment-attachment-chip" onClick={() => handleDownload(adj)}>
                            <Download size={12} /> {adj.nombre_original}
                          </button>
                        ))}
                      </div>
                    )}
                    {nov.url_referencia && (
                      <div style={{ marginTop: 4, fontSize: '0.8rem' }}>
                        <a href={nov.url_referencia} target="_blank" rel="noreferrer" style={{ color: '#2563eb' }}>
                          {nov.url_referencia}
                        </a>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <form onSubmit={handleAddNovedad} style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
            <h4 style={{ marginTop: 0 }}>Registrar nueva novedad</h4>
            <div className="form-grid" style={{ marginBottom: 10 }}>
              <div className="form-field">
                <label className="form-label">Tipo de novedad</label>
                <select
                  className="form-control"
                  value={tipoNovedad}
                  onChange={(e) => {
                    const val = e.target.value;
                    setTipoNovedad(val);
                    if (isSystemsTeam) saveStoredSystemsNovedadTipo(val);
                  }}
                >
                  {isSystemsTeam ? (
                    <>
                      <option value="respuesta_sistemas">Respuesta (notifica)</option>
                      <option value="avance">Avance (notifica)</option>
                      <option value="nota_interna">Nota privada</option>
                    </>
                  ) : (
                    <option value="mensaje_usuario">Mensaje / Consulta del solicitante</option>
                  )}
                </select>
              </div>
              {isSystemsTeam && (
                <div className="form-field">
                  <label className="form-label">Horas hombre (HH)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    className="form-control"
                    value={horasNov}
                    onChange={(e) => setHorasNov(e.target.value)}
                  />
                </div>
              )}
            </div>
            <div className="form-field" style={{ marginBottom: 10 }}>
              <RichTextEditor
                id="detail-novedad-editor"
                compact
                enableImagePaste
                minHeight={120}
                ariaLabel="Registrar nueva novedad"
                value={contenidoNov}
                onChange={setContenidoNov}
                onInlineImagesChange={setInlineImagesNov}
                placeholder="Escribí la respuesta, avance o nota interna, o pegá una captura (Ctrl+V)..."
                onCtrlEnter={() => handleAddNovedad({ preventDefault: () => { } })}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 10 }}>
              <input
                type="url"
                className="form-control"
                value={urlNov}
                onChange={(e) => setUrlNov(e.target.value)}
                placeholder="URL de referencia opcional (https://...)"
              />
            </div>
            {isSystemsTeam && (
              <div className="form-field" style={{ marginBottom: 10 }}>
                <label className="form-label" htmlFor="nov-ext-emails">Notificar a emails externos (opcional, separados por coma)</label>
                <input
                  id="nov-ext-emails"
                  type="text"
                  className="form-control"
                  value={extEmailsNov}
                  onChange={(e) => setExtEmailsNov(e.target.value)}
                  placeholder="proveedor@externo.com, contacto@empresa.com"
                />
                <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                  El correo sale con [{sol.codigo}] en el asunto; si responden, la respuesta se agrega automáticamente al hilo.
                </span>
              </div>
            )}
            <div style={{ marginBottom: 12 }}>
              <AttachmentUploader files={filesNov} onChange={setFilesNov} />
            </div>
            <button type="submit" className="btn btn-primary">
              <Send size={15} /> Guardar Novedad
            </button>
          </form>
        </div>
      </div>

      <Modal isOpen={relModalOpen} onClose={() => setRelModalOpen(false)} title={`Relacionar ${sol.codigo}`}>
        <form onSubmit={handleAddRelacion}>
          <div className="form-field" style={{ marginBottom: 12 }}>
            <label className="form-label">Tipo de relación</label>
            <select className="form-control" value={relTipo} onChange={(e) => setRelTipo(e.target.value)}>
              <option value="bloquea">Esta solicitud BLOQUEA a...</option>
              <option value="es_bloqueada_por">Esta solicitud ES BLOQUEADA POR...</option>
              <option value="depende_de">Depende de</option>
              <option value="relacionada_con">Relacionada con</option>
              <option value="duplica">Duplica a</option>
            </select>
          </div>
          <div className="form-field">
            <label className="form-label">Solicitud destino</label>
            <select className="form-control" value={relDestinoId} onChange={(e) => setRelDestinoId(e.target.value)} required>
              <option value="">Seleccionar...</option>
              {allSolicitudes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.codigo} · {item.titulo}
                </option>
              ))}
            </select>
          </div>
          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setRelModalOpen(false)}>Cancelar</button>
            <button type="submit" className="btn btn-primary">Vincular</button>
          </div>
        </form>
      </Modal>

      <AprobarSistemasModal
        solicitud={triageOpen ? sol : null}
        catalogos={catalogos}
        onClose={() => setTriageOpen(false)}
        onApproved={async () => {
          setTriageOpen(false);
          await Promise.all([loadDetail(), refreshProfile?.()]);
        }}
      />

      <ReabrirSolicitudModal
        solicitud={sol}
        isOpen={reabrirOpen}
        onClose={() => setReabrirOpen(false)}
        onReopened={async () => {
          await Promise.all([loadDetail(), refreshProfile?.()]);
        }}
      />
    </div>
  );
}
