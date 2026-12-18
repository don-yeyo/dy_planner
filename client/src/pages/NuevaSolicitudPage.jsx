import { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Send, Info } from 'lucide-react';
import { plannerApi } from '../services/api';
import { useAuth } from '../config/AuthContext';
import { useDialog } from '../config/DialogContext';
import { SmartDynamicFields } from '../components/SmartDynamicFields';
import { AttachmentUploader } from '../components/AttachmentUploader';

export function NuevaSolicitudPage() {
  const { user, isSystemsTeam } = useAuth();
  const { showAlert } = useDialog();
  const navigate = useNavigate();

  const [catalogos, setCatalogos] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const [tipoId, setTipoId] = useState('');
  const [nivel, setNivel] = useState('solicitud');
  const [areaId, setAreaId] = useState('');
  const [prioridadUsuario, setPrioridadUsuario] = useState('media');
  const [fechaNecesidad, setFechaNecesidad] = useState('');
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [solucionPropuesta, setSolucionPropuesta] = useState('');
  const [datosDinamicos, setDatosDinamicos] = useState({});
  const [files, setFiles] = useState([]);

  useEffect(() => {
    plannerApi.getCatalogos().then((cats) => {
      setCatalogos(cats);
      if (cats.tipos_solicitud?.length > 0) setTipoId(String(cats.tipos_solicitud[0].id));
      if (user?.area_id) setAreaId(String(user.area_id));
    });
  }, [user]);

  const selectedTipo = useMemo(() => {
    if (!catalogos || !tipoId) return null;
    return catalogos.tipos_solicitud.find((t) => String(t.id) === String(tipoId)) || null;
  }, [catalogos, tipoId]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const { solicitud } = await plannerApi.createSolicitud({
        titulo,
        descripcion,
        nivel_jerarquia: nivel,
        tipo_solicitud_id: Number(tipoId),
        area_id: areaId ? Number(areaId) : null,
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
          : 'Tu solicitud fue registrada correctamente y notificada al equipo de Sistemas.',
        variant: 'success'
      });
      navigate(`/solicitudes/${solicitud.id}`);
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

  if (!catalogos) return <div className="card">Cargando formulario inteligente...</div>;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Nueva Solicitud al Equipo de Sistemas</h1>
          <p className="page-subtitle">
            El formulario adapta automáticamente los campos según el tipo de requerimiento
          </p>
        </div>
      </div>

      <form className="card" onSubmit={handleSubmit}>
        <div className="form-grid">
          <div className="form-field">
            <label className="form-label" htmlFor="tipo-solicitud">Tipo de Solicitud *</label>
            <select
              id="tipo-solicitud"
              className="form-control"
              value={tipoId}
              onChange={(e) => {
                setTipoId(e.target.value);
                setDatosDinamicos({});
              }}
              required
            >
              {catalogos.tipos_solicitud.map((t) => (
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

          {isSystemsTeam && (
            <div className="form-field">
              <label className="form-label" htmlFor="nivel-jerarquia">Nivel Ágil</label>
              <select
                id="nivel-jerarquia"
                className="form-control"
                value={nivel}
                onChange={(e) => setNivel(e.target.value)}
              >
                <option value="solicitud">Solicitud</option>
                <option value="epica">Épica</option>
                <option value="tarea">Tarea</option>
                <option value="subtarea">Subtarea</option>
              </select>
            </div>
          )}
        </div>

        {selectedTipo?.requiere_aprobacion_default && (
          <div className="alert-box alert-info" style={{ marginTop: 12 }}>
            <Info size={18} />
            <span>
              Este tipo de solicitud (<strong>{selectedTipo.nombre}</strong>) puede requerir aprobación de tu responsable de área según las reglas configuradas. Sistemas definirá la prioridad definitiva evaluando los objetivos de la empresa.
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
            placeholder="Ej: Error al emitir remito en Finnegans / Solicitud de nueva notebook"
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
            placeholder="Si tenés una idea de cómo resolverlo o un workaround, podés indicarlo acá"
          />
        </div>

        <div style={{ marginTop: 16 }}>
          <AttachmentUploader files={files} onChange={setFiles} />
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
          <button type="button" className="btn btn-secondary" onClick={() => navigate('/portal')}>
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
