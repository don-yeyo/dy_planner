'use strict';

const crypto = require('crypto');
const {
  createEntraAuthMiddleware,
  requireRoleOn
} = require('@don-yeyo/security-kit');
const { getRepository } = require('../repositories');
const {
  BASE_ROLES,
  SYSTEMS_TEAM_ROLES,
  SYSTEMS_ROLES,
  MANAGEMENT_VIEWER_ROLES,
  TEAMS_META,
  ROLE_PRIORITY,
  mapLegacyRole,
  normalizeAndValidateUserRoles,
  resolveBaseRole,
  resolveUserTeam,
  resolveEffectiveTeam,
  pickPrimaryRole,
  isSystemsTeamMember,
  hasAnyRole
} = require('../config/roles');

const DEV_SIM_PREFIX = 'dev-sim.';
const DEV_SIM_TTL_MS = 12 * 60 * 60 * 1000;

function isLoopbackHost(value = '') {
  const clean = String(value || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  return (
    clean === 'localhost' ||
    clean === '127.0.0.1' ||
    clean === '::1' ||
    clean === '::ffff:127.0.0.1'
  );
}

/**
 * Permite simulación de usuarios únicamente en desarrollo/test local sobre loopback
 * con `ALLOW_DEV_MOCK_AUTH=true` y `APP_SECRET` definido (sin fallbacks).
 */
function isDevImpersonationAllowed(req) {
  const env = String(process.env.NODE_ENV || '').toLowerCase();
  if (env !== 'development' && env !== 'test') return false;
  if (process.env.ALLOW_DEV_MOCK_AUTH !== 'true') return false;
  if (!process.env.APP_SECRET || String(process.env.APP_SECRET).length < 16) return false;
  if (!req) return true;

  const hostnameOk = isLoopbackHost(req.hostname || req.headers?.host?.split(':')[0]);
  const ipCandidate = req.ip || req.socket?.remoteAddress || '';
  const ipOk = !ipCandidate || isLoopbackHost(ipCandidate);
  return hostnameOk && ipOk;
}

function computeDevSimHmac(payloadB64) {
  const secret = process.env.APP_SECRET;
  if (!secret || String(secret).length < 16) {
    throw new Error('APP_SECRET no configurado para firmar tokens de simulación dev.');
  }
  return crypto
    .createHmac('sha256', secret)
    .update(`${DEV_SIM_PREFIX}${payloadB64}`)
    .digest('hex');
}

function signDevImpersonateToken(email) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) throw new Error('Email requerido para simulación dev.');
  const payload = {
    email: cleanEmail,
    exp: Date.now() + DEV_SIM_TTL_MS
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigHex = computeDevSimHmac(payloadB64);
  return `${DEV_SIM_PREFIX}${payloadB64}.${sigHex}`;
}

function verifyDevImpersonateToken(token) {
  if (typeof token !== 'string' || !token.startsWith(DEV_SIM_PREFIX)) return null;
  if (!process.env.APP_SECRET || String(process.env.APP_SECRET).length < 16) return null;

  const body = token.slice(DEV_SIM_PREFIX.length);
  const dotIdx = body.indexOf('.');
  if (dotIdx <= 0) return null;

  const payloadB64 = body.slice(0, dotIdx);
  const providedSig = body.slice(dotIdx + 1);
  if (!/^[0-9a-f]{64}$/i.test(providedSig)) return null;

  const expectedSig = computeDevSimHmac(payloadB64);
  const providedBuf = Buffer.from(providedSig, 'hex');
  const expectedBuf = Buffer.from(expectedSig, 'hex');
  if (providedBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.email !== 'string' || typeof parsed.exp !== 'number') return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function resolveUserByIdentity(identity) {
  const repo = getRepository();
  const email = String(identity.email || '').trim().toLowerCase();
  let dbUser = await repo.findUserByEmail(email);

  if (!dbUser) {
    // Auto-aprovisionamiento seguro para usuarios válidos del dominio corporativo
    const defaultRoles =
      identity.provider === 'dev-local' && Array.isArray(identity.roles) && identity.roles.length > 0
        ? identity.roles
        : ['solicitante'];

    dbUser = await repo.createUser({
      email,
      nombre: identity.name || email.split('@')[0],
      area_id: null,
      cargo: 'Colaborador',
      roles: defaultRoles,
      activo: true
    }, email);
  }

  if (!dbUser.activo) {
    return null;
  }

  const rawRoles = Array.isArray(dbUser.roles) && dbUser.roles.length > 0
    ? dbUser.roles
    : ['solicitante'];
  const roles = Array.from(new Set(rawRoles.map(mapLegacyRole)));
  const esSysadmin = roles.includes('sysadmin');
  const esGerencia = roles.includes('gerencia');
  const esEquipoSistemas = roles.some((r) => SYSTEMS_ROLES.includes(r));
  const rolBase = resolveBaseRole(roles);
  const equipoSistemas = resolveUserTeam(roles);

  return {
    id: dbUser.id,
    email: dbUser.email,
    nombre: dbUser.nombre,
    name: dbUser.nombre,
    area_id: dbUser.area_id,
    area_nombre: dbUser.area_nombre || null,
    cargo: dbUser.cargo || null,
    roles,
    rol: pickPrimaryRole(roles),
    rol_base: rolBase,
    equipo_sistemas: equipoSistemas,
    es_sysadmin: esSysadmin,
    es_gerencia: esGerencia,
    es_equipo_sistemas: esEquipoSistemas,
    es_lider: rolBase === 'responsable' || Boolean(dbUser.es_lider),
    puede_ver_gestion: esEquipoSistemas || esGerencia,
    puede_cambiar_equipo: esSysadmin || esGerencia,
    activo: Boolean(dbUser.activo),
    provider: identity.provider
  };
}

const entraAuth = createEntraAuthMiddleware({
  userProperty: 'currentUser',
  resolveUser: resolveUserByIdentity
});

async function requireAuth(req, res, next) {
  const authHeader = req.headers?.authorization || '';
  if (authHeader.startsWith(`Bearer ${DEV_SIM_PREFIX}`)) {
    if (!isDevImpersonationAllowed(req)) {
      return res.status(401).json({ error: 'Simulación dev no habilitada en este entorno.' });
    }
    const token = authHeader.slice('Bearer '.length).trim();
    const payload = verifyDevImpersonateToken(token);
    if (!payload) {
      return res.status(401).json({ error: 'Token de simulación dev inválido o expirado.' });
    }
    try {
      const user = await resolveUserByIdentity({
        email: payload.email,
        provider: 'dev-impersonate'
      });
      if (!user) {
        return res.status(401).json({ error: 'Usuario simulado inactivo o inexistente.' });
      }
      req.currentUser = user;
      return next();
    } catch (err) {
      return next(err);
    }
  }
  return entraAuth(req, res, next);
}

/**
 * Middleware RBAC multi-rol sobre `req.currentUser` (compatible con `@don-yeyo/security-kit`).
 */
function requireAnyRole(...allowedRoles) {
  return (req, res, next) => {
    const user = req && (req.currentUser || req.user);
    if (!user) {
      return res.status(401).json({ error: 'Sesión inválida o no autenticada.' });
    }
    if (!hasAnyRole(user, allowedRoles)) {
      return res.status(403).json({
        error: `Acceso denegado. Se requiere alguno de los roles: ${allowedRoles.join(', ')}.`
      });
    }
    return next();
  };
}

const requireSystemsTeam = requireAnyRole(...SYSTEMS_ROLES);
const requireManagementViewer = requireAnyRole(...MANAGEMENT_VIEWER_ROLES);
const requireSysadmin = requireRoleOn('currentUser', 'sysadmin');

module.exports = {
  BASE_ROLES,
  SYSTEMS_TEAM_ROLES,
  SYSTEMS_ROLES,
  MANAGEMENT_VIEWER_ROLES,
  TEAMS_META,
  ROLE_PRIORITY,
  mapLegacyRole,
  normalizeAndValidateUserRoles,
  resolveBaseRole,
  resolveUserTeam,
  resolveEffectiveTeam,
  pickPrimaryRole,
  isSystemsTeamMember,
  hasAnyRole,
  isDevImpersonationAllowed,
  signDevImpersonateToken,
  verifyDevImpersonateToken,
  resolveUserByIdentity,
  requireAuth,
  requireAnyRole,
  requireSystemsTeam,
  requireManagementViewer,
  requireSysadmin
};
