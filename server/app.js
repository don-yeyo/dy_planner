'use strict';

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const { createStrictCorsOptions } = require('@don-yeyo/security-kit');

const { version } = require('./package.json');
const { requireAuth } = require('./middleware/auth');
const { errorHandler } = require('./middleware/errorHandler');
const { getRepository, resolveRepositoryDriver } = require('./repositories');
const solicitudesRouter = require('./routes/solicitudes');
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

// Perfil del usuario autenticado + Dashboard
app.get('/api/me', requireAuth, (req, res) => {
  res.json({ user: req.currentUser });
});

app.get('/api/dashboard', requireAuth, async (req, res, next) => {
  try {
    const data = await getRepository().getDashboardData(req.currentUser);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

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
