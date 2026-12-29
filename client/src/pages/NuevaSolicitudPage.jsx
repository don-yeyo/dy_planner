import { useEffect, useState, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Send,
  Info,
  Target
} from 'lucide-react';
import { plannerApi } from '../services/api';
import { useAuth } from '../config/AuthContext';
import { useDialog } from '../config/DialogContext';
import { SmartDynamicFields } from '../components/SmartDynamicFields';
import { AttachmentUploader } from '../components/AttachmentUploader';
import { PrioritySelect } from '../components/PrioritySelect';
import { RichTextEditor } from '../components/RichTextEditor';
import { stripHtmlToText } from '../utils/richHtml';
import { uploadAndReplaceInlineImages } from '../utils/clipboardImage';
import { uploadFilesSequentially, formatUploadError } from '../utils/attachmentUpload';
import { beginLoading, updateLoading, endLoading } from '../services/loadingTracker';

const NON_REQUEST_TIPO_CODES = new Set(['SUBTAREA', 'TAREA', 'EPICA']);

function SolicitudSimpleWizard({ catalogos, navigate, showAlert }) {
  const [prioridad, setPrioridad] = useState('media');
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [inlineImages, setInlineImages] = useState([]);
  const [files, setFiles] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const hasText = stripHtmlToText(descripcion).length >= 5;
    const hasImages = inlineImages.length > 0 && /data-inline-key="/i.test(descripcion);
    if (!hasText && !hasImages) {
      await showAlert({
        title: 'Descripción requerida',
        message: 'Por favor detallá tu necesidad con al menos 5 caracteres o pegá una captura de pantalla.',
        variant: 'warning'
      });
      return;
    }
    const defaultTipo = (catalogos?.tipos_solicitud || []).find((t) => !NON_REQUEST_TIPO_CODES.has(t.codigo));
    setSubmitting(true);
    const loaderId = beginLoading('Enviando solicitud...', { immediate: true });
    try {
      const initialDesc = hasText ? descripcion.trim() : '<p>Ver capturas adjuntas.</p>';
      const { solicitud } = await plannerApi.createSolicitud({
        titulo: titulo.trim(),
        descripcion: initialDesc,
        nivel_jerarquia: 'solicitud',
        ...(defaultTipo ? { tipo_solicitud_id: Number(defaultTipo.id) } : {}),
        prioridad_usuario: prioridad,
        equipo_sistemas: 'sin_clasificar',
        modalidad: null
      });

      let uploadErrorMsg = '';
      if (hasImages || files.length > 0) {
        try {
          if (hasImages) {
            updateLoading(loaderId, { message: 'Subiendo capturas de pantalla...' });
            await uploadAndReplaceInlineImages({
              solicitudId: solicitud.id,
              html: descripcion,
              inlineImages,
              api: plannerApi
            });
          }

          if (files.length > 0) {
            await uploadFilesSequentially({
              solicitudId: solicitud.id,
              files,
              api: plannerApi,
              onStatus: (message) => updateLoading(loaderId, { message })
            });
          }
        } catch (uploadErr) {
          uploadErrorMsg = formatUploadError(uploadErr);
        }
      }

      endLoading(loaderId);
      if (uploadErrorMsg) {
        await showAlert({
          title: `Solicitud ${solicitud.codigo} registrada (adjuntos pendientes)`,
          message: `Tu solicitud ${solicitud.codigo} fue creada correctamente, pero no se pudieron subir los adjuntos: ${uploadErrorMsg}\n\nPodés volver a adjuntarlos desde el seguimiento de la solicitud.`,
          variant: 'warning'
        });
      } else {
        await showAlert({
          title: `Solicitud ${solicitud.codigo} registrada`,
          message: solicitud.requiere_aprobacion
            ? 'Tu solicitud fue enviada para aprobación y clasificación.'
            : 'Tu solicitud fue registrada correctamente.',
          variant: 'success'
        });
      }
      navigate(`/tracking/${solicitud.id}`);
    } catch (err) {
      endLoading(loaderId);
      await showAlert({
        title: 'No se pudo registrar la solicitud',
        message: err?.response?.data?.error || err.message,
        variant: 'error'
      });
    } finally {
      endLoading(loaderId);
      setSubmitting(false);
    }
  };

  return (
    <div className="simple-request-shell" data-testid="simple-request-form">
      <div className="page-header">
        <div>
          <h1 className="page-title">Nueva Solicitud</h1>
        </div>
      </div>

      <form className="card simple-wizard-card" onSubmit={handleSubmit}>
        <div className="simple-title-prio-row">
          <div className="form-field">
            <label className="form-label" htmlFor="simple-titulo">Título *</label>
            <input
              id="simple-titulo"
              type="text"
              className="form-control"
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder="Resumí tu necesidad en una frase"
              required
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="simple-prioridad">Prioridad solicitante *</label>
            <PrioritySelect
              id="simple-prioridad"
              ariaLabel="Prioridad solicitante"
              value={prioridad}
              onChange={setPrioridad}
            />
          </div>
        </div>

        <div className="form-field" style={{ marginBottom: 16 }}>
          <label className="form-label" htmlFor="simple-descripcion">Descripción *</label>
          <RichTextEditor
            id="simple-descripcion"
            ariaLabel="Descripción"
            value={descripcion}
            onChange={setDescripcion}
            enableImagePaste
            onInlineImagesChange={setInlineImages}
            placeholder="Contanos el detalle de lo que necesitás..."
            minHeight={260}
            required
          />
        </div>

        <div style={{ marginBottom: 16 }}>
          <AttachmentUploader files={files} onChange={setFiles} />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
          <button type="button" className="btn btn-secondary" onClick={() => navigate('/')}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            <Send size={15} />
            {submitting ? 'Enviando...' : 'Enviar Solicitud'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function NuevaSolicitudPage() {
  const { user, isSystemsTeam, activeTeam, userTeam } = useAuth();
  const { showAlert } = useDialog();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const objetivoParam = searchParams.get('objetivo_id') || '';

  const [catalogos, setCatalogos] = useState(null);
  const [objetivoAsociado, setObjetivoAsociado] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const [tipoId, setTipoId] = useState('');
  const [areaId, setAreaId] = useState('');
  const [equipoSistemas, setEquipoSistemas] = useState(
    activeTeam === 'hardware' || activeTeam === 'software'
      ? activeTeam
      : (userTeam || 'software')
  );
  const [prioridadUsuario, setPrioridadUsuario] = useState('media');
  const [fechaNecesidad, setFechaNecesidad] = useState('');
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [inlineImages, setInlineImages] = useState([]);
  const [solucionPropuesta, setSolucionPropuesta] = useState('');
  const [datosDinamicos, setDatosDinamicos] = useState({});
  const [files, setFiles] = useState([]);

  useEffect(() => {
    let active = true;
    Promise.all([
      plannerApi.getCatalogos(),
      objetivoParam && isSystemsTeam ? plannerApi.listObjetivos({ estado_cierre: 'todos' }).catch(() => []) : Promise.resolve([])
    ]).then(([cats, objs]) => {
      if (!active) return;
      setCatalogos(cats);

      if (objetivoParam) {
        const foundObj = (objs || []).find((o) => String(o.id) === String(objetivoParam)) || { id: Number(objetivoParam) };
        setObjetivoAsociado(foundObj);
      }

      const tiposFiltrados = (cats.tipos_solicitud || []).filter(
        (t) => !NON_REQUEST_TIPO_CODES.has(String(t.codigo || '').toUpperCase())
      );

      if (tiposFiltrados.length > 0) {
        setTipoId(String(tiposFiltrados[0].id));
      }

      if (user?.area_id) setAreaId(String(user.area_id));
    });
    return () => { active = false; };
  }, [user, objetivoParam, isSystemsTeam]);

  const tiposDisponibles = useMemo(() => {
    if (!catalogos?.tipos_solicitud) return [];
    return catalogos.tipos_solicitud.filter(
      (t) => !NON_REQUEST_TIPO_CODES.has(String(t.codigo || '').toUpperCase())
    );
  }, [catalogos]);

  const selectedTipo = useMemo(() => {
    if (!tiposDisponibles.length || !tipoId) return null;
    return tiposDisponibles.find((t) => String(t.id) === String(tipoId)) || null;
  }, [tiposDisponibles, tipoId]);

  const handleTipoChange = (nextTipoId) => {
    setTipoId(nextTipoId);
    setDatosDinamicos({});
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const hasText = stripHtmlToText(descripcion).length >= 5;
    const hasImages = inlineImages.length > 0 && /data-inline-key="/i.test(descripcion);
    if (!hasText && !hasImages) {
      await showAlert({
        title: 'Descripción requerida',
        message: 'Por favor detallá la solicitud con al menos 5 caracteres o pegá una captura de pantalla.',
        variant: 'warning'
      });
      return;
    }
    setSubmitting(true);
    const loaderId = beginLoading('Enviando solicitud...', { immediate: true });
    try {
      const initialDesc = hasText ? descripcion : '<p>Ver capturas adjuntas.</p>';
      const { solicitud } = await plannerApi.createSolicitud({
        titulo,
        descripcion: initialDesc,
        nivel_jerarquia: 'solicitud',
        tipo_solicitud_id: Number(tipoId),
        equipo_sistemas: equipoSistemas,
        area_id: areaId ? Number(areaId) : null,
        objetivo_id: objetivoParam ? Number(objetivoParam) : null,
        prioridad_usuario: prioridadUsuario,
        fecha_necesidad: fechaNecesidad || null,
        solucion_propuesta: solucionPropuesta || null,
        datos_dinamicos_json: datosDinamicos
      });

      let uploadErrorMsg = '';
      if (hasImages || files.length > 0) {
        try {
          if (hasImages) {
            updateLoading(loaderId, { message: 'Subiendo capturas de pantalla...' });
            await uploadAndReplaceInlineImages({
              solicitudId: solicitud.id,
              html: descripcion,
              inlineImages,
              api: plannerApi
            });
          }

          if (files.length > 0) {
            await uploadFilesSequentially({
              solicitudId: solicitud.id,
              files,
              api: plannerApi,
              onStatus: (message) => updateLoading(loaderId, { message })
            });
          }
        } catch (uploadErr) {
          uploadErrorMsg = formatUploadError(uploadErr);
        }
      }

      endLoading(loaderId);
      if (uploadErrorMsg) {
        await showAlert({
          title: `Solicitud ${solicitud.codigo} registrada (adjuntos pendientes)`,
          message: `Tu solicitud ${solicitud.codigo} fue creada correctamente, pero no se pudieron subir los adjuntos: ${uploadErrorMsg}\n\nPodés volver a adjuntarlos desde la ficha de la solicitud.`,
          variant: 'warning'
        });
      } else {
        await showAlert({
          title: `Solicitud ${solicitud.codigo} registrada`,
          message: solicitud.requiere_aprobacion
            ? 'Tu solicitud fue creada y enviada a tu líder inmediato para aprobación.'
            : 'Tu solicitud fue registrada correctamente y notificada al equipo responsable.',
          variant: 'success'
        });
      }

      if (objetivoParam) {
        navigate('/objetivos');
      } else {
        navigate(`/solicitudes/${solicitud.id}`);
      }
    } catch (err) {
      endLoading(loaderId);
      await showAlert({
        title: 'No se pudo registrar la solicitud',
        message: err?.response?.data?.error || err.message,
        variant: 'error'
      });
    } finally {
      endLoading(loaderId);
      setSubmitting(false);
    }
  };

  if (!catalogos) return <div className="card">Cargando formulario...</div>;

  if (!isSystemsTeam) {
    return (
      <SolicitudSimpleWizard
        catalogos={catalogos}
        user={user}
        navigate={navigate}
        showAlert={showAlert}
      />
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Nueva Solicitud</h1>
          <p className="page-subtitle">
            Formulario de gestión ágil y parametrizable
          </p>
        </div>
      </div>

      {objetivoAsociado && (
        <div className="alert-box alert-info" style={{ marginBottom: 14 }}>
          <Target size={18} />
          <span>
            Se asociará automáticamente al objetivo: <strong>{objetivoAsociado.titulo || `#${objetivoAsociado.id}`}</strong>
          </span>
        </div>
      )}

      <form className="card" onSubmit={handleSubmit}>
        <div className="form-grid">
          <div className="form-field">
            <label className="form-label" htmlFor="tipo-solicitud">Tipo de Solicitud *</label>
            <select
              id="tipo-solicitud"
              className="form-control"
              value={tipoId}
              onChange={(e) => handleTipoChange(e.target.value)}
              required
            >
              {tiposDisponibles.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nombre} ({t.categoria})
                </option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="area-solicitud">Área solicitante</label>
            <select
              id="area-solicitud"
              className="form-control"
              value={areaId}
              onChange={(e) => setAreaId(e.target.value)}
            >
              <option value="">Sin especificar</option>
              {catalogos.areas.map((a) => (
                <option key={a.id} value={a.id}>{a.nombre}</option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="equipo-sistemas-select">Equipo destino *</label>
            <select
              id="equipo-sistemas-select"
              className="form-control"
              value={equipoSistemas}
              onChange={(e) => setEquipoSistemas(e.target.value)}
            >
              <option value="software">Software y Consultoría (Desarrollo)</option>
              <option value="hardware">Hardware, Redes e Infraestructura (Técnico)</option>
            </select>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="prioridad-usuario">Prioridad solicitante</label>
            <PrioritySelect
              id="prioridad-usuario"
              ariaLabel="Prioridad solicitante"
              value={prioridadUsuario}
              onChange={setPrioridadUsuario}
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="fecha-necesidad">Fecha límite estimada</label>
            <input
              id="fecha-necesidad"
              type="date"
              className="form-control"
              value={fechaNecesidad}
              onChange={(e) => setFechaNecesidad(e.target.value)}
            />
          </div>
        </div>

        {Boolean(selectedTipo?.requiere_aprobacion_default) && (
          <div className="alert-box alert-info" style={{ marginTop: 12 }}>
            <Info size={18} />
            <span>
              Este tipo de solicitud (<strong>{selectedTipo.nombre}</strong>) puede requerir aprobación de tu responsable de área según las reglas configuradas. El equipo responsable definirá la prioridad definitiva y el nivel ágil al aprobarla.
            </span>
          </div>
        )}

        <div className="form-field" style={{ marginTop: 14 }}>
          <label className="form-label" htmlFor="titulo-solicitud">Título resumido *</label>
          <input
            id="titulo-solicitud"
            type="text"
            className="form-control"
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            placeholder="Ej: Solicitud de soporte, mejora operativa o equipamiento"
            required
          />
        </div>

        <div className="form-field" style={{ marginTop: 12 }}>
          <label className="form-label" htmlFor="desc-solicitud">Descripción detallada *</label>
          <RichTextEditor
            id="desc-solicitud"
            ariaLabel="Descripción detallada"
            value={descripcion}
            onChange={setDescripcion}
            enableImagePaste
            onInlineImagesChange={setInlineImages}
            placeholder="Explicá el problema, necesidad o alcance esperado..."
            minHeight={260}
            required
          />
        </div>

        <div className="form-field" style={{ marginTop: 12 }}>
          <label className="form-label" htmlFor="solucion-propuesta">Solución propuesta (opcional)</label>
          <textarea
            id="solucion-propuesta"
            className="form-control"
            rows={2}
            value={solucionPropuesta}
            onChange={(e) => setSolucionPropuesta(e.target.value)}
            placeholder="Si tenés una idea de cómo resolverlo o una alternativa, podés indicarlo acá"
          />
        </div>

        <SmartDynamicFields
          schema={selectedTipo?.esquema_campos_json || []}
          values={datosDinamicos}
          onChange={setDatosDinamicos}
        />

        <div style={{ marginTop: 16 }}>
          <AttachmentUploader files={files} onChange={setFiles} />
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => navigate(objetivoParam ? '/objetivos' : '/portal')}
          >
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            <Send size={16} />
            {submitting ? 'Enviando...' : 'Enviar Solicitud'}
          </button>
        </div>
      </form>
    </div>
  );
}
