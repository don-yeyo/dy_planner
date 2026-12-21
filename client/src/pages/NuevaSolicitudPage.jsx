import { useEffect, useState, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Send,
  Info,
  Target,
  Code2,
  Cpu,
  Rocket,
  LifeBuoy,
  ArrowRight,
  ArrowLeft
} from 'lucide-react';
import { plannerApi } from '../services/api';
import { useAuth } from '../config/AuthContext';
import { useDialog } from '../config/DialogContext';
import { SmartDynamicFields } from '../components/SmartDynamicFields';
import { AttachmentUploader } from '../components/AttachmentUploader';
import { AreaLookup } from '../components/AreaLookup';

function resolveTipoForSimpleFlow(tipos = [], equipoDestino, modalidad) {
  if (!tipos.length) return null;
  if (equipoDestino === 'software' && modalidad === 'soporte') {
    return tipos.find((t) => t.codigo === 'SOPORTE_SOFTWARE') || tipos.find((t) => t.categoria === 'software') || tipos[0];
  }
  if (equipoDestino === 'hardware' && modalidad === 'soporte') {
    return (
      tipos.find((t) => t.codigo === 'SOPORTE_HARDWARE') ||
      tipos.find((t) => t.codigo === 'INFRAESTRUCTURA') ||
      tipos.find((t) => t.categoria === 'hardware') ||
      tipos[0]
    );
  }
  if (equipoDestino === 'hardware' && modalidad === 'proyecto') {
    return (
      tipos.find((t) => t.codigo === 'INFRAESTRUCTURA') ||
      tipos.find((t) => t.codigo === 'NUEVO_PROYECTO') ||
      tipos.find((t) => t.categoria === 'proyecto') ||
      tipos[0]
    );
  }
  return (
    tipos.find((t) => t.codigo === 'NUEVO_PROYECTO') ||
    tipos.find((t) => t.categoria === 'proyecto') ||
    tipos[0]
  );
}

function SolicitudSimpleWizard({ catalogos, user, navigate, showAlert }) {
  const [paso, setPaso] = useState(1);
  const [equipoDestino, setEquipoDestino] = useState(null); // 'software' | 'hardware' | null
  const [modalidad, setModalidad] = useState(null); // 'proyecto' | 'soporte' | null

  const [areaId, setAreaId] = useState('');
  const [areaNombre, setAreaNombre] = useState('');
  const [prioridad, setPrioridad] = useState('media');
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [files, setFiles] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user?.area_id && catalogos?.areas && !areaId && !areaNombre) {
      const userArea = catalogos.areas.find((a) => String(a.id) === String(user.area_id));
      if (userArea) {
        setAreaId(String(userArea.id));
        setAreaNombre(userArea.nombre);
      }
    }
  }, [user, catalogos, areaId, areaNombre]);

  const canContinue = Boolean(equipoDestino && modalidad);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!areaId && !areaNombre.trim()) {
      await showAlert({
        title: 'Área solicitante requerida',
        message: 'Seleccioná un área o escribí el nombre de tu área.',
        variant: 'warning'
      });
      return;
    }

    const tipoObj = resolveTipoForSimpleFlow(catalogos.tipos_solicitud, equipoDestino, modalidad);
    if (!tipoObj) return;

    setSubmitting(true);
    try {
      const { solicitud } = await plannerApi.createSolicitud({
        titulo: titulo.trim(),
        descripcion: descripcion.trim(),
        nivel_jerarquia: 'solicitud',
        tipo_solicitud_id: Number(tipoObj.id),
        area_id: areaId ? Number(areaId) : null,
        area_nombre: !areaId && areaNombre.trim() ? areaNombre.trim() : null,
        prioridad_usuario: prioridad,
        equipo_sistemas: equipoDestino,
        datos_dinamicos_json: {
          equipo_destino: equipoDestino === 'software' ? 'Software y Consultoría' : 'Hardware, Redes e Infraestructura',
          tipo_necesidad: modalidad === 'proyecto' ? 'Proyecto nuevo' : 'Soporte / Ayuda'
        }
      });

      if (files.length > 0) {
        const fd = new FormData();
        files.forEach((f) => fd.append('files', f));
        await plannerApi.uploadAdjuntos(solicitud.id, fd);
      }

      await showAlert({
        title: `Solicitud ${solicitud.codigo} registrada`,
        message: solicitud.requiere_aprobacion
          ? 'Tu solicitud fue enviada para aprobación.'
          : 'Tu solicitud fue registrada correctamente.',
        variant: 'success'
      });
      navigate(`/tracking/${solicitud.id}`);
    } catch (err) {
      await showAlert({
        title: 'No se pudo registrar la solicitud',
        message: err?.response?.data?.error || err.message,
        variant: 'error'
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (paso === 1) {
    return (
      <div className="simple-request-shell" data-testid="simple-request-step1">
        <div className="page-header">
          <div>
            <h1 className="page-title">Nueva Solicitud</h1>
          </div>
        </div>

        <div className="card simple-wizard-card">
          <div className="wizard-section">
            <div className="wizard-question">1. ¿Para qué equipo es la solicitud?</div>
            <div className="choice-cards-grid">
              <button
                type="button"
                data-testid="choice-equipo-software"
                className={`choice-card ${equipoDestino === 'software' ? 'selected' : ''}`}
                aria-pressed={equipoDestino === 'software'}
                onClick={() => setEquipoDestino('software')}
              >
                <span className="choice-card-icon"><Code2 size={22} /></span>
                <span className="choice-card-label">Software y Consultoría</span>
              </button>

              <button
                type="button"
                data-testid="choice-equipo-hardware"
                className={`choice-card ${equipoDestino === 'hardware' ? 'selected' : ''}`}
                aria-pressed={equipoDestino === 'hardware'}
                onClick={() => setEquipoDestino('hardware')}
              >
                <span className="choice-card-icon"><Cpu size={22} /></span>
                <span className="choice-card-label">Hardware, Redes e Infraestructura</span>
              </button>
            </div>
          </div>

          <div className="wizard-section">
            <div className="wizard-question">2. ¿Qué tipo de necesidad es?</div>
            <div className="choice-cards-grid">
              <button
                type="button"
                data-testid="choice-modalidad-proyecto"
                className={`choice-card ${modalidad === 'proyecto' ? 'selected' : ''}`}
                aria-pressed={modalidad === 'proyecto'}
                onClick={() => setModalidad('proyecto')}
              >
                <span className="choice-card-icon"><Rocket size={22} /></span>
                <span className="choice-card-label">Proyecto nuevo</span>
              </button>

              <button
                type="button"
                data-testid="choice-modalidad-soporte"
                className={`choice-card ${modalidad === 'soporte' ? 'selected' : ''}`}
                aria-pressed={modalidad === 'soporte'}
                onClick={() => setModalidad('soporte')}
              >
                <span className="choice-card-icon"><LifeBuoy size={22} /></span>
                <span className="choice-card-label">Soporte / Ayuda</span>
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 22, gap: 10 }}>
            <button type="button" className="btn btn-secondary" onClick={() => navigate('/')}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-primary"
              data-testid="simple-step1-continue"
              disabled={!canContinue}
              onClick={() => setPaso(2)}
            >
              Continuar <ArrowRight size={16} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="simple-request-shell" data-testid="simple-request-step2">
      <div className="page-header">
        <div>
          <h1 className="page-title">Nueva Solicitud</h1>
        </div>
      </div>

      <form className="card simple-wizard-card" onSubmit={handleSubmit}>
        <div className="simple-selection-bar">
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="badge badge-media">
              {equipoDestino === 'software' ? 'Software y Consultoría' : 'Hardware, Redes e Infraestructura'}
            </span>
            <span className="badge badge-muted">
              {modalidad === 'proyecto' ? 'Proyecto nuevo' : 'Soporte / Ayuda'}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setPaso(1)}
          >
            <ArrowLeft size={14} /> Cambiar
          </button>
        </div>

        <div className="form-grid" style={{ marginBottom: 14 }}>
          <div className="form-field">
            <label className="form-label" htmlFor="area-lookup-input">Área solicitante *</label>
            <AreaLookup
              areas={catalogos.areas || []}
              areaId={areaId}
              areaNombre={areaNombre}
              onChange={({ areaId: nextId, areaNombre: nextName }) => {
                setAreaId(nextId);
                setAreaNombre(nextName);
              }}
              required
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="simple-prioridad">Prioridad *</label>
            <select
              id="simple-prioridad"
              className="form-control"
              value={prioridad}
              onChange={(e) => setPrioridad(e.target.value)}
            >
              <option value="baja">Baja</option>
              <option value="media">Media</option>
              <option value="alta">Alta</option>
              <option value="critica">Crítica</option>
            </select>
          </div>
        </div>

        <div className="form-field" style={{ marginBottom: 14 }}>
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

        <div className="form-field" style={{ marginBottom: 16 }}>
          <label className="form-label" htmlFor="simple-descripcion">Descripción *</label>
          <textarea
            id="simple-descripcion"
            className="form-control"
            rows={4}
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            placeholder="Contanos el detalle de lo que necesitás..."
            required
          />
        </div>

        <div style={{ marginBottom: 16 }}>
          <AttachmentUploader files={files} onChange={setFiles} />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
          <button type="button" className="btn btn-secondary" onClick={() => setPaso(1)}>
            <ArrowLeft size={15} /> Volver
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
  const nivelParam = searchParams.get('nivel') || '';

  const [catalogos, setCatalogos] = useState(null);
  const [tareasAccesibles, setTareasAccesibles] = useState([]);
  const [objetivoAsociado, setObjetivoAsociado] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const [tipoId, setTipoId] = useState('');
  const [nivel, setNivel] = useState(
    ['solicitud', 'epica', 'tarea'].includes(nivelParam) ? nivelParam : 'solicitud'
  );
  const [padreId, setPadreId] = useState('');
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
  const [solucionPropuesta, setSolucionPropuesta] = useState('');
  const [datosDinamicos, setDatosDinamicos] = useState({});
  const [files, setFiles] = useState([]);

  useEffect(() => {
    let active = true;
    Promise.all([
      plannerApi.getCatalogos(),
      isSystemsTeam ? plannerApi.listSolicitudes({ nivel_jerarquia: 'tarea' }).catch(() => []) : Promise.resolve([]),
      objetivoParam && isSystemsTeam ? plannerApi.listObjetivos({ estado_cierre: 'todos' }).catch(() => []) : Promise.resolve([])
    ]).then(([cats, tareas, objs]) => {
      if (!active) return;
      const tareasList = Array.isArray(tareas) ? tareas : [];
      setCatalogos(cats);
      setTareasAccesibles(tareasList);

      if (objetivoParam) {
        const foundObj = (objs || []).find((o) => String(o.id) === String(objetivoParam)) || { id: Number(objetivoParam) };
        setObjetivoAsociado(foundObj);
      }

      const tiposFiltrados = (cats.tipos_solicitud || []).filter(
        (t) => t.codigo !== 'SUBTAREA' || tareasList.length > 0
      );

      if (nivelParam === 'tarea' || nivelParam === 'epica') {
        const targetCode = nivelParam === 'epica' ? 'EPICA' : 'TAREA';
        const matchTipo = tiposFiltrados.find((t) => t.codigo === targetCode) || tiposFiltrados[0];
        if (matchTipo) setTipoId(String(matchTipo.id));
        setNivel(nivelParam);
      } else if (tiposFiltrados.length > 0) {
        setTipoId(String(tiposFiltrados[0].id));
      }

      if (user?.area_id) setAreaId(String(user.area_id));
    });
    return () => { active = false; };
  }, [user, objetivoParam, nivelParam, isSystemsTeam]);

  const tiposDisponibles = useMemo(() => {
    if (!catalogos?.tipos_solicitud) return [];
    return catalogos.tipos_solicitud.filter(
      (t) => t.codigo !== 'SUBTAREA' || tareasAccesibles.length > 0
    );
  }, [catalogos, tareasAccesibles]);

  const selectedTipo = useMemo(() => {
    if (!tiposDisponibles.length || !tipoId) return null;
    return tiposDisponibles.find((t) => String(t.id) === String(tipoId)) || null;
  }, [tiposDisponibles, tipoId]);

  const isSubtarea = nivel === 'subtarea' || selectedTipo?.codigo === 'SUBTAREA';

  const handleTipoChange = (nextTipoId) => {
    setTipoId(nextTipoId);
    setDatosDinamicos({});
    const tipoObj = tiposDisponibles.find((t) => String(t.id) === String(nextTipoId));
    if (tipoObj?.codigo === 'SUBTAREA' && tareasAccesibles.length > 0) {
      setNivel('subtarea');
      if (!padreId) setPadreId(String(tareasAccesibles[0].id));
    } else if (tipoObj?.codigo === 'EPICA') {
      setNivel('epica');
      setPadreId('');
    } else if (tipoObj?.codigo === 'TAREA') {
      setNivel('tarea');
      setPadreId('');
    } else if (nivel === 'subtarea') {
      setNivel('solicitud');
      setPadreId('');
    }
  };

  const handleNivelChange = (nextNivel) => {
    if (nextNivel === 'subtarea' && tareasAccesibles.length === 0) return;
    setNivel(nextNivel);
    if (nextNivel === 'subtarea') {
      const subtTipo = tiposDisponibles.find((t) => t.codigo === 'SUBTAREA');
      if (subtTipo) setTipoId(String(subtTipo.id));
      if (!padreId && tareasAccesibles[0]) setPadreId(String(tareasAccesibles[0].id));
    } else {
      setPadreId('');
      if (selectedTipo?.codigo === 'SUBTAREA') {
        const fallbackTipo =
          (nextNivel === 'tarea' && tiposDisponibles.find((t) => t.codigo === 'TAREA')) ||
          (nextNivel === 'epica' && tiposDisponibles.find((t) => t.codigo === 'EPICA')) ||
          tiposDisponibles.find((t) => t.codigo !== 'SUBTAREA');
        if (fallbackTipo) setTipoId(String(fallbackTipo.id));
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubtarea && !padreId) {
      await showAlert({
        title: 'Tarea padre requerida',
        message: 'Para crear una subtarea debés asociarla a una tarea existente a la que tengas acceso.',
        variant: 'warning'
      });
      return;
    }

    setSubmitting(true);
    try {
      const effectiveNivel = selectedTipo?.codigo === 'SUBTAREA' ? 'subtarea' : nivel;
      const { solicitud } = await plannerApi.createSolicitud({
        titulo,
        descripcion,
        nivel_jerarquia: effectiveNivel,
        tipo_solicitud_id: Number(tipoId),
        equipo_sistemas: equipoSistemas,
        area_id: areaId ? Number(areaId) : null,
        padre_id: effectiveNivel === 'subtarea' && padreId ? Number(padreId) : null,
        objetivo_id: objetivoParam ? Number(objetivoParam) : null,
        prioridad_usuario: prioridadUsuario,
        fecha_necesidad: fechaNecesidad || null,
        solucion_propuesta: solucionPropuesta || null,
        datos_dinamicos_json: datosDinamicos
      });

      if (files.length > 0) {
        const fd = new FormData();
        files.forEach((f) => fd.append('files', f));
        await plannerApi.uploadAdjuntos(solicitud.id, fd);
      }

      await showAlert({
        title: `Solicitud ${solicitud.codigo} registrada`,
        message: solicitud.requiere_aprobacion
          ? 'Tu solicitud fue creada y enviada a tu líder inmediato para aprobación.'
          : 'Tu solicitud fue registrada correctamente y notificada al equipo responsable.',
        variant: 'success'
      });

      if (objetivoParam) {
        navigate('/objetivos');
      } else {
        navigate(`/solicitudes/${solicitud.id}`);
      }
    } catch (err) {
      await showAlert({
        title: 'No se pudo registrar la solicitud',
        message: err?.response?.data?.error || err.message,
        variant: 'error'
      });
    } finally {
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
            <label className="form-label" htmlFor="prioridad-usuario">Prioridad percibida</label>
            <select
              id="prioridad-usuario"
              className="form-control"
              value={prioridadUsuario}
              onChange={(e) => setPrioridadUsuario(e.target.value)}
            >
              <option value="baja">Baja</option>
              <option value="media">Media</option>
              <option value="alta">Alta</option>
              <option value="critica">Crítica (detiene operación)</option>
            </select>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="fecha-necesidad">Fecha de necesidad deseada</label>
            <input
              id="fecha-necesidad"
              type="date"
              className="form-control"
              value={fechaNecesidad}
              onChange={(e) => setFechaNecesidad(e.target.value)}
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="nivel-jerarquia">Nivel Ágil</label>
            <select
              id="nivel-jerarquia"
              className="form-control"
              value={nivel}
              onChange={(e) => handleNivelChange(e.target.value)}
            >
              <option value="solicitud">Solicitud</option>
              <option value="epica">Épica</option>
              <option value="tarea">Tarea</option>
              {tareasAccesibles.length > 0 && <option value="subtarea">Subtarea</option>}
            </select>
          </div>

          {isSubtarea && tareasAccesibles.length > 0 && (
            <div className="form-field">
              <label className="form-label" htmlFor="padre-solicitud">Tarea padre asociada *</label>
              <select
                id="padre-solicitud"
                className="form-control"
                value={padreId}
                onChange={(e) => setPadreId(e.target.value)}
                required
              >
                <option value="">Seleccionar tarea...</option>
                {tareasAccesibles.map((tar) => (
                  <option key={tar.id} value={tar.id}>
                    {tar.codigo} · {tar.titulo}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {Boolean(selectedTipo?.requiere_aprobacion_default) && (
          <div className="alert-box alert-info" style={{ marginTop: 12 }}>
            <Info size={18} />
            <span>
              Este tipo de solicitud (<strong>{selectedTipo.nombre}</strong>) puede requerir aprobación de tu responsable de área según las reglas configuradas. El equipo responsable definirá la prioridad definitiva evaluando los objetivos de la empresa.
            </span>
          </div>
        )}

        <SmartDynamicFields
          schema={selectedTipo?.esquema_campos_json || []}
          values={datosDinamicos}
          onChange={setDatosDinamicos}
        />

        <div className="form-field" style={{ marginTop: 10 }}>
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
          <textarea
            id="desc-solicitud"
            className="form-control"
            rows={4}
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            placeholder="Explicá el problema, necesidad o alcance esperado..."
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
