import axios from 'axios';
import {
  beginLoading,
  endLoading,
  withBlockingLoader,
  inferLoadingMessage
} from './loadingTracker';

const baseURL =
  import.meta.env.VITE_API_URL ||
  (import.meta.env.PROD ? '/api' : 'http://localhost:5000/api');

export const api = axios.create({
  baseURL,
  timeout: 25000
});

const MUTATION_METHODS = new Set(['post', 'put', 'patch', 'delete']);

api.interceptors.request.use((config) => {
  const method = String(config.method || 'get').toLowerCase();
  const url = String(config.url || '');
  if (
    MUTATION_METHODS.has(method) &&
    !config.silentLoading &&
    !url.includes('/notifications/subscribe')
  ) {
    const msg = config.loadingMessage || inferLoadingMessage(method, url);
    config._loadingId = beginLoading(msg, { immediate: Boolean(config.loadingImmediate) });
  }
  return config;
});

api.interceptors.response.use(
  (response) => {
    if (response?.config?._loadingId) {
      endLoading(response.config._loadingId);
    }
    return response;
  },
  (error) => {
    if (error?.config?._loadingId) {
      endLoading(error.config._loadingId);
    }
    return Promise.reject(error);
  }
);

const CATALOGOS_TTL_MS = 30000;
let catalogosCache = null;
let catalogosCacheExp = 0;
let catalogosInflight = null;

export function invalidateCatalogosCache() {
  catalogosCache = null;
  catalogosCacheExp = 0;
  catalogosInflight = null;
}

export const plannerApi = {
  getMe: () => api.get('/me').then((r) => r.data.user),
  getDashboard: (params = {}) => api.get('/dashboard', { params }).then((r) => r.data),
  getCatalogos: ({ force = false } = {}) => {
    if (!force && catalogosCache && Date.now() < catalogosCacheExp) {
      return Promise.resolve(catalogosCache);
    }
    if (!force && catalogosInflight) {
      return catalogosInflight;
    }
    catalogosInflight = api
      .get('/catalogos')
      .then((r) => {
        catalogosCache = r.data;
        catalogosCacheExp = Date.now() + CATALOGOS_TTL_MS;
        return r.data;
      })
      .finally(() => {
        catalogosInflight = null;
      });
    return catalogosInflight;
  },
  listDevUsers: () => api.get('/dev/users').then((r) => r.data.items),
  impersonateDevUser: (payload) => api.post('/dev/impersonate', payload).then((r) => r.data),
  listImpersonateUsers: (realToken) =>
    axios
      .get(`${baseURL}/impersonate/users`, {
        headers: { Authorization: `Bearer ${realToken}` },
        timeout: 25000
      })
      .then((r) => r.data.items),
  impersonateProdUser: (payload, realToken) =>
    withBlockingLoader('Cambiando sesión de usuario...', () =>
      axios
        .post(`${baseURL}/impersonate`, payload, {
          headers: { Authorization: `Bearer ${realToken}` },
          timeout: 25000
        })
        .then((r) => r.data)
    ),

  listSolicitudes: (params = {}) => api.get('/solicitudes', { params }).then((r) => r.data.items),
  getSolicitud: (id) => api.get(`/solicitudes/${id}`).then((r) => r.data.solicitud),
  createSolicitud: (payload) => api.post('/solicitudes', payload).then((r) => r.data),
  updateSolicitud: (id, payload) => api.patch(`/solicitudes/${id}`, payload).then((r) => r.data.solicitud),
  aprobarSolicitud: (id, comentario) => api.post(`/solicitudes/${id}/aprobar`, { comentario }).then((r) => r.data.solicitud),
  aprobarSistemas: (id, payload) => api.post(`/solicitudes/${id}/aprobar-sistemas`, payload).then((r) => r.data.solicitud),
  rechazarSolicitud: (id, comentario) => api.post(`/solicitudes/${id}/rechazar`, { comentario }).then((r) => r.data.solicitud),
  reabrirSolicitud: (id, payload = {}) => api.post(`/solicitudes/${id}/reabrir`, payload).then((r) => r.data.solicitud),
  setSolicitudAutorizadores: (id, payload) => api.put(`/solicitudes/${id}/autorizadores`, payload).then((r) => r.data),
  verifyEmailApproval: (token) =>
    axios.get(`${baseURL}/aprobaciones-email/verificar`, { params: { token }, timeout: 25000 }).then((r) => r.data),
  respondEmailApproval: (payload) =>
    withBlockingLoader('Registrando decisión...', () =>
      axios.post(`${baseURL}/aprobaciones-email/responder`, payload, { timeout: 25000 }).then((r) => r.data)
    ),
  downloadEmailApprovalAdjunto: (adjuntoId, token) =>
    axios.get(`${baseURL}/aprobaciones-email/adjunto/${adjuntoId}`, { params: { token }, responseType: 'blob', timeout: 25000 }),
  getSolicitudDeleteInfo: (id) => api.get(`/solicitudes/${id}/delete-info`).then((r) => r.data),
  deleteSolicitud: (id, { confirm_subtareas = false } = {}) =>
    api.delete(`/solicitudes/${id}`, {
      params: confirm_subtareas ? { confirm_subtareas: 1 } : undefined,
      data: { confirm_subtareas }
    }).then((r) => r.data),
  clonarSolicitud: (id, payload) => api.post(`/solicitudes/${id}/clonar`, payload).then((r) => r.data.solicitud),
  addRelacion: (id, payload) => api.post(`/solicitudes/${id}/relaciones`, payload).then((r) => r.data.relacion),
  deleteRelacion: (id, relId) => api.delete(`/solicitudes/${id}/relaciones/${relId}`).then((r) => r.data),
  addChecklistItem: (id, payload) => api.post(`/solicitudes/${id}/checklist`, payload).then((r) => r.data.item),
  updateChecklistItem: (id, itemId, payload) => api.patch(`/solicitudes/${id}/checklist/${itemId}`, payload).then((r) => r.data.item),
  deleteChecklistItem: (id, itemId) => api.delete(`/solicitudes/${id}/checklist/${itemId}`).then((r) => r.data),
  addNovedad: (id, payload) => api.post(`/solicitudes/${id}/novedades`, payload).then((r) => r.data),
  updateNovedad: (id, novedadId, payload) =>
    api.patch(`/solicitudes/${id}/novedades/${novedadId}`, payload).then((r) => r.data.novedad),
  uploadAdjuntos: (id, formData) =>
    api.post(`/solicitudes/${id}/adjuntos`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    }).then((r) => r.data.adjuntos),
  uploadAdjuntoChunk: (id, formData) =>
    api.post(`/solicitudes/${id}/adjuntos/chunk`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      silentLoading: true
    }).then((r) => r.data),
  completeAdjuntoChunk: (id, payload) =>
    api.post(`/solicitudes/${id}/adjuntos/complete`, payload, {
      silentLoading: true
    }).then((r) => r.data.adjuntos),
  downloadAdjunto: (adjuntoId) =>
    api.get(`/solicitudes/adjuntos/${adjuntoId}/download`, { responseType: 'blob' }),

  listSprints: (params = {}) => api.get('/sprints', { params }).then((r) => r.data.items),
  createSprint: (payload) => api.post('/sprints', payload).then((r) => { invalidateCatalogosCache(); return r.data.sprint; }),
  iniciarSprint: (id) => api.post(`/sprints/${id}/iniciar`).then((r) => { invalidateCatalogosCache(); return r.data.sprint; }),
  cerrarSprint: (id) => api.post(`/sprints/${id}/cerrar`).then((r) => { invalidateCatalogosCache(); return r.data.sprint; }),

  getKanban: (params = {}) => api.get('/kanban', { params }).then((r) => r.data),
  moverKanban: (payload) => api.patch('/kanban/mover', payload).then((r) => r.data.solicitud),
  reordenarKanban: (payload) => api.patch('/kanban/reordenar', payload, { silentLoading: true }).then((r) => r.data),
  reordenarBacklog: (payload) => api.patch('/backlog/reordenar', payload, { silentLoading: true }).then((r) => r.data),

  listObjetivos: (params = {}) => api.get('/objetivos', { params }).then((r) => r.data.items),
  createObjetivo: (payload) => api.post('/objetivos', payload).then((r) => r.data.objetivo),
  updateObjetivo: (id, payload) => api.patch(`/objetivos/${id}`, payload).then((r) => r.data.objetivo),
  deleteObjetivo: (id) => api.delete(`/objetivos/${id}`).then((r) => r.data),
  addObjetivoNovedad: (id, payload) => api.post(`/objetivos/${id}/novedades`, payload).then((r) => r.data),
  vincularObjetivo: (id, solicitudId) => api.post(`/objetivos/${id}/vincular`, { solicitud_id: solicitudId }).then((r) => r.data),
  desvincularObjetivo: (id, solicitudId) => api.delete(`/objetivos/${id}/vincular/${solicitudId}`).then((r) => r.data),

  getInformeAvances: (params = {}) => api.get('/informes/avances', { params }).then((r) => r.data),
  getInformeGerencial: (params = {}) => api.get('/informes/gerencial', { params }).then((r) => r.data),
  exportInformeCsv: (params = {}) => api.get('/informes/export-csv', { params, responseType: 'blob' }),
  enviarInforme: (payload) => api.post('/informes/enviar', payload).then((r) => r.data),

  getConfiguraciones: () => api.get('/configuraciones').then((r) => r.data),
  updateConfiguraciones: (configs) => api.put('/configuraciones', { configs }).then((r) => r.data),
  testEmailConfig: (to) => api.post('/configuraciones/test-email', { to }).then((r) => r.data),
  testTeamsConfig: (webhook_url) => api.post('/configuraciones/test-teams', { webhook_url }).then((r) => r.data),
  testPush: () => api.post('/notifications/test-push').then((r) => r.data),
  getResetSummary: () => api.get('/configuraciones/reset-summary').then((r) => r.data.summary),
  resetOperationalData: (payload) =>
    api.post('/configuraciones/reset-operativo', payload).then((r) => { invalidateCatalogosCache(); return r.data; }),

  listUsuarios: () => api.get('/usuarios').then((r) => r.data.items),
  createUsuario: (payload) => api.post('/usuarios', payload).then((r) => { invalidateCatalogosCache(); return r.data.usuario; }),
  createQuickAutorizador: (payload) => api.post('/usuarios/autorizador-rapido', payload).then((r) => { invalidateCatalogosCache(); return r.data; }),
  updateUsuario: (id, payload) => api.patch(`/usuarios/${id}`, payload).then((r) => { invalidateCatalogosCache(); return r.data.usuario; }),
  deleteUsuario: (id) => api.delete(`/usuarios/${id}`).then((r) => { invalidateCatalogosCache(); return r.data; }),
  listNotificadores: () => api.get('/notificadores').then((r) => r.data.items),
  saveNotificador: (payload) => api.post('/notificadores', payload).then((r) => r.data.notificador),
  deleteNotificador: (id) => api.delete(`/notificadores/${id}`).then((r) => r.data),
  listReglasAprobacion: () => api.get('/reglas-aprobacion').then((r) => r.data.items),
  createReglaAprobacion: (payload) => api.post('/reglas-aprobacion', payload).then((r) => r.data.regla),
  deleteReglaAprobacion: (id) => api.delete(`/reglas-aprobacion/${id}`).then((r) => r.data),
  createArea: (payload) => api.post('/areas', payload).then((r) => { invalidateCatalogosCache(); return r.data.area; }),
  updateArea: (id, payload) => api.patch(`/areas/${id}`, payload).then((r) => { invalidateCatalogosCache(); return r.data.area; }),
  deleteArea: (id) => api.delete(`/areas/${id}`).then((r) => { invalidateCatalogosCache(); return r.data; }),
  createTipoSolicitud: (payload) => api.post('/tipos-solicitud', payload).then((r) => { invalidateCatalogosCache(); return r.data.tipo; }),
  updateTipoSolicitud: (id, payload) => api.patch(`/tipos-solicitud/${id}`, payload).then((r) => { invalidateCatalogosCache(); return r.data.tipo; }),
  deleteTipoSolicitud: (id) => api.delete(`/tipos-solicitud/${id}`).then((r) => { invalidateCatalogosCache(); return r.data; }),
  addTipoCampoOption: (tipoId, fieldKey, value) =>
    api.post(`/tipos-solicitud/${tipoId}/campos/${fieldKey}/opciones`, { value }).then((r) => { invalidateCatalogosCache(); return r.data.tipo; }),
  updateTipoCampoOption: (tipoId, fieldKey, oldValue, newValue) =>
    api.patch(`/tipos-solicitud/${tipoId}/campos/${fieldKey}/opciones`, { oldValue, newValue }).then((r) => { invalidateCatalogosCache(); return r.data.tipo; }),
  deleteTipoCampoOption: (tipoId, fieldKey, value) =>
    api.delete(`/tipos-solicitud/${tipoId}/campos/${fieldKey}/opciones`, { data: { value } }).then((r) => { invalidateCatalogosCache(); return r.data.tipo; }),
  listAuditoria: (params = {}) => api.get('/auditoria', { params }).then((r) => r.data.items)
};
