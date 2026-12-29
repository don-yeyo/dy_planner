import { useEffect, useState } from 'react';
import { UserCheck, UserPlus, Save, CheckCircle2, XCircle, Clock } from 'lucide-react';
import { plannerApi } from '../services/api';
import { useDialog } from '../config/DialogContext';

export function AutorizadoresPanel({ solicitud, catalogos, canEdit = false, onUpdated }) {
  const { showAlert } = useDialog();
  const [selectedIds, setSelectedIds] = useState([]);
  const [modo, setModo] = useState('cualquiera');
  const [usuarios, setUsuarios] = useState([]);
  const [saving, setSaving] = useState(false);

  // Alta rápida inline de autorizador
  const [quickOpen, setQuickOpen] = useState(false);
  const [qNombre, setQNombre] = useState('');
  const [qEmail, setQEmail] = useState('');
  const [qAreaId, setQAreaId] = useState('');
  const [creatingQuick, setCreatingQuick] = useState(false);

  useEffect(() => {
    if (!solicitud) return;
    setSelectedIds((solicitud.autorizadores || []).map((a) => Number(a.usuario_id)));
    setModo(solicitud.modo_aprobacion || 'cualquiera');
  }, [solicitud]);

  useEffect(() => {
    if (!canEdit) return;
    let active = true;
    plannerApi.listUsuarios()
      .then((list) => {
        if (active) setUsuarios((list || []).filter((u) => u.activo !== false));
      })
      .catch(() => {
        if (active && catalogos?.usuarios_basicos) {
          setUsuarios(catalogos.usuarios_basicos);
        }
      });
    return () => { active = false; };
  }, [canEdit, catalogos?.usuarios_basicos]);

  if (!solicitud) return null;
  const currentAuts = solicitud.autorizadores || [];
  if (!canEdit && currentAuts.length === 0) return null;

  const toggleUser = (uid) => {
    const numId = Number(uid);
    setSelectedIds((prev) =>
      prev.includes(numId) ? prev.filter((id) => id !== numId) : [...prev, numId]
    );
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await plannerApi.setSolicitudAutorizadores(solicitud.id, {
        autorizadores_ids: selectedIds,
        modo_aprobacion: modo
      });
      await showAlert({
        title: 'Autorizadores actualizados',
        message: selectedIds.length === 0
          ? 'La solicitud no requiere autorizadores externos.'
          : 'Se guardaron los autorizadores y se dispararon las notificaciones correspondientes.',
        variant: 'success'
      });
      onUpdated?.(res.solicitud);
    } catch (err) {
      await showAlert({
        title: 'No se pudo guardar',
        message: err?.response?.data?.error || err.message,
        variant: 'error'
      });
    } finally {
      setSaving(false);
    }
  };

  const handleQuickCreate = async (e) => {
    e.preventDefault();
    if (!qNombre.trim() || !qEmail.trim()) return;
    setCreatingQuick(true);
    try {
      const res = await plannerApi.createQuickAutorizador({
        nombre: qNombre.trim(),
        email: qEmail.trim().toLowerCase(),
        area_id: qAreaId ? Number(qAreaId) : null
      });
      const created = res.usuario;
      setUsuarios((prev) => {
        if (prev.some((u) => u.id === created.id)) {
          return prev.map((u) => (u.id === created.id ? created : u));
        }
        return [...prev, created].sort((a, b) => a.nombre.localeCompare(b.nombre));
      });
      setSelectedIds((prev) => (prev.includes(created.id) ? prev : [...prev, created.id]));
      setQNombre('');
      setQEmail('');
      setQAreaId('');
      setQuickOpen(false);
      await showAlert({
        title: res.creado ? 'Autorizador creado y seleccionado' : 'Autorizador seleccionado',
        message: res.creado
          ? `Se dio de alta a ${created.nombre} (${created.email}) con rol Responsable y quedó tildado en la lista. Recordá pulsar "Guardar y notificar".`
          : `${created.nombre} (${created.email}) ya existía y quedó seleccionado en la lista.`,
        variant: 'success'
      });
    } catch (err) {
      await showAlert({
        title: 'No se pudo crear el autorizador',
        message: err?.response?.data?.error || err.message,
        variant: 'warning'
      });
    } finally {
      setCreatingQuick(false);
    }
  };

  const renderStatusIcon = (estado) => {
    if (estado === 'aprobada') return <CheckCircle2 size={14} color="#059669" />;
    if (estado === 'rechazada') return <XCircle size={14} color="#dc2626" />;
    return <Clock size={14} color="#d97706" />;
  };

  return (
    <div className="autorizadores-panel" data-testid="autorizadores-panel">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.9rem' }}>
          <UserCheck size={16} /> Autorizadores de la solicitud
        </div>
        {currentAuts.length > 0 && (
          <span className="badge badge-muted">
            {solicitud.modo_aprobacion === 'todos' ? 'Todos deben aprobar' : 'Al menos uno debe aprobar'}
          </span>
        )}
      </div>

      {currentAuts.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: canEdit ? 12 : 0 }}>
          {currentAuts.map((a) => (
            <div
              key={a.usuario_id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                padding: '6px 10px',
                borderRadius: 9,
                background: 'var(--surface-hover)',
                fontSize: '0.82rem',
                flexWrap: 'wrap'
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                {renderStatusIcon(a.estado)}
                <strong>{a.nombre}</strong>
                <span style={{ color: 'var(--text-muted)' }}>({a.email})</span>
                {a.es_externo && <span className="badge badge-media">Externo</span>}
              </span>
              <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                {a.estado === 'aprobada' ? 'Aprobada' : a.estado === 'rechazada' ? 'Rechazada' : 'Pendiente'}
                {a.comentario ? ` · "${a.comentario}"` : ''}
              </span>
            </div>
          ))}
        </div>
      )}

      {canEdit && (
        <div style={{ borderTop: currentAuts.length > 0 ? '1px dashed var(--border)' : 'none', paddingTop: currentAuts.length > 0 ? 10 : 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
            <select
              className="form-control"
              style={{ maxWidth: 260 }}
              value={modo}
              onChange={(e) => setModo(e.target.value)}
              aria-label="Modo de aprobación"
            >
              <option value="cualquiera">Al menos uno debe aprobar</option>
              <option value="todos">Todos deben aprobar</option>
            </select>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              data-testid="btn-toggle-quick-autorizador"
              onClick={() => setQuickOpen((o) => !o)}
            >
              <UserPlus size={14} /> {quickOpen ? 'Cerrar alta rápida' : 'Alta rápida de autorizador'}
            </button>
          </div>

          {quickOpen && (
            <form
              onSubmit={handleQuickCreate}
              data-testid="quick-autorizador-form"
              style={{
                padding: 10,
                borderRadius: 10,
                border: '1px dashed var(--primary)',
                background: 'var(--surface-hover)',
                marginBottom: 10
              }}
            >
              <div style={{ fontSize: '0.78rem', fontWeight: 700, marginBottom: 8 }}>
                Crear autorizador rápido (rol Responsable)
              </div>
              <div className="form-grid" style={{ marginBottom: 8 }}>
                <input
                  type="text"
                  className="form-control"
                  placeholder="Nombre y Apellido *"
                  aria-label="Nombre y Apellido autorizador"
                  value={qNombre}
                  onChange={(e) => setQNombre(e.target.value)}
                  required
                />
                <input
                  type="email"
                  className="form-control"
                  placeholder="Email corporativo o externo *"
                  aria-label="Email autorizador"
                  value={qEmail}
                  onChange={(e) => setQEmail(e.target.value)}
                  required
                />
                <select
                  className="form-control"
                  value={qAreaId}
                  onChange={(e) => setQAreaId(e.target.value)}
                  aria-label="Área del autorizador"
                >
                  <option value="">Sin área</option>
                  {(catalogos?.areas || []).map((a) => (
                    <option key={a.id} value={a.id}>{a.nombre}</option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setQuickOpen(false)}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={creatingQuick}>
                  {creatingQuick ? 'Creando...' : 'Crear y seleccionar'}
                </button>
              </div>
            </form>
          )}

          <div className="owner-chips-grid" style={{ marginBottom: 10 }}>
            {usuarios.map((u) => {
              const checked = selectedIds.includes(Number(u.id));
              return (
                <button
                  key={u.id}
                  type="button"
                  className={`owner-chip-btn ${checked ? 'active' : ''}`}
                  data-testid={`autorizador-chip-${u.id}`}
                  aria-pressed={checked}
                  onClick={() => toggleUser(u.id)}
                >
                  <span>{u.nombre}</span>
                  {u.es_externo && <span style={{ fontSize: '0.68rem', opacity: 0.8 }}>(Ext)</span>}
                </button>
              );
            })}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
              {selectedIds.length === 0
                ? 'Sin autorizadores externos (Sistemas puede incorporar directamente).'
                : `${selectedIds.length} autorizador(es) seleccionado(s).`}
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              data-testid="btn-save-autorizadores"
              onClick={handleSave}
              disabled={saving}
            >
              <Save size={14} /> {saving ? 'Guardando...' : 'Guardar y notificar'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
