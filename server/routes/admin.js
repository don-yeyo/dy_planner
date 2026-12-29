'use strict';

const express = require('express');
const { requireAuth, requireSysadmin, requireSystemsTeam, requireManagementViewer } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const {
  createUserAdminSchema,
  updateUserAdminSchema,
  quickAutorizadorSchema,
  notificadorSchema,
  reglaAprobacionSchema,
  updateConfigSchema,
  createDropdownOptionSchema,
  updateDropdownOptionSchema,
  deleteDropdownOptionSchema,
  resetOperativoSchema
} = require('../validations/schemas');
const { getRepository } = require('../repositories');
const { sendEmail } = require('../services/mailerService');
const { sendTeamsMessage } = require('../services/teamsService');
const { sendPushToEmails } = require('../services/pushService');

const router = express.Router();

// Catálogos públicos para usuarios autenticados
router.get('/catalogos', requireAuth, async (_req, res, next) => {
  try {
    const catalogos = await getRepository().getCatalogos();
    res.json(catalogos);
  } catch (err) {
    next(err);
  }
});

// Configuraciones
router.get('/configuraciones', requireAuth, requireSysadmin, async (_req, res, next) => {
  try {
    const repo = getRepository();
    const configs = await repo.listConfigs();
    const logs = await repo.listNotificationLogs();
    res.json({ configs, logs });
  } catch (err) {
    next(err);
  }
});

router.put('/configuraciones', requireAuth, requireSysadmin, validateBody(updateConfigSchema), async (req, res, next) => {
  try {
    const configs = await getRepository().updateConfigs(req.body.configs, req.currentUser);
    res.json({ configs });
  } catch (err) {
    next(err);
  }
});

router.post('/configuraciones/test-email', requireAuth, requireSysadmin, async (req, res, next) => {
  try {
    const repo = getRepository();
    const configured = await repo.getConfigValue('informes.emails_destinatarios_periodicos');
    const to = req.body?.to || (Array.isArray(configured) ? configured[0] : req.currentUser.email);
    const result = await sendEmail({
      to,
      subject: '[DY Planner] Prueba de correo SMTP',
      title: 'Prueba de Configuración SMTP',
      subtitle: 'DY Planner · Don Yeyo S.A.',
      bodyHtml: `<p>Correo de prueba disparado por <strong>${req.currentUser.nombre}</strong>.</p>`,
      repo
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/configuraciones/test-teams', requireAuth, requireSysadmin, async (req, res, next) => {
  try {
    const result = await sendTeamsMessage({
      title: 'Prueba de Integración Microsoft Teams',
      subtitle: 'DY Planner · Don Yeyo S.A.',
      facts: [{ title: 'Ejecutado por', value: req.currentUser.nombre }],
      summaryText: 'El webhook de Teams está respondiendo correctamente.',
      repo: getRepository(),
      webhookOverride: req.body?.webhook_url || null
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// Zona de Peligro (Danger Area) — solo Sysadmin
router.get('/configuraciones/reset-summary', requireAuth, requireSysadmin, async (_req, res, next) => {
  try {
    const summary = await getRepository().getOperationalResetSummary();
    res.json({ summary });
  } catch (err) {
    next(err);
  }
});

router.post('/configuraciones/reset-operativo', requireAuth, requireSysadmin, validateBody(resetOperativoSchema), async (req, res, next) => {
  try {
    const result = await getRepository().resetOperationalData(req.body, req.currentUser);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// Usuarios y Roles exclusivos
router.get('/usuarios', requireAuth, requireManagementViewer, async (_req, res, next) => {
  try {
    const users = await getRepository().listUsers();
    res.json({ items: users });
  } catch (err) {
    next(err);
  }
});

function computeIsExternalEmail(emailClean) {
  const allowedDomain = String(process.env.ALLOWED_EMAIL_DOMAIN || '').trim().toLowerCase();
  if (!allowedDomain) return false;
  return !emailClean.endsWith(`@${allowedDomain}`);
}

function validateExternalUserRoles(esExterno, roles = []) {
  if (!esExterno) return;
  const restricted = roles.filter((r) => !['solicitante', 'responsable'].includes(String(r).toLowerCase()));
  if (restricted.length > 0) {
    const err = new Error('Los usuarios externos solo pueden tener rol Solicitante o Responsable.');
    err.statusCode = 400;
    throw err;
  }
}

router.post('/usuarios/autorizador-rapido', requireAuth, requireSystemsTeam, validateBody(quickAutorizadorSchema), async (req, res, next) => {
  try {
    const repo = getRepository();
    const emailClean = String(req.body.email || '').trim().toLowerCase();
    const existing = await repo.findUserByEmail(emailClean);
    if (existing) {
      if (!existing.activo) {
        return res.status(409).json({ error: `El usuario ${emailClean} ya existe pero está inactivo.` });
      }
      const hasOnlySolicitante =
        Array.isArray(existing.roles) &&
        existing.roles.length === 1 &&
        existing.roles[0] === 'solicitante';
      if (hasOnlySolicitante) {
        const promoted = await repo.updateUser(existing.id, { roles: ['responsable'] }, req.currentUser.email);
        return res.json({ usuario: promoted, creado: false, promovido: true });
      }
      return res.json({ usuario: existing, creado: false, promovido: false });
    }

    const esExterno = computeIsExternalEmail(emailClean);
    const usuario = await repo.createUser(
      {
        nombre: req.body.nombre.trim(),
        email: emailClean,
        area_id: req.body.area_id || null,
        cargo: esExterno ? 'Autorizador externo' : 'Autorizador',
        es_externo: esExterno,
        roles: ['responsable'],
        activo: true
      },
      req.currentUser.email
    );
    return res.status(201).json({ usuario, creado: true, promovido: false });
  } catch (err) {
    return next(err);
  }
});

router.post('/usuarios', requireAuth, requireSysadmin, validateBody(createUserAdminSchema), async (req, res, next) => {
  try {
    const emailClean = String(req.body.email || '').trim().toLowerCase();
    const esExterno = computeIsExternalEmail(emailClean);
    validateExternalUserRoles(esExterno, req.body.roles || []);
    const usuario = await getRepository().createUser(
      { ...req.body, email: emailClean, es_externo: esExterno },
      req.currentUser.email
    );
    res.status(201).json({ usuario });
  } catch (err) {
    next(err);
  }
});

router.patch('/usuarios/:id', requireAuth, requireSysadmin, validateBody(updateUserAdminSchema), async (req, res, next) => {
  try {
    const repo = getRepository();
    const prev = await repo.findUserById(req.params.id);
    if (!prev) return res.status(404).json({ error: 'Usuario no encontrado.' });

    const payload = { ...req.body };
    const effectiveEmail = payload.email !== undefined
      ? String(payload.email).trim().toLowerCase()
      : String(prev.email || '').trim().toLowerCase();
    const esExterno = computeIsExternalEmail(effectiveEmail);
    const effectiveRoles = Array.isArray(payload.roles) && payload.roles.length > 0 ? payload.roles : prev.roles;

    validateExternalUserRoles(esExterno, effectiveRoles);
    if (payload.email !== undefined) {
      payload.email = effectiveEmail;
    }
    payload.es_externo = esExterno;

    const user = await repo.updateUser(req.params.id, payload, req.currentUser.email);
    if (!user) return res.status(404).json({ error: 'Usuario no encontrado.' });
    res.json({ usuario: user });
  } catch (err) {
    next(err);
  }
});

router.delete('/usuarios/:id', requireAuth, requireSysadmin, async (req, res, next) => {
  try {
    if (Number(req.params.id) === Number(req.currentUser.id)) {
      return res.status(400).json({ error: 'No podés eliminar tu propio usuario en sesión.' });
    }
    const ok = await getRepository().deleteUser(req.params.id, req.currentUser.email);
    if (!ok) return res.status(404).json({ error: 'Usuario no encontrado.' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Notificadores (Asociación colaborador -> líderes/personas notificadas)
router.get('/notificadores', requireAuth, requireSysadmin, async (_req, res, next) => {
  try {
    const items = await getRepository().listNotificadores();
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.post('/notificadores', requireAuth, requireSysadmin, validateBody(notificadorSchema), async (req, res, next) => {
  try {
    const item = await getRepository().upsertNotificador(req.body, req.currentUser.email);
    res.status(201).json({ notificador: item });
  } catch (err) {
    next(err);
  }
});

router.delete('/notificadores/:id', requireAuth, requireSysadmin, async (req, res, next) => {
  try {
    const ok = await getRepository().deleteNotificador(req.params.id, req.currentUser.email);
    if (!ok) return res.status(404).json({ error: 'Asociación no encontrada.' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Reglas de Aprobación
router.get('/reglas-aprobacion', requireAuth, requireSysadmin, async (_req, res, next) => {
  try {
    const items = await getRepository().listReglasAprobacion();
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.post('/reglas-aprobacion', requireAuth, requireSysadmin, validateBody(reglaAprobacionSchema), async (req, res, next) => {
  try {
    const regla = await getRepository().createReglaAprobacion(req.body, req.currentUser.email);
    res.status(201).json({ regla });
  } catch (err) {
    next(err);
  }
});

router.delete('/reglas-aprobacion/:id', requireAuth, requireSysadmin, async (req, res, next) => {
  try {
    const ok = await getRepository().deleteReglaAprobacion(req.params.id, req.currentUser.email);
    if (!ok) return res.status(404).json({ error: 'Regla no encontrada.' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Áreas y Tipos de Solicitud
router.post('/areas', requireAuth, requireSysadmin, async (req, res, next) => {
  try {
    if (!req.body?.codigo || !req.body?.nombre) {
      return res.status(400).json({ error: 'Código y nombre de área son obligatorios.' });
    }
    const area = await getRepository().createArea(req.body, req.currentUser.email);
    res.status(201).json({ area });
  } catch (err) {
    next(err);
  }
});

router.patch('/areas/:id', requireAuth, requireSysadmin, async (req, res, next) => {
  try {
    const area = await getRepository().updateArea(req.params.id, req.body, req.currentUser.email);
    if (!area) return res.status(404).json({ error: 'Área no encontrada.' });
    res.json({ area });
  } catch (err) {
    next(err);
  }
});

router.delete('/areas/:id', requireAuth, requireSysadmin, async (req, res, next) => {
  try {
    const ok = await getRepository().deleteArea(req.params.id, req.currentUser.email);
    if (!ok) return res.status(404).json({ error: 'Área no encontrada.' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/tipos-solicitud', requireAuth, requireSysadmin, async (req, res, next) => {
  try {
    if (!req.body?.codigo || !req.body?.nombre) {
      return res.status(400).json({ error: 'Código y nombre del tipo son obligatorios.' });
    }
    const tipo = await getRepository().createTipoSolicitud(req.body, req.currentUser.email);
    res.status(201).json({ tipo });
  } catch (err) {
    next(err);
  }
});

router.patch('/tipos-solicitud/:id', requireAuth, requireSysadmin, async (req, res, next) => {
  try {
    const tipo = await getRepository().updateTipoSolicitud(req.params.id, req.body, req.currentUser.email);
    if (!tipo) return res.status(404).json({ error: 'Tipo de solicitud no encontrado.' });
    res.json({ tipo });
  } catch (err) {
    next(err);
  }
});

router.delete('/tipos-solicitud/:id', requireAuth, requireSysadmin, async (req, res, next) => {
  try {
    const ok = await getRepository().deleteTipoSolicitud(req.params.id, req.currentUser.email);
    if (!ok) return res.status(404).json({ error: 'Tipo de solicitud no encontrado.' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// CRUD de opciones en listas desplegables (esquema_campos_json) con validación de uso
router.post(
  '/tipos-solicitud/:id/campos/:fieldKey/opciones',
  requireAuth,
  requireSysadmin,
  validateBody(createDropdownOptionSchema),
  async (req, res, next) => {
    try {
      const tipo = await getRepository().addTipoCampoOption(
        req.params.id,
        req.params.fieldKey,
        req.body.value,
        req.currentUser.email
      );
      res.status(201).json({ tipo });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/tipos-solicitud/:id/campos/:fieldKey/opciones',
  requireAuth,
  requireSysadmin,
  validateBody(updateDropdownOptionSchema),
  async (req, res, next) => {
    try {
      const tipo = await getRepository().updateTipoCampoOption(
        req.params.id,
        req.params.fieldKey,
        req.body.oldValue,
        req.body.newValue,
        req.currentUser.email
      );
      res.json({ tipo });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/tipos-solicitud/:id/campos/:fieldKey/opciones',
  requireAuth,
  requireSysadmin,
  validateBody(deleteDropdownOptionSchema),
  async (req, res, next) => {
    try {
      const tipo = await getRepository().deleteTipoCampoOption(
        req.params.id,
        req.params.fieldKey,
        req.body.value,
        req.currentUser.email
      );
      res.json({ tipo });
    } catch (err) {
      next(err);
    }
  }
);

// Auditoría (Sysadmin ve todo; Técnicos y Desarrollo ven la de su equipo; Gerencia bloqueada)
router.get('/auditoria', requireAuth, requireSystemsTeam, async (req, res, next) => {
  try {
    const items = await getRepository().listAuditoria(req.query, req.currentUser);
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

// Push Subscriptions
router.get('/notifications/vapid-public-key', requireAuth, (_req, res) => {
  res.json({ publicKey: process.env.VAPID_PUBLIC_KEY || '' });
});

router.post('/notifications/subscribe', requireAuth, async (req, res, next) => {
  try {
    if (!req.body?.endpoint) {
      return res.status(400).json({ error: 'Suscripción Push inválida.' });
    }
    const saved = await getRepository().savePushSubscription(req.currentUser.email, req.body);
    res.status(201).json({ subscription: saved });
  } catch (err) {
    next(err);
  }
});

router.post('/notifications/unsubscribe', requireAuth, async (req, res, next) => {
  try {
    const endpoint = String(req.body?.endpoint || '').trim();
    if (!endpoint) {
      return res.status(400).json({ error: 'Endpoint de suscripción Push requerido.' });
    }
    const result = await getRepository().deletePushSubscriptionByEndpoint(req.currentUser.email, endpoint);
    res.json({ ok: true, deleted: result.deleted });
  } catch (err) {
    next(err);
  }
});

router.post('/notifications/test-push', requireAuth, async (req, res, next) => {
  try {
    const result = await sendPushToEmails({
      repo: getRepository(),
      emails: [req.currentUser.email],
      title: 'DY Planner · Prueba Web Push',
      body: `Notificación push verificada para ${req.currentUser.nombre}.`,
      url: '/'
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
