'use strict';

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const { createStrictCorsOptions } = require('@don-yeyo/security-kit');

const { version } = require('./package.json');
const {
  entraAuth,
  requireAuth,
  isDevImpersonationAllowed,
  signDevImpersonateToken,
  isSysadminImpersonationEnabled,
  isActorAllowedToImpersonate,
  signSysadminImpersonateToken,
  resolveUserByIdentity
} = require('./middleware/auth');
const { errorHandler } = require('./middleware/errorHandler');
const { getRepository, resolveRepositoryDriver } = require('./repositories');
const solicitudesRouter = require('./routes/solicitudes');
const publicApprovalsRouter = require('./routes/publicApprovals');
const webhooksRouter = require('./routes/webhooks');
const agileRouter = require('./routes/agile');
const informesRouter = require('./routes/informes');
const adminRouter = require('./routes/admin');

const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(helmet());
app.use(cors(createStrictCorsOptions()));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('short'));
}

app.use('/api', rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_MAX || 400),
  standardHeaders: true,
  legacyHeaders: false
}));

// Endpoints públicos de salud y versión
app.get('/api/health', async (_req, res) => {
  const driver = resolveRepositoryDriver();
  try {
    await getRepository().ping();
    res.json({ status: 'ok', service: 'dy-planner-api', version, driver });
  } catch {
    res.status(503).json({ status: 'degraded', service: 'dy-planner-api', version, driver });
  }
});

app.get('/api/system/version', (_req, res) => {
  res.json({ version, name: 'DY Planner' });
});

// Bypass exclusivo de desarrollo local (localhost + ALLOW_DEV_MOCK_AUTH=true)
app.get('/api/dev/users', async (req, res, next) => {
  if (!isDevImpersonationAllowed(req)) {
    return res.status(404).json({ error: 'Endpoint no encontrado.' });
  }
  try {
    const users = await getRepository().listUsers();
    const items = users
      .filter((u) => u.activo)
      .map((u) => ({
        id: u.id,
        email: u.email,
        nombre: u.nombre,
        area_nombre: u.area_nombre || null,
        cargo: u.cargo || null,
        roles: u.roles || []
      }));
    return res.json({ items });
  } catch (err) {
    return next(err);
  }
});

app.post('/api/dev/impersonate', async (req, res, next) => {
  if (!isDevImpersonationAllowed(req)) {
    return res.status(404).json({ error: 'Endpoint no encontrado.' });
  }
  try {
    const repo = getRepository();
    const rawEmail = req.body?.email ? String(req.body.email).trim().toLowerCase() : null;
    const rawUserId = req.body?.user_id ? Number(req.body.user_id) : null;
    const target = rawEmail
      ? await repo.findUserByEmail(rawEmail)
      : rawUserId
        ? await repo.findUserById(rawUserId)
        : null;

    if (!target || !target.activo) {
      return res.status(404).json({ error: 'Usuario activo no encontrado para simulación.' });
    }

    const token = signDevImpersonateToken(target.email);
    const user = await resolveUserByIdentity({
      email: target.email,
      provider: 'dev-impersonate'
    });
    return res.json({ token, user });
  } catch (err) {
    return next(err);
  }
});

// Simulación autenticada temporal en producción (requiere JWT real validado por Entra ID + flag + lista blanca/sysadmin)
function requireImpersonationFlag(_req, res, next) {
  if (!isSysadminImpersonationEnabled()) {
    return res.status(404).json({ error: 'Endpoint no encontrado.' });
  }
  return next();
}

app.get('/api/impersonate/users', requireImpersonationFlag, entraAuth, async (req, res, next) => {
  if (!isActorAllowedToImpersonate(req.currentUser)) {
    return res.status(403).json({ error: 'No tenés permisos para simular usuarios.' });
  }
  try {
    const users = await getRepository().listUsers();
    const items = users
      .filter((u) => u.activo)
      .map((u) => ({
        id: u.id,
        email: u.email,
        nombre: u.nombre,
        area_nombre: u.area_nombre || null,
        cargo: u.cargo || null,
        roles: u.roles || []
      }));
    return res.json({ items });
  } catch (err) {
    return next(err);
  }
});

app.post('/api/impersonate', requireImpersonationFlag, entraAuth, async (req, res, next) => {
  if (!isActorAllowedToImpersonate(req.currentUser)) {
    return res.status(403).json({ error: 'No tenés permisos para simular usuarios.' });
  }
  try {
    const repo = getRepository();
    const rawEmail = req.body?.email ? String(req.body.email).trim().toLowerCase() : null;
    const rawUserId = req.body?.user_id ? Number(req.body.user_id) : null;
    const target = rawEmail
      ? await repo.findUserByEmail(rawEmail)
      : rawUserId
        ? await repo.findUserById(rawUserId)
        : null;

    if (!target || !target.activo) {
      return res.status(404).json({ error: 'Usuario activo no encontrado para simulación.' });
    }

    const token = signSysadminImpersonateToken(target.email, req.currentUser.email);
    const resolved = await resolveUserByIdentity({
      email: target.email,
      provider: 'sysadmin-impersonate'
    });
    return res.json({
      token,
      user: {
        ...resolved,
        impersonated_by: req.currentUser.email
      }
    });
  } catch (err) {
    return next(err);
  }
});

// Perfil del usuario autenticado + Dashboard
app.get('/api/me', requireAuth, async (req, res, next) => {
  try {
    const pendientes_aprobacion_count = await getRepository().countPendingApprovalsForUser(req.currentUser);
    res.json({
      user: {
        ...req.currentUser,
        pendientes_aprobacion_count
      }
    });
  } catch (err) {
    next(err);
  }
});

app.get('/api/dashboard', requireAuth, async (req, res, next) => {
  try {
    const data = await getRepository().getDashboardData(req.currentUser, {
      equipo_sistemas: req.query.equipo_sistemas || null,
      desde: req.query.desde || null,
      hasta: req.query.hasta || null
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

// Endpoints públicos con token firmado (aprobación/rechazo desde botones en email)
app.use('/api/aprobaciones-email', publicApprovalsRouter);
// Webhook entrante de respuestas por email (protegido por X-Webhook-Secret)
app.use('/api/webhooks', webhooksRouter);

// Módulos protegidos
app.use('/api/solicitudes', solicitudesRouter);
app.use('/api', agileRouter);
app.use('/api/informes', informesRouter);
app.use('/api', adminRouter);

app.use((_req, res) => {
  res.status(404).json({ error: 'Endpoint no encontrado.' });
});

app.use(errorHandler);

module.exports = app;
