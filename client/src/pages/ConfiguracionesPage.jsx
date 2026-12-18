import { useEffect, useState, useCallback } from 'react';
import { Save, Mail, MessageSquare, Plus, Trash2, Bell } from 'lucide-react';
import { plannerApi } from '../services/api';
import { useDialog } from '../config/DialogContext';
import { subscribeToWebPush } from '../services/pushClient';

export function ConfiguracionesPage() {
  const { showAlert } = useDialog();
  const [tab, setTab] = useState('general');

  const [catalogos, setCatalogos] = useState(null);
  const [usuarios, setUsuarios] = useState([]);
  const [notificadores, setNotificadores] = useState([]);
  const [reglas, setReglas] = useState([]);

  // Config params
  const [emailsPeriodicos, setEmailsPeriodicos] = useState('');
  const [maxMb, setMaxMb] = useState('10');
  const [extPermitidas, setExtPermitidas] = useState('');
  const [extBloqueadas, setExtBloqueadas] = useState('');
  const [emailAlResponder, setEmailAlResponder] = useState(true);
  const [teamsAlCrear, setTeamsAlCrear] = useState(true);
  const [teamsAlResponder, setTeamsAlResponder] = useState(false);

  // Notificador form
  const [notUserId, setNotUserId] = useState('');
  const [notLeaderId, setNotLeaderId] = useState('');
  const [notRequiereAprob, setNotRequiereAprob] = useState(true);

  // Regla aprobación form
  const [regAreaId, setRegAreaId] = useState('');
  const [regTipoId, setRegTipoId] = useState('');
  const [regAprobId, setRegAprobId] = useState('');

  // Nueva área / tipo
  const [areaCodigo, setAreaCodigo] = useState('');
  const [areaNombre, setAreaNombre] = useState('');

  const loadAll = useCallback(async () => {
    const [cfgData, cats, usrs, notifs, rules] = await Promise.all([
      plannerApi.getConfiguraciones(),
      plannerApi.getCatalogos(),
      plannerApi.listUsuarios(),
      plannerApi.listNotificadores(),
      plannerApi.listReglasAprobacion()
    ]);

    setCatalogos(cats);
    setUsuarios(usrs);
    setNotificadores(notifs);
    setReglas(rules);

    const map = Object.fromEntries((cfgData.configs || []).map((c) => [c.clave, c.valor_json]));
    setEmailsPeriodicos((map['informes.emails_destinatarios_periodicos'] || []).join(', '));
    setMaxMb(String(map['adjuntos.tamano_max_mb']?.valor ?? 10));
    setExtPermitidas((map['adjuntos.extensiones_permitidas'] || []).join(', '));
    setExtBloqueadas((map['adjuntos.extensiones_bloqueadas'] || []).join(', '));
    setEmailAlResponder(map['notificaciones.email_al_responder']?.habilitado !== false);
    setTeamsAlCrear(Boolean(map['notificaciones.teams_al_crear']?.habilitado));
    setTeamsAlResponder(Boolean(map['notificaciones.teams_al_responder']?.habilitado));

    if (usrs.length > 0 && !notUserId) {
      setNotUserId(String(usrs[0].id));
      setNotLeaderId(String(usrs[0].id));
      setRegAprobId(String(usrs[0].id));
    }
  }, [notUserId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveConfigs = async (e) => {
    e.preventDefault();
    try {
      const emailList = emailsPeriodicos.split(',').map((s) => s.trim()).filter(Boolean);
      const allowedList = extPermitidas.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
      const blockedList = extBloqueadas.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

      await plannerApi.updateConfiguraciones({
        'informes.emails_destinatarios_periodicos': emailList,
        'adjuntos.tamano_max_mb': { valor: Number(maxMb || 10) },
        'adjuntos.extensiones_permitidas': allowedList,
        'adjuntos.extensiones_bloqueadas': blockedList,
        'notificaciones.email_al_responder': { habilitado: emailAlResponder, copiar_lideres: true },
        'notificaciones.teams_al_crear': { habilitado: teamsAlCrear },
        'notificaciones.teams_al_responder': { habilitado: teamsAlResponder }
      });

      await showAlert({ title: 'Configuraciones guardadas', message: 'Los parámetros del sistema fueron actualizados.', variant: 'success' });
      await loadAll();
    } catch (err) {
      await showAlert({ title: 'Error', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const toggleUserRole = async (usr, roleCode) => {
    const has = usr.roles.includes(roleCode);
    const nextRoles = has ? usr.roles.filter((r) => r !== roleCode) : [...usr.roles, roleCode];
    if (nextRoles.length === 0) {
      await showAlert({ title: 'Rol requerido', message: 'El usuario debe conservar al menos un rol.', variant: 'warning' });
      return;
    }
    await plannerApi.updateUsuario(usr.id, { roles: nextRoles });
    await loadAll();
  };

  const handleAddNotificador = async (e) => {
    e.preventDefault();
    await plannerApi.saveNotificador({
      usuario_id: Number(notUserId),
      notificado_usuario_id: Number(notLeaderId),
      requiere_aprobacion: notRequiereAprob
    });
    await loadAll();
  };

  const handleAddRegla = async (e) => {
    e.preventDefault();
    await plannerApi.createReglaAprobacion({
      area_id: regAreaId ? Number(regAreaId) : null,
      tipo_solicitud_id: regTipoId ? Number(regTipoId) : null,
      aprobador_usuario_id: Number(regAprobId),
      requiere_aprobacion: true
    });
    await loadAll();
  };

  const handleAddArea = async (e) => {
    e.preventDefault();
    await plannerApi.createArea({ codigo: areaCodigo, nombre: areaNombre });
    setAreaCodigo('');
    setAreaNombre('');
    await loadAll();
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Configuraciones del Sistema</h1>
          <p className="page-subtitle">
            Parámetros generales, roles múltiples, notificadores/líderes, reglas de aprobación, adjuntos, informes periódicos y Teams
          </p>
        </div>
      </div>

      <div className="tabs-bar">
        <button type="button" className={`tab-btn ${tab === 'general' ? 'active' : ''}`} onClick={() => setTab('general')}>
          General, Informes, Teams y Adjuntos
        </button>
        <button type="button" className={`tab-btn ${tab === 'usuarios' ? 'active' : ''}`} onClick={() => setTab('usuarios')}>
          Usuarios y Roles Múltiples
        </button>
        <button type="button" className={`tab-btn ${tab === 'notificadores' ? 'active' : ''}`} onClick={() => setTab('notificadores')}>
          Notificadores y Aprobaciones
        </button>
        <button type="button" className={`tab-btn ${tab === 'catalogos' ? 'active' : ''}`} onClick={() => setTab('catalogos')}>
          Áreas y Catálogos
        </button>
      </div>

      {tab === 'general' && (
        <form className="card" onSubmit={handleSaveConfigs}>
          <h3 style={{ marginTop: 0 }}>Parámetros Generales, Notificaciones y Seguridad</h3>
          <div className="form-field" style={{ marginBottom: 14 }}>
            <label className="form-label" htmlFor="cfg-emails-periodicos">
              Emails para envío de informes periódicos y gerenciales (separados por coma)
            </label>
            <input
              id="cfg-emails-periodicos"
              type="text"
              className="form-control"
              value={emailsPeriodicos}
              onChange={(e) => setEmailsPeriodicos(e.target.value)}
            />
          </div>

          <div className="form-grid" style={{ marginBottom: 14 }}>
            <div className="form-field">
              <label className="form-label">Tamaño máximo de adjuntos (MB)</label>
              <input type="number" min="1" max="50" className="form-control" value={maxMb} onChange={(e) => setMaxMb(e.target.value)} />
            </div>
            <div className="form-field">
              <label className="form-label">Extensiones permitidas</label>
              <input type="text" className="form-control" value={extPermitidas} onChange={(e) => setExtPermitidas(e.target.value)} />
            </div>
            <div className="form-field">
              <label className="form-label">Extensiones bloqueadas (ej. .exe)</label>
              <input type="text" className="form-control" value={extBloqueadas} onChange={(e) => setExtBloqueadas(e.target.value)} />
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={emailAlResponder} onChange={(e) => setEmailAlResponder(e.target.checked)} />
              Enviar email automático al solicitante y líderes asociados cuando el equipo registra una respuesta
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={teamsAlCrear} onChange={(e) => setTeamsAlCrear(e.target.checked)} />
              Notificar en Microsoft Teams al crear solicitudes críticas o pendientes de aprobación
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={teamsAlResponder} onChange={(e) => setTeamsAlResponder(e.target.checked)} />
              Notificar en Microsoft Teams cuando el equipo responde una solicitud
            </label>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="submit" className="btn btn-primary">
              <Save size={15} /> Guardar Configuraciones
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => plannerApi.testEmailConfig().then((r) => showAlert({ title: 'Test SMTP', message: `Resultado: ${r.status} ${r.reason || r.error || ''}`, variant: 'info' }))}
            >
              <Mail size={15} /> Probar Email SMTP
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => plannerApi.testTeamsConfig().then((r) => showAlert({ title: 'Test Teams', message: `Resultado: ${r.status} ${r.reason || r.error || ''}`, variant: 'info' }))}
            >
              <MessageSquare size={15} /> Probar Microsoft Teams
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={async () => {
                try {
                  await subscribeToWebPush();
                  const r = await plannerApi.testPush();
                  await showAlert({ title: 'Test Web Push', message: `Enviadas: ${r.sent} (${r.status}) ${r.reason || ''}`, variant: 'info' });
                } catch (err) {
                  await showAlert({ title: 'Test Web Push', message: err?.message || 'Error al probar push.', variant: 'warning' });
                }
              }}
            >
              <Bell size={15} /> Probar Web Push
            </button>
          </div>
        </form>
      )}

      {tab === 'usuarios' && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Usuarios, Áreas y Roles Múltiples</h3>
          {usuarios.map((u) => (
            <div key={u.id} style={{ padding: 12, borderRadius: 12, border: '1px solid var(--border)', marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 8 }}>
                <div>
                  <strong>{u.nombre}</strong> ({u.email})
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    Área actual: {u.area_nombre || 'Sin área'}
                  </div>
                </div>
                <select
                  className="form-control"
                  style={{ maxWidth: 220 }}
                  value={u.area_id || ''}
                  onChange={(e) => plannerApi.updateUsuario(u.id, { area_id: e.target.value ? Number(e.target.value) : null }).then(loadAll)}
                >
                  <option value="">Sin área</option>
                  {(catalogos?.areas || []).map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
                </select>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {(catalogos?.roles || []).map((r) => {
                  const active = u.roles.includes(r.codigo);
                  return (
                    <button
                      key={r.codigo}
                      type="button"
                      className={`btn btn-sm ${active ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => toggleUserRole(u, r.codigo)}
                    >
                      {r.codigo}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'notificadores' && (
        <div className="grid-2">
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Asociación Colaborador → Líder / Notificado</h3>
            <form onSubmit={handleAddNotificador} style={{ marginBottom: 14 }}>
              <div className="form-grid" style={{ marginBottom: 10 }}>
                <div className="form-field">
                  <label className="form-label">Colaborador</label>
                  <select className="form-control" value={notUserId} onChange={(e) => setNotUserId(e.target.value)}>
                    {usuarios.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}
                  </select>
                </div>
                <div className="form-field">
                  <label className="form-label">Persona a notificar / Líder</label>
                  <select className="form-control" value={notLeaderId} onChange={(e) => setNotLeaderId(e.target.value)}>
                    {usuarios.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}
                  </select>
                </div>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                <input type="checkbox" checked={notRequiereAprob} onChange={(e) => setNotRequiereAprob(e.target.checked)} />
                Requiere aprobación de este líder inmediato
              </label>
              <button type="submit" className="btn btn-primary btn-sm"><Plus size={14} /> Asociar</button>
            </form>

            {notificadores.map((n) => (
              <div key={n.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', borderRadius: 10, background: 'var(--surface-hover)', marginBottom: 6 }}>
                <div style={{ fontSize: '0.84rem' }}>
                  <strong>{n.usuario_nombre}</strong> → <strong>{n.notificado_nombre}</strong>
                  {n.requiere_aprobacion && <span className="badge badge-alta" style={{ marginLeft: 8 }}>Requiere aprobación</span>}
                </div>
                <button type="button" className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => plannerApi.deleteNotificador(n.id).then(loadAll)}>
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>Reglas de Aprobación por Área / Tipo</h3>
            <form onSubmit={handleAddRegla} style={{ marginBottom: 14 }}>
              <div className="form-grid" style={{ marginBottom: 10 }}>
                <div className="form-field">
                  <label className="form-label">Área (opcional)</label>
                  <select className="form-control" value={regAreaId} onChange={(e) => setRegAreaId(e.target.value)}>
                    <option value="">Cualquier área</option>
                    {(catalogos?.areas || []).map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
                  </select>
                </div>
                <div className="form-field">
                  <label className="form-label">Tipo solicitud (opcional)</label>
                  <select className="form-control" value={regTipoId} onChange={(e) => setRegTipoId(e.target.value)}>
                    <option value="">Cualquier tipo</option>
                    {(catalogos?.tipos_solicitud || []).map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
                  </select>
                </div>
                <div className="form-field">
                  <label className="form-label">Aprobador designado</label>
                  <select className="form-control" value={regAprobId} onChange={(e) => setRegAprobId(e.target.value)}>
                    {usuarios.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}
                  </select>
                </div>
              </div>
              <button type="submit" className="btn btn-primary btn-sm"><Plus size={14} /> Crear regla</button>
            </form>

            {reglas.map((r) => (
              <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', borderRadius: 10, background: 'var(--surface-hover)', marginBottom: 6 }}>
                <div style={{ fontSize: '0.84rem' }}>
                  Área: <strong>{r.area_nombre || 'Todas'}</strong> · Tipo: <strong>{r.tipo_nombre || 'Todos'}</strong> → Aprobador: <strong>{r.aprobador_nombre}</strong>
                </div>
                <button type="button" className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => plannerApi.deleteReglaAprobacion(r.id).then(loadAll)}>
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'catalogos' && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Áreas Corporativas</h3>
          <form onSubmit={handleAddArea} className="filter-bar">
            <input type="text" className="form-control" style={{ maxWidth: 160 }} placeholder="Código (ej. CALIDAD)" value={areaCodigo} onChange={(e) => setAreaCodigo(e.target.value)} required />
            <input type="text" className="form-control" style={{ maxWidth: 260 }} placeholder="Nombre del área" value={areaNombre} onChange={(e) => setAreaNombre(e.target.value)} required />
            <button type="submit" className="btn btn-primary btn-sm"><Plus size={14} /> Agregar Área</button>
          </form>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {(catalogos?.areas || []).map((a) => (
              <span key={a.id} className="badge badge-muted">{a.codigo} · {a.nombre}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
