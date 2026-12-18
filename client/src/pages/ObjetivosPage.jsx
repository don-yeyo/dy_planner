import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Link2, Trash2 } from 'lucide-react';
import { plannerApi } from '../services/api';
import { useDialog } from '../config/DialogContext';
import { Modal } from '../components/Modal';

const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

export function ObjetivosPage() {
  const { showAlert, showConfirm } = useDialog();
  const [objetivos, setObjetivos] = useState([]);
  const [catalogos, setCatalogos] = useState(null);
  const [solicitudes, setSolicitudes] = useState([]);

  const [anio, setAnio] = useState('2027');
  const [mes, setMes] = useState('1');
  const [usuarioId, setUsuarioId] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [formTitulo, setFormTitulo] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formUsuarioId, setFormUsuarioId] = useState('');
  const [formPeso, setFormPeso] = useState('25');

  const [linkModalObj, setLinkModalObj] = useState(null);
  const [linkSolId, setLinkSolId] = useState('');

  const loadData = useCallback(async () => {
    const [objs, cats, sols] = await Promise.all([
      plannerApi.listObjetivos({ anio, mes, usuario_id: usuarioId }),
      catalogos ? Promise.resolve(catalogos) : plannerApi.getCatalogos(),
      plannerApi.listSolicitudes({})
    ]);
    setObjetivos(objs);
    setSolicitudes(sols);
    if (!catalogos) {
      setCatalogos(cats);
      if (cats.tecnicos?.[0]) setFormUsuarioId(String(cats.tecnicos[0].id));
    }
  }, [anio, mes, usuarioId, catalogos]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await plannerApi.createObjetivo({
        usuario_id: Number(formUsuarioId),
        anio: Number(anio),
        mes: Number(mes),
        titulo: formTitulo,
        descripcion: formDesc,
        peso_porcentaje: Number(formPeso)
      });
      setModalOpen(false);
      setFormTitulo('');
      setFormDesc('');
      await loadData();
    } catch (err) {
      await showAlert({ title: 'Error', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const handleProgressChange = async (obj, progreso) => {
    await plannerApi.updateObjetivo(obj.id, {
      progreso_porcentaje: Number(progreso),
      estado: Number(progreso) >= 100 ? 'cumplido' : 'en_progreso'
    });
    await loadData();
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

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Objetivos Mensuales del Equipo</h1>
          <p className="page-subtitle">
            Definición de objetivos mensuales por integrante de Sistemas y vinculación con Épicas y Tareas
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setModalOpen(true)}>
          <Plus size={16} /> Nuevo Objetivo
        </button>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="filter-bar" style={{ marginBottom: 0 }}>
          <select className="form-control" style={{ maxWidth: 140 }} value={anio} onChange={(e) => setAnio(e.target.value)}>
            <option value="2026">2026</option>
            <option value="2027">2027</option>
            <option value="2028">2028</option>
          </select>
          <select className="form-control" style={{ maxWidth: 180 }} value={mes} onChange={(e) => setMes(e.target.value)}>
            <option value="">Todos los meses</option>
            {MESES.map((m, idx) => (
              <option key={m} value={idx + 1}>{m}</option>
            ))}
          </select>
          <select className="form-control" style={{ maxWidth: 230 }} value={usuarioId} onChange={(e) => setUsuarioId(e.target.value)}>
            <option value="">Todo el equipo de Sistemas</option>
            {(catalogos?.tecnicos || []).map((t) => (
              <option key={t.id} value={t.id}>{t.nombre}</option>
            ))}
          </select>
        </div>
      </div>

      {objetivos.length === 0 ? (
        <div className="card" style={{ color: 'var(--text-muted)' }}>
          No hay objetivos cargados para el período seleccionado.
        </div>
      ) : (
        <div className="grid-2">
          {objetivos.map((obj) => (
            <div key={obj.id} className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div>
                  <span className="badge badge-media" style={{ marginBottom: 6 }}>
                    {obj.usuario_nombre} · {MESES[obj.mes - 1]} {obj.anio} · Peso {obj.peso_porcentaje}%
                  </span>
                  <h3 style={{ margin: '4px 0' }}>{obj.titulo}</h3>
                </div>
                <button type="button" className="icon-btn" onClick={() => handleDelete(obj)} aria-label="Eliminar objetivo">
                  <Trash2 size={15} />
                </button>
              </div>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', marginTop: 4 }}>{obj.descripcion}</p>

              <div style={{ marginBottom: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: 4 }}>
                  <span>Avance ({obj.estado})</span>
                  <strong>{obj.progreso_porcentaje}%</strong>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  value={obj.progreso_porcentaje}
                  onChange={(e) => handleProgressChange(obj, e.target.value)}
                  style={{ width: '100%' }}
                />
              </div>

              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <strong style={{ fontSize: '0.84rem' }}>Épicas y Tareas asociadas ({obj.vinculadas?.length || 0})</strong>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLinkModalObj(obj)}>
                    <Link2 size={13} /> Asociar Épica/Tarea
                  </button>
                </div>
                {(obj.vinculadas || []).map((v) => (
                  <div key={v.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 8px', borderRadius: 8, background: 'var(--surface-hover)', marginBottom: 4, fontSize: '0.82rem' }}>
                    <Link to={`/solicitudes/${v.id}`} style={{ fontWeight: 600 }}>
                      {v.codigo} ({v.nivel_jerarquia}) · {v.titulo}
                    </Link>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => plannerApi.desvincularObjetivo(obj.id, v.id).then(loadData)}
                    >
                      Quitar
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Nuevo Objetivo Mensual">
        <form onSubmit={handleCreate}>
          <div className="form-grid" style={{ marginBottom: 10 }}>
            <div className="form-field">
              <label className="form-label">Integrante de Sistemas</label>
              <select className="form-control" value={formUsuarioId} onChange={(e) => setFormUsuarioId(e.target.value)} required>
                {(catalogos?.tecnicos || []).map((t) => (
                  <option key={t.id} value={t.id}>{t.nombre}</option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label className="form-label">Peso (%)</label>
              <input type="number" min="1" max="100" className="form-control" value={formPeso} onChange={(e) => setFormPeso(e.target.value)} required />
            </div>
          </div>
          <div className="form-field" style={{ marginBottom: 10 }}>
            <label className="form-label">Título del Objetivo *</label>
            <input type="text" className="form-control" value={formTitulo} onChange={(e) => setFormTitulo(e.target.value)} required />
          </div>
          <div className="form-field">
            <label className="form-label">Descripción / Criterio de éxito</label>
            <textarea className="form-control" value={formDesc} onChange={(e) => setFormDesc(e.target.value)} />
          </div>
          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancelar</button>
            <button type="submit" className="btn btn-primary">Guardar Objetivo</button>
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
