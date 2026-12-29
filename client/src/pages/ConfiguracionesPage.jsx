import { useEffect, useState, useCallback } from 'react';
import { Save, Mail, MessageSquare, Plus, Trash2, Bell, Pencil, Check, X, UserPlus, UserX, UserCheck, AlertTriangle } from 'lucide-react';
import { plannerApi } from '../services/api';
import { useAuth } from '../config/AuthContext';
import { useDialog } from '../config/DialogContext';
import { Modal } from '../components/Modal';
import { subscribeToWebPush } from '../services/pushClient';

export function ConfiguracionesPage() {
  const { user: currentUser } = useAuth();
  const { showAlert, showConfirm } = useDialog();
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

  // Nueva área / edición
  const [areaCodigo, setAreaCodigo] = useState('');
  const [areaNombre, setAreaNombre] = useState('');
  const [editingAreaId, setEditingAreaId] = useState(null);
  const [editingAreaNombre, setEditingAreaNombre] = useState('');

  // Listas desplegables (esquema_campos_json)
  const [selectedTipoListId, setSelectedTipoListId] = useState('');
  const [newOptionByField, setNewOptionByField] = useState({});
  const [editingOpt, setEditingOpt] = useState(null); // { tipoId, fieldKey, oldValue, newValue }

  // Tipos de solicitud
  const [tipoCodigo, setTipoCodigo] = useState('');
  const [tipoNombre, setTipoNombre] = useState('');
  const [tipoCategoria, setTipoCategoria] = useState('software');
  const [tipoSla, setTipoSla] = useState('24');
  const [editingTipoId, setEditingTipoId] = useState(null);
  const [editingTipoNombre, setEditingTipoNombre] = useState('');
  const [editingTipoSla, setEditingTipoSla] = useState('24');

  // CRUD Usuarios (alta / edición)
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null); // null = alta nueva
  const [usrNombre, setUsrNombre] = useState('');
  const [usrEmail, setUsrEmail] = useState('');
  const [usrAreaId, setUsrAreaId] = useState('');
  const [usrRolBase, setUsrRolBase] = useState('solicitante');
  const [usrSysadmin, setUsrSysadmin] = useState(false);
  const [savingUser, setSavingUser] = useState(false);

  // Zona de Peligro (Danger Area) — solo sysadmin
  const isSysadmin = Boolean(currentUser?.es_sysadmin || currentUser?.roles?.includes('sysadmin'));
  const [resetSummary, setResetSummary] = useState(null);
  const [dangerOpts, setDangerOpts] = useState({
    incluir_solicitudes: false,
    incluir_items_agiles: false,
    incluir_sprints: false,
    incluir_objetivos: false,
    incluir_notificaciones_log: false
  });
  const [dangerModalOpen, setDangerModalOpen] = useState(false);
  const [dangerConfirmText, setDangerConfirmText] = useState('');
  const [executingDangerReset, setExecutingDangerReset] = useState(false);

  const loadAll = useCallback(async () => {
    const [cfgData, cats, usrs, notifs, rules, rSum] = await Promise.all([
      plannerApi.getConfiguraciones(),
      plannerApi.getCatalogos(),
      plannerApi.listUsuarios(),
      plannerApi.listNotificadores(),
      plannerApi.listReglasAprobacion(),
      isSysadmin ? plannerApi.getResetSummary().catch(() => null) : Promise.resolve(null)
    ]);

    setCatalogos(cats);
    setUsuarios(usrs);
    setNotificadores(notifs);
    setReglas(rules);
    if (rSum) setResetSummary(rSum);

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
    if ((cats?.tipos_solicitud || []).length > 0 && !selectedTipoListId) {
      const firstWithSelect = cats.tipos_solicitud.find((t) =>
        (t.esquema_campos_json || []).some((f) => f.type === 'select')
      );
      setSelectedTipoListId(String((firstWithSelect || cats.tipos_solicitud[0]).id));
    }
  }, [notUserId, selectedTipoListId, isSysadmin]);

  const anyDangerSelected =
    dangerOpts.incluir_solicitudes ||
    dangerOpts.incluir_items_agiles ||
    dangerOpts.incluir_sprints ||
    dangerOpts.incluir_objetivos ||
    dangerOpts.incluir_notificaciones_log;

  const toggleDangerOpt = (key, checked) => {
    setDangerOpts((prev) => {
      const next = { ...prev, [key]: checked };
      // Objetivos e historial de informes/notificaciones solo se habilitan cuando se borran ítems ágiles
      if (key === 'incluir_items_agiles' && !checked) {
        next.incluir_objetivos = false;
        next.incluir_notificaciones_log = false;
      }
      return next;
    });
  };

  const handleConfirmDangerReset = async (e) => {
    e.preventDefault();
    if (dangerConfirmText.trim().toLowerCase() !== 'vaciar') return;
    setExecutingDangerReset(true);
    try {
      const res = await plannerApi.resetOperationalData({
        ...dangerOpts,
        confirmacion: dangerConfirmText.trim()
      });
      setDangerModalOpen(false);
      setDangerConfirmText('');
      setDangerOpts({
        incluir_solicitudes: false,
        incluir_items_agiles: false,
        incluir_sprints: false,
        incluir_objetivos: false,
        incluir_notificaciones_log: false
      });
      if (res?.resumen_actual) setResetSummary(res.resumen_actual);
      const del = res?.eliminados || {};
      await showAlert({
        title: 'Reinicio operativo completado',
        message: `Datos vaciados correctamente:\n• Solicitudes: ${del.solicitudes ?? 0}\n• Tareas/Épicas/Subtareas: ${del.items_agiles ?? 0}\n• Novedades: ${del.novedades ?? 0}\n• Adjuntos: ${del.adjuntos ?? 0}\n• Sprints: ${del.sprints ?? 0}\n• Objetivos: ${del.objetivos ?? 0}\n• Historial de informes/notificaciones: ${del.notificaciones_log ?? 0}\n\nLas tablas maestras, usuarios, configuraciones y la auditoría se mantuvieron intactos.`,
        variant: 'success'
      });
      await loadAll();
    } catch (err) {
      await showAlert({
        title: 'No se pudo reiniciar',
        message: err?.response?.data?.error || err.message,
        variant: 'error'
      });
    } finally {
      setExecutingDangerReset(false);
    }
  };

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

  const resolveBaseRole = (roles = []) => {
    const mapped = roles.map((r) => (r === 'helpdesk' ? 'hardware' : r === 'proyectos' ? 'software' : r));
    for (const code of ['software', 'hardware', 'gerencia', 'responsable', 'solicitante']) {
      if (mapped.includes(code)) return code;
    }
    return mapped.includes('sysadmin') ? 'software' : 'solicitante';
  };

  const handleBaseRoleChange = async (usr, newBaseRole) => {
    try {
      const nextRoles = newBaseRole === 'software' && usr.roles.includes('sysadmin')
        ? ['software', 'sysadmin']
        : [newBaseRole];
      await plannerApi.updateUsuario(usr.id, { roles: nextRoles });
      await loadAll();
    } catch (err) {
      await showAlert({ title: 'Error al actualizar rol', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const handleToggleSysadmin = async (usr, checked) => {
    try {
      const nextRoles = checked ? ['software', 'sysadmin'] : ['software'];
      await plannerApi.updateUsuario(usr.id, { roles: nextRoles });
      await loadAll();
    } catch (err) {
      await showAlert({ title: 'Error al actualizar permisos', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const openNewUserModal = () => {
    setEditingUser(null);
    setUsrNombre('');
    setUsrEmail('');
    setUsrAreaId('');
    setUsrRolBase('solicitante');
    setUsrSysadmin(false);
    setUserModalOpen(true);
  };

  const openEditUserModal = (usr) => {
    const base = resolveBaseRole(usr.roles || []);
    setEditingUser(usr);
    setUsrNombre(usr.nombre || '');
    setUsrEmail(usr.email || '');
    setUsrAreaId(usr.area_id ? String(usr.area_id) : '');
    setUsrRolBase(base);
    setUsrSysadmin(base === 'software' && (usr.roles || []).includes('sysadmin'));
    setUserModalOpen(true);
  };

  const handleSaveUserModal = async (e) => {
    e.preventDefault();
    setSavingUser(true);
    try {
      const roles = usrRolBase === 'software' && usrSysadmin ? ['software', 'sysadmin'] : [usrRolBase];
      const payload = {
        nombre: usrNombre.trim(),
        email: usrEmail.trim().toLowerCase(),
        area_id: usrAreaId ? Number(usrAreaId) : null,
        roles
      };
      if (editingUser) {
        await plannerApi.updateUsuario(editingUser.id, payload);
      } else {
        await plannerApi.createUsuario(payload);
      }
      setUserModalOpen(false);
      await loadAll();
      await showAlert({
        title: editingUser ? 'Usuario actualizado' : 'Usuario creado',
        message: editingUser
          ? `Se actualizaron los datos de ${payload.nombre}.`
          : `Se dio de alta a ${payload.nombre} (${payload.email}).`,
        variant: 'success'
      });
    } catch (err) {
      await showAlert({
        title: editingUser ? 'No se pudo actualizar' : 'No se pudo crear el usuario',
        message: err?.response?.data?.error || err.message,
        variant: 'warning'
      });
    } finally {
      setSavingUser(false);
    }
  };

  const handleToggleUserActive = async (usr) => {
    const nextActivo = !usr.activo;
    try {
      await plannerApi.updateUsuario(usr.id, { activo: nextActivo });
      await loadAll();
    } catch (err) {
      await showAlert({
        title: 'Error',
        message: err?.response?.data?.error || err.message,
        variant: 'error'
      });
    }
  };

  const handleDeleteUser = async (usr) => {
    const ok = await showConfirm({
      title: `Eliminar usuario ${usr.nombre}`,
      message: `¿Seguro que deseás eliminar a ${usr.nombre} (${usr.email})?\nSi posee historial asociado, el sistema bloqueará la eliminación para preservar la integridad referencial.`,
      warningNote: 'Esta acción no se puede deshacer. Como alternativa para usuarios con historial, podés desactivarlos.',
      variant: 'danger',
      confirmText: 'Eliminar'
    });
    if (!ok) return;
    try {
      await plannerApi.deleteUsuario(usr.id);
      await loadAll();
    } catch (err) {
      const msg = err?.response?.data?.error || err.message;
      await showAlert({
        title: 'No se puede eliminar',
        message: msg,
        variant: 'warning'
      });
    }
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
    try {
      await plannerApi.createArea({ codigo: areaCodigo, nombre: areaNombre });
      setAreaCodigo('');
      setAreaNombre('');
      await loadAll();
    } catch (err) {
      await showAlert({ title: 'No se pudo crear el área', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const handleSaveAreaEdit = async (id) => {
    const clean = editingAreaNombre.trim();
    if (!clean) return;
    try {
      await plannerApi.updateArea(id, { nombre: clean });
      setEditingAreaId(null);
      await loadAll();
    } catch (err) {
      await showAlert({ title: 'Error al actualizar área', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const handleDeleteArea = async (area) => {
    const ok = await showConfirm({
      title: 'Eliminar área',
      message: `¿Seguro que deseás eliminar el área "${area.nombre}"? Si está asignada en solicitudes, usuarios o reglas, el sistema lo impedirá.`,
      variant: 'danger',
      confirmText: 'Eliminar'
    });
    if (!ok) return;
    try {
      await plannerApi.deleteArea(area.id);
      await loadAll();
    } catch (err) {
      await showAlert({ title: 'No se puede eliminar', message: err?.response?.data?.error || err.message, variant: 'warning' });
    }
  };

  const handleAddOption = async (e, tipoId, fieldKey) => {
    e.preventDefault();
    const key = `${tipoId}:${fieldKey}`;
    const value = String(newOptionByField[key] || '').trim();
    if (!value) return;
    try {
      await plannerApi.addTipoCampoOption(tipoId, fieldKey, value);
      setNewOptionByField((prev) => ({ ...prev, [key]: '' }));
      await loadAll();
    } catch (err) {
      await showAlert({ title: 'No se pudo agregar la opción', message: err?.response?.data?.error || err.message, variant: 'warning' });
    }
  };

  const handleSaveOptionEdit = async () => {
    if (!editingOpt) return;
    const cleanNew = String(editingOpt.newValue || '').trim();
    if (!cleanNew || cleanNew === editingOpt.oldValue) {
      setEditingOpt(null);
      return;
    }
    try {
      await plannerApi.updateTipoCampoOption(editingOpt.tipoId, editingOpt.fieldKey, editingOpt.oldValue, cleanNew);
      setEditingOpt(null);
      await loadAll();
    } catch (err) {
      await showAlert({ title: 'No se pudo renombrar la opción', message: err?.response?.data?.error || err.message, variant: 'warning' });
    }
  };

  const handleDeleteOption = async (tipoId, fieldKey, value) => {
    const ok = await showConfirm({
      title: 'Eliminar opción',
      message: `¿Eliminar la opción "${value}"? Si alguna solicitud la tiene asignada, el sistema lo impedirá.`,
      variant: 'danger',
      confirmText: 'Eliminar'
    });
    if (!ok) return;
    try {
      await plannerApi.deleteTipoCampoOption(tipoId, fieldKey, value);
      await loadAll();
    } catch (err) {
      await showAlert({ title: 'Opción en uso', message: err?.response?.data?.error || err.message, variant: 'warning' });
    }
  };

  const handleAddTipo = async (e) => {
    e.preventDefault();
    try {
      await plannerApi.createTipoSolicitud({
        codigo: tipoCodigo,
        nombre: tipoNombre,
        categoria: tipoCategoria,
        sla_horas_objetivo: Number(tipoSla || 24),
        esquema_campos_json: []
      });
      setTipoCodigo('');
      setTipoNombre('');
      setTipoSla('24');
      await loadAll();
    } catch (err) {
      await showAlert({ title: 'Error al crear tipo', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const handleSaveTipoEdit = async (id) => {
    const clean = editingTipoNombre.trim();
    if (!clean) return;
    try {
      await plannerApi.updateTipoSolicitud(id, { nombre: clean, sla_horas_objetivo: Number(editingTipoSla || 24) });
      setEditingTipoId(null);
      await loadAll();
    } catch (err) {
      await showAlert({ title: 'Error al actualizar tipo', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const handleDeleteTipo = async (tipo) => {
    const ok = await showConfirm({
      title: 'Eliminar tipo de solicitud',
      message: `¿Eliminar "${tipo.nombre}"? Si está usado en solicitudes o reglas de aprobación, el sistema lo impedirá.`,
      variant: 'danger',
      confirmText: 'Eliminar'
    });
    if (!ok) return;
    try {
      await plannerApi.deleteTipoSolicitud(tipo.id);
      if (String(tipo.id) === selectedTipoListId) setSelectedTipoListId('');
      await loadAll();
    } catch (err) {
      await showAlert({ title: 'No se puede eliminar', message: err?.response?.data?.error || err.message, variant: 'warning' });
    }
  };

  const tiposList = catalogos?.tipos_solicitud || [];
  const selectedTipoObj = tiposList.find((t) => String(t.id) === String(selectedTipoListId)) || null;
  const selectFields = (selectedTipoObj?.esquema_campos_json || []).filter((f) => f.type === 'select');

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
          Usuarios y Rol
        </button>
        <button type="button" className={`tab-btn ${tab === 'notificadores' ? 'active' : ''}`} onClick={() => setTab('notificadores')}>
          Notificadores y Aprobaciones
        </button>
        <button type="button" className={`tab-btn ${tab === 'catalogos' ? 'active' : ''}`} onClick={() => setTab('catalogos')}>
          Catálogos y Listas
        </button>
        {isSysadmin && (
          <button
            type="button"
            className={`tab-btn danger-tab-btn ${tab === 'peligro' ? 'active' : ''}`}
            onClick={() => setTab('peligro')}
            data-testid="tab-danger-area"
          >
            <AlertTriangle size={14} /> Zona de Peligro
          </button>
        )}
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
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
            <div>
              <h3 style={{ margin: 0 }}>Usuarios, Áreas y Rol Exclusivo</h3>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', margin: '4px 0 0' }}>
                Cada usuario tiene un único rol base. Solo el rol <strong>Software y Consultoría</strong> puede activar permisos de <strong>Sysadmin</strong>.
              </p>
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={openNewUserModal} data-testid="btn-new-user">
              <UserPlus size={15} /> Nuevo Usuario
            </button>
          </div>
          {usuarios.map((u) => {
            const baseRole = resolveBaseRole(u.roles || []);
            const isSysadminFlag = (u.roles || []).includes('sysadmin');
            const isSelf = Number(currentUser?.id) === Number(u.id);
            return (
              <div
                key={u.id}
                className={`user-row-card ${u.activo === false ? 'inactive' : ''}`}
                data-testid={`user-row-${u.id}`}
              >
                <div className="user-row-identity">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <strong>{u.nombre}</strong>
                    {u.es_externo && <span className="badge badge-media">Externo</span>}
                    {u.activo === false && <span className="badge badge-muted">Inactivo</span>}
                  </div>
                  <div className="user-row-email">{u.email}</div>
                </div>

                <div className="user-row-controls">
                  <div className="user-row-line">
                    <span className="user-row-line-label">Área</span>
                    <select
                      className="form-control user-row-select"
                      value={u.area_id || ''}
                      aria-label={`Área de ${u.nombre}`}
                      onChange={(e) => plannerApi.updateUsuario(u.id, { area_id: e.target.value ? Number(e.target.value) : null }).then(loadAll)}
                    >
                      <option value="">Sin área</option>
                      {(catalogos?.areas || []).map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
                    </select>
                  </div>

                  <div className="user-row-line">
                    <span className="user-row-line-label">Rol</span>
                    <div className="user-row-role-wrap">
                      <select
                        className="form-control user-row-select"
                        value={baseRole}
                        aria-label={`Rol de ${u.nombre}`}
                        onChange={(e) => handleBaseRoleChange(u, e.target.value)}
                      >
                        <option value="solicitante">Solicitante</option>
                        <option value="responsable">Responsable</option>
                        <option value="hardware" disabled={Boolean(u.es_externo)}>Hardware, Redes e Infraestructura (Técnico)</option>
                        <option value="software" disabled={Boolean(u.es_externo)}>Software y Consultoría (Desarrollo)</option>
                        <option value="gerencia" disabled={Boolean(u.es_externo)}>Gerencia</option>
                      </select>
                      {baseRole === 'software' && (
                        <label className="user-row-sysadmin-check">
                          <input
                            type="checkbox"
                            checked={isSysadminFlag}
                            onChange={(e) => handleToggleSysadmin(u, e.target.checked)}
                          />
                          Sysadmin
                        </label>
                      )}
                    </div>
                  </div>

                  <div className="user-row-actions">
                    <div className="user-row-actions-left">
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 30, height: 30 }}
                        title="Editar usuario"
                        aria-label={`Editar usuario ${u.nombre}`}
                        onClick={() => openEditUserModal(u)}
                      >
                        <Pencil size={14} />
                      </button>
                      {!isSelf && (
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 30, height: 30 }}
                          title={u.activo === false ? 'Reactivar usuario' : 'Inactivar usuario'}
                          aria-label={u.activo === false ? `Reactivar usuario ${u.nombre}` : `Inactivar usuario ${u.nombre}`}
                          onClick={() => handleToggleUserActive(u)}
                        >
                          {u.activo === false ? <UserCheck size={14} /> : <UserX size={14} />}
                        </button>
                      )}
                    </div>
                    {!isSelf && (
                      <button
                        type="button"
                        className="icon-btn icon-btn-user-delete"
                        style={{ width: 30, height: 30 }}
                        title="Eliminar usuario"
                        aria-label={`Eliminar usuario ${u.nombre}`}
                        onClick={() => handleDeleteUser(u)}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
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
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Bloque 1: Listas desplegables dinámicas */}
          <div className="card" data-testid="catalogos-listas-card">
            <h3 style={{ marginTop: 0 }}>Listas Desplegables de Solicitudes</h3>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: 0 }}>
              Editá las opciones de campos como <strong>Sistema / Aplicación afectada</strong> o{' '}
              <strong>Cantidad de usuarios impactados</strong>. No se permite eliminar opciones que ya estén asignadas en solicitudes.
            </p>
            <div className="form-field" style={{ maxWidth: 420, marginBottom: 14 }}>
              <label className="form-label" htmlFor="cfg-tipo-lista-select">Tipo de Solicitud</label>
              <select
                id="cfg-tipo-lista-select"
                className="form-control"
                value={selectedTipoListId}
                onChange={(e) => setSelectedTipoListId(e.target.value)}
              >
                {tiposList.map((t) => (
                  <option key={t.id} value={t.id}>{t.codigo} · {t.nombre}</option>
                ))}
              </select>
            </div>

            {selectFields.length === 0 ? (
              <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
                Este tipo de solicitud no tiene listas desplegables configuradas.
              </div>
            ) : (
              <div className="grid-2">
                {selectFields.map((field) => {
                  const inputKey = `${selectedTipoObj.id}:${field.key}`;
                  return (
                    <div
                      key={inputKey}
                      style={{ padding: 12, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface-hover)' }}
                    >
                      <div style={{ fontWeight: 700, marginBottom: 2 }}>{field.label}</div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: 10 }}>
                        Campo: <code>{field.key}</code>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
                        {(field.options || []).map((opt) => {
                          const isEditing =
                            editingOpt?.tipoId === selectedTipoObj.id &&
                            editingOpt?.fieldKey === field.key &&
                            editingOpt?.oldValue === opt;
                          return (
                            <div
                              key={opt}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 6,
                                padding: '6px 8px',
                                borderRadius: 8,
                                background: 'var(--surface)',
                                border: '1px solid var(--border)'
                              }}
                            >
                              {isEditing ? (
                                <>
                                  <input
                                    type="text"
                                    className="form-control"
                                    style={{ minHeight: 28, padding: '2px 8px', fontSize: '0.82rem', flex: 1 }}
                                    value={editingOpt.newValue}
                                    autoFocus
                                    onChange={(e) => setEditingOpt((prev) => ({ ...prev, newValue: e.target.value }))}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        handleSaveOptionEdit();
                                      } else if (e.key === 'Escape') {
                                        setEditingOpt(null);
                                      }
                                    }}
                                  />
                                  <button type="button" className="icon-btn" style={{ width: 26, height: 26 }} onClick={handleSaveOptionEdit} aria-label="Guardar opción">
                                    <Check size={13} />
                                  </button>
                                  <button type="button" className="icon-btn" style={{ width: 26, height: 26 }} onClick={() => setEditingOpt(null)} aria-label="Cancelar edición">
                                    <X size={13} />
                                  </button>
                                </>
                              ) : (
                                <>
                                  <span style={{ fontSize: '0.84rem', flex: 1 }}>{opt}</span>
                                  <button
                                    type="button"
                                    className="icon-btn"
                                    style={{ width: 26, height: 26 }}
                                    onClick={() => setEditingOpt({ tipoId: selectedTipoObj.id, fieldKey: field.key, oldValue: opt, newValue: opt })}
                                    aria-label={`Editar ${opt}`}
                                  >
                                    <Pencil size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    className="icon-btn"
                                    style={{ width: 26, height: 26 }}
                                    onClick={() => handleDeleteOption(selectedTipoObj.id, field.key, opt)}
                                    aria-label={`Eliminar ${opt}`}
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                </>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <form onSubmit={(e) => handleAddOption(e, selectedTipoObj.id, field.key)} style={{ display: 'flex', gap: 6 }}>
                        <input
                          type="text"
                          className="form-control"
                          style={{ minHeight: 32, fontSize: '0.82rem', flex: 1 }}
                          placeholder="Nueva opción..."
                          value={newOptionByField[inputKey] || ''}
                          onChange={(e) => setNewOptionByField((prev) => ({ ...prev, [inputKey]: e.target.value }))}
                          required
                        />
                        <button type="submit" className="btn btn-primary btn-sm">
                          <Plus size={13} /> Agregar
                        </button>
                      </form>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bloque 2: Áreas Corporativas */}
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Áreas Corporativas</h3>
            <form onSubmit={handleAddArea} className="filter-bar">
              <input type="text" className="form-control" style={{ maxWidth: 160 }} placeholder="Código (ej. CALIDAD)" value={areaCodigo} onChange={(e) => setAreaCodigo(e.target.value)} required />
              <input type="text" className="form-control" style={{ maxWidth: 260 }} placeholder="Nombre del área" value={areaNombre} onChange={(e) => setAreaNombre(e.target.value)} required />
              <button type="submit" className="btn btn-primary btn-sm"><Plus size={14} /> Agregar Área</button>
            </form>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {(catalogos?.areas || []).map((a) => (
                <div
                  key={a.id}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '8px 10px', borderRadius: 10, background: 'var(--surface-hover)' }}
                >
                  {editingAreaId === a.id ? (
                    <>
                      <span className="badge badge-muted">{a.codigo}</span>
                      <input
                        type="text"
                        className="form-control"
                        style={{ minHeight: 28, padding: '2px 8px', fontSize: '0.84rem', flex: 1 }}
                        value={editingAreaNombre}
                        autoFocus
                        onChange={(e) => setEditingAreaNombre(e.target.value)}
                      />
                      <button type="button" className="icon-btn" style={{ width: 28, height: 28 }} onClick={() => handleSaveAreaEdit(a.id)} aria-label="Guardar área">
                        <Check size={14} />
                      </button>
                      <button type="button" className="icon-btn" style={{ width: 28, height: 28 }} onClick={() => setEditingAreaId(null)} aria-label="Cancelar">
                        <X size={14} />
                      </button>
                    </>
                  ) : (
                    <>
                      <div style={{ fontSize: '0.86rem' }}>
                        <span className="badge badge-muted" style={{ marginRight: 8 }}>{a.codigo}</span>
                        <strong>{a.nombre}</strong>
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 28, height: 28 }}
                          onClick={() => { setEditingAreaId(a.id); setEditingAreaNombre(a.nombre); }}
                          aria-label={`Editar área ${a.nombre}`}
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 28, height: 28 }}
                          onClick={() => handleDeleteArea(a)}
                          aria-label={`Eliminar área ${a.nombre}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Bloque 3: Tipos de Solicitud */}
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Tipos de Solicitud</h3>
            <form onSubmit={handleAddTipo} className="filter-bar">
              <input type="text" className="form-control" style={{ maxWidth: 160 }} placeholder="Código" value={tipoCodigo} onChange={(e) => setTipoCodigo(e.target.value)} required />
              <input type="text" className="form-control" style={{ maxWidth: 240 }} placeholder="Nombre del tipo" value={tipoNombre} onChange={(e) => setTipoNombre(e.target.value)} required />
              <select className="form-control" style={{ maxWidth: 160 }} value={tipoCategoria} onChange={(e) => setTipoCategoria(e.target.value)}>
                <option value="software">Software</option>
                <option value="hardware">Hardware</option>
                <option value="soporte">Soporte</option>
                <option value="proyecto">Proyecto</option>
              </select>
              <input type="number" min="1" max="2000" className="form-control" style={{ maxWidth: 110 }} placeholder="SLA (hs)" value={tipoSla} onChange={(e) => setTipoSla(e.target.value)} />
              <button type="submit" className="btn btn-primary btn-sm"><Plus size={14} /> Agregar Tipo</button>
            </form>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {tiposList.map((t) => (
                <div
                  key={t.id}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '8px 10px', borderRadius: 10, background: 'var(--surface-hover)' }}
                >
                  {editingTipoId === t.id ? (
                    <>
                      <span className="badge badge-muted">{t.codigo}</span>
                      <input type="text" className="form-control" style={{ minHeight: 28, padding: '2px 8px', fontSize: '0.84rem', flex: 1 }} value={editingTipoNombre} onChange={(e) => setEditingTipoNombre(e.target.value)} />
                      <input type="number" min="1" max="2000" className="form-control" style={{ minHeight: 28, padding: '2px 8px', fontSize: '0.84rem', maxWidth: 90 }} value={editingTipoSla} onChange={(e) => setEditingTipoSla(e.target.value)} />
                      <button type="button" className="icon-btn" style={{ width: 28, height: 28 }} onClick={() => handleSaveTipoEdit(t.id)} aria-label="Guardar tipo">
                        <Check size={14} />
                      </button>
                      <button type="button" className="icon-btn" style={{ width: 28, height: 28 }} onClick={() => setEditingTipoId(null)} aria-label="Cancelar">
                        <X size={14} />
                      </button>
                    </>
                  ) : (
                    <>
                      <div style={{ fontSize: '0.86rem' }}>
                        <span className="badge badge-muted" style={{ marginRight: 8 }}>{t.codigo}</span>
                        <strong>{t.nombre}</strong>
                        <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginLeft: 8 }}>
                          {t.categoria} · SLA {t.sla_horas_objetivo}h
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 28, height: 28 }}
                          onClick={() => { setEditingTipoId(t.id); setEditingTipoNombre(t.nombre); setEditingTipoSla(String(t.sla_horas_objetivo || 24)); }}
                          aria-label={`Editar tipo ${t.nombre}`}
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 28, height: 28 }}
                          onClick={() => handleDeleteTipo(t)}
                          aria-label={`Eliminar tipo ${t.nombre}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <Modal
        isOpen={userModalOpen}
        onClose={() => setUserModalOpen(false)}
        title={editingUser ? `Editar usuario: ${editingUser.nombre}` : 'Nuevo Usuario'}
      >
        <form onSubmit={handleSaveUserModal}>
          <div className="form-field" style={{ marginBottom: 12 }}>
            <label className="form-label" htmlFor="usr-nombre">Nombre y Apellido *</label>
            <input
              id="usr-nombre"
              type="text"
              className="form-control"
              value={usrNombre}
              onChange={(e) => setUsrNombre(e.target.value)}
              placeholder="Ej: Juan Pérez"
              required
            />
          </div>
          <div className="form-field" style={{ marginBottom: 12 }}>
            <label className="form-label" htmlFor="usr-email">Email corporativo o externo *</label>
            <input
              id="usr-email"
              type="email"
              className="form-control"
              value={usrEmail}
              onChange={(e) => {
                const nextEmail = e.target.value;
                setUsrEmail(nextEmail);
                const corpDomain = (currentUser?.email || '').split('@')[1]?.toLowerCase();
                const typedDomain = nextEmail.trim().toLowerCase().split('@')[1];
                if (corpDomain && typedDomain && typedDomain !== corpDomain && !['solicitante', 'responsable'].includes(usrRolBase)) {
                  setUsrRolBase('responsable');
                  setUsrSysadmin(false);
                }
              }}
              placeholder="jperez@donyeyo.com.ar o contacto@empresa.com"
              required
            />
            {(() => {
              const corpDomain = (currentUser?.email || '').split('@')[1]?.toLowerCase();
              const typedDomain = usrEmail.trim().toLowerCase().split('@')[1];
              if (corpDomain && typedDomain && typedDomain !== corpDomain) {
                return (
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 4 }}>
                    Usuario externo: solo podrá tener rol <strong>Solicitante</strong> o <strong>Responsable</strong>.
                  </div>
                );
              }
              return null;
            })()}
          </div>
          <div className="form-grid" style={{ marginBottom: 12 }}>
            <div className="form-field">
              <label className="form-label" htmlFor="usr-area">Área</label>
              <select
                id="usr-area"
                className="form-control"
                value={usrAreaId}
                onChange={(e) => setUsrAreaId(e.target.value)}
              >
                <option value="">Sin área</option>
                {(catalogos?.areas || []).map((a) => (
                  <option key={a.id} value={a.id}>{a.nombre}</option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="usr-rol">Rol *</label>
              <select
                id="usr-rol"
                className="form-control"
                value={usrRolBase}
                onChange={(e) => {
                  const next = e.target.value;
                  setUsrRolBase(next);
                  if (next !== 'software') setUsrSysadmin(false);
                }}
                required
              >
                <option value="solicitante">Solicitante</option>
                <option value="responsable">Responsable</option>
                {(() => {
                  const corpDomain = (currentUser?.email || '').split('@')[1]?.toLowerCase();
                  const typedDomain = usrEmail.trim().toLowerCase().split('@')[1];
                  const isExt = Boolean(corpDomain && typedDomain && typedDomain !== corpDomain);
                  return (
                    <>
                      <option value="hardware" disabled={isExt}>Hardware, Redes e Infraestructura (Técnico)</option>
                      <option value="software" disabled={isExt}>Software y Consultoría (Desarrollo)</option>
                      <option value="gerencia" disabled={isExt}>Gerencia</option>
                    </>
                  );
                })()}
              </select>
            </div>
          </div>
          {usrRolBase === 'software' && (
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: '0.86rem', fontWeight: 600, marginBottom: 12, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={usrSysadmin}
                onChange={(e) => setUsrSysadmin(e.target.checked)}
              />
              Otorgar permisos de Sysadmin
            </label>
          )}
          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setUserModalOpen(false)}>Cancelar</button>
            <button type="submit" className="btn btn-primary" disabled={savingUser}>
              {savingUser ? 'Guardando...' : editingUser ? 'Guardar cambios' : 'Crear usuario'}
            </button>
          </div>
        </form>
      </Modal>

      {isSysadmin && tab === 'peligro' && (
        <div className="card danger-zone-card" data-testid="danger-area-panel">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <AlertTriangle size={22} color="#dc2626" />
            <div>
              <h3 style={{ margin: 0, color: '#dc2626' }}>Zona de Peligro · Reinicio Operativo</h3>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Acción irreversible exclusiva de Sysadmin. Permite vaciar datos operativos seleccionados.
              </div>
            </div>
          </div>

          <div className="alert-box alert-warning" style={{ marginBottom: 16 }}>
            <AlertTriangle size={18} />
            <span>
              <strong>NO se eliminarán:</strong> usuarios, roles, áreas, tipos de solicitud, listas desplegables, reglas de aprobación, notificadores, configuraciones ni <strong>Auditoría</strong> ({resetSummary?.auditoria ?? '—'} registros). La tabla de auditoría <strong>nunca se vacía</strong> y dejará constancia de este reinicio.
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18 }}>
            <label className="danger-option-row">
              <input
                type="checkbox"
                checked={dangerOpts.incluir_solicitudes}
                onChange={(e) => toggleDangerOpt('incluir_solicitudes', e.target.checked)}
                data-testid="danger-opt-solicitudes"
              />
              <div style={{ flex: 1 }}>
                <strong>Solicitudes</strong>
                <div className="danger-option-desc">Ingresos pendientes y en seguimiento, junto con sus comentarios, autorizadores y adjuntos.</div>
              </div>
              <span className="badge badge-muted">{resetSummary?.solicitudes ?? 0} reg.</span>
            </label>

            <label className="danger-option-row">
              <input
                type="checkbox"
                checked={dangerOpts.incluir_items_agiles}
                onChange={(e) => toggleDangerOpt('incluir_items_agiles', e.target.checked)}
                data-testid="danger-opt-agiles"
              />
              <div style={{ flex: 1 }}>
                <strong>Tareas, Épicas y Subtareas</strong>
                <div className="danger-option-desc">Elementos del Backlog y Tablero, junto con sus comentarios, relaciones y adjuntos.</div>
              </div>
              <span className="badge badge-muted">{resetSummary?.items_agiles ?? 0} reg.</span>
            </label>

            <label className="danger-option-row">
              <input
                type="checkbox"
                checked={dangerOpts.incluir_sprints}
                onChange={(e) => toggleDangerOpt('incluir_sprints', e.target.checked)}
                data-testid="danger-opt-sprints"
              />
              <div style={{ flex: 1 }}>
                <strong>Sprints</strong>
                <div className="danger-option-desc">Elimina todos los sprints (si no se borran las tareas, se desvinculan del sprint automáticamente).</div>
              </div>
              <span className="badge badge-muted">{resetSummary?.sprints ?? 0} reg.</span>
            </label>

            <label className={`danger-option-row ${!dangerOpts.incluir_items_agiles ? 'disabled' : ''}`}>
              <input
                type="checkbox"
                checked={dangerOpts.incluir_objetivos}
                disabled={!dangerOpts.incluir_items_agiles}
                onChange={(e) => toggleDangerOpt('incluir_objetivos', e.target.checked)}
                data-testid="danger-opt-objetivos"
              />
              <div style={{ flex: 1 }}>
                <strong>Objetivos</strong>
                <div className="danger-option-desc">
                  Elimina objetivos, propietarios, novedades y vínculos.
                  {!dangerOpts.incluir_items_agiles && ' (Requiere seleccionar Tareas, Épicas y Subtareas)'}
                </div>
              </div>
              <span className="badge badge-muted">{resetSummary?.objetivos ?? 0} reg.</span>
            </label>

            <label className={`danger-option-row ${!dangerOpts.incluir_items_agiles ? 'disabled' : ''}`}>
              <input
                type="checkbox"
                checked={dangerOpts.incluir_notificaciones_log}
                disabled={!dangerOpts.incluir_items_agiles}
                onChange={(e) => toggleDangerOpt('incluir_notificaciones_log', e.target.checked)}
                data-testid="danger-opt-informes"
              />
              <div style={{ flex: 1 }}>
                <strong>Historial de informes y notificaciones</strong>
                <div className="danger-option-desc">
                  Vacía el registro de envíos de informes, emails, Teams y Push (los reportes dinámicos se recalculan según los datos vigentes).
                  {!dangerOpts.incluir_items_agiles && ' (Requiere seleccionar Tareas, Épicas y Subtareas)'}
                </div>
              </div>
              <span className="badge badge-muted">{resetSummary?.notificaciones_log ?? 0} reg.</span>
            </label>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-danger"
              disabled={!anyDangerSelected}
              onClick={() => {
                setDangerConfirmText('');
                setDangerModalOpen(true);
              }}
              data-testid="danger-open-modal-btn"
            >
              <Trash2 size={15} /> Vaciar datos seleccionados...
            </button>
          </div>
        </div>
      )}

      <Modal
        isOpen={dangerModalOpen}
        onClose={() => !executingDangerReset && setDangerModalOpen(false)}
        title="Confirmar reinicio operativo"
        loading={executingDangerReset}
      >
        <form onSubmit={handleConfirmDangerReset} data-testid="danger-reset-modal">
          <div className="alert-box alert-danger" style={{ marginBottom: 12 }}>
            <AlertTriangle size={18} />
            <span>
              Esta acción es <strong>irreversible</strong> y quedará registrada en la Auditoría a nombre de <strong>{currentUser?.email}</strong>.
            </span>
          </div>

          <p style={{ fontSize: '0.88rem', marginTop: 0 }}>
            Se eliminarán los siguientes bloques de datos:
          </p>
          <ul style={{ fontSize: '0.85rem', marginTop: 0, marginBottom: 14 }}>
            {dangerOpts.incluir_solicitudes && <li><strong>Solicitudes</strong> ({resetSummary?.solicitudes ?? 0} registros + sus novedades y adjuntos)</li>}
            {dangerOpts.incluir_items_agiles && <li><strong>Tareas, Épicas y Subtareas</strong> ({resetSummary?.items_agiles ?? 0} registros + sus novedades y adjuntos)</li>}
            {dangerOpts.incluir_sprints && <li><strong>Sprints</strong> ({resetSummary?.sprints ?? 0} registros)</li>}
            {dangerOpts.incluir_objetivos && <li><strong>Objetivos</strong> ({resetSummary?.objetivos ?? 0} registros + novedades y vínculos)</li>}
            {dangerOpts.incluir_notificaciones_log && <li><strong>Historial de informes y notificaciones</strong> ({resetSummary?.notificaciones_log ?? 0} registros)</li>}
          </ul>

          <div className="form-field" style={{ marginBottom: 16 }}>
            <label className="form-label" htmlFor="danger-confirm-input">
              Para confirmar, escribí exactamente <strong>vaciar</strong>:
            </label>
            <input
              id="danger-confirm-input"
              data-testid="danger-confirm-input"
              type="text"
              className="form-control"
              value={dangerConfirmText}
              onChange={(e) => setDangerConfirmText(e.target.value)}
              placeholder="vaciar"
              autoComplete="off"
              autoFocus
            />
          </div>

          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setDangerModalOpen(false)}
              disabled={executingDangerReset}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="btn btn-danger"
              disabled={executingDangerReset || dangerConfirmText.trim().toLowerCase() !== 'vaciar'}
              data-testid="danger-confirm-submit"
            >
              <Trash2 size={14} /> {executingDangerReset ? 'Vaciando...' : 'Confirmar vaciado'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
