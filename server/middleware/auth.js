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
const IMP_SIM_PREFIX = 'imp-sim.';

function parsePositiveHoursToMs(rawValue, fallbackHours) {
  const n = Number(rawValue);
  const hours = Number.isFinite(n) && n > 0 ? n : fallbackHours;
  return Math.round(hours * 60 * 60 * 1000);
}

function getDevSimTtlMs() {
  return parsePositiveHoursToMs(process.env.DEV_SIM_TTL_HOURS, 12);
}

function getImpSimTtlMs() {
  return parsePositiveHoursToMs(process.env.IMP_SIM_TTL_HOURS, 4);
}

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

function computePrefixedHmac(prefix, payloadB64) {
  const secret = process.env.APP_SECRET;
  if (!secret || String(secret).length < 16) {
    throw new Error('APP_SECRET no configurado para firmar tokens de simulación.');
  }
  return crypto
    .createHmac('sha256', secret)
    .update(`${prefix}${payloadB64}`)
    .digest('hex');
}

function isSysadminImpersonationEnabled() {
  return (
    process.env.ALLOW_SYSADMIN_IMPERSONATION === 'true' &&
    Boolean(process.env.APP_SECRET && String(process.env.APP_SECRET).length >= 16)
  );
}

function getImpersonationAllowedEmails() {
  return String(process.env.IMPERSONATION_ALLOWED_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

function isActorAllowedToImpersonate(actorUser) {
  if (!actorUser || !actorUser.activo) return false;
  const allowList = getImpersonationAllowedEmails();
  if (allowList.length > 0) {
    return allowList.includes(String(actorUser.email || '').trim().toLowerCase());
  }
  return Boolean(actorUser.es_sysadmin || actorUser.roles?.includes('sysadmin'));
}

function signDevImpersonateToken(email) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) throw new Error('Email requerido para simulación dev.');
  const payload = {
    email: cleanEmail,
    exp: Date.now() + getDevSimTtlMs()
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigHex = computePrefixedHmac(DEV_SIM_PREFIX, payloadB64);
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

  const expectedSig = computePrefixedHmac(DEV_SIM_PREFIX, payloadB64);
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

function signSysadminImpersonateToken(targetEmail, actorEmail) {
  const cleanTarget = String(targetEmail || '').trim().toLowerCase();
  const cleanActor = String(actorEmail || '').trim().toLowerCase();
  if (!cleanTarget || !cleanActor) {
    throw new Error('Email destino y actor son requeridos para simulación.');
  }
  const payload = {
    email: cleanTarget,
    actor: cleanActor,
    exp: Date.now() + getImpSimTtlMs()
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigHex = computePrefixedHmac(IMP_SIM_PREFIX, payloadB64);
  return `${IMP_SIM_PREFIX}${payloadB64}.${sigHex}`;
}

function verifySysadminImpersonateToken(token) {
  if (typeof token !== 'string' || !token.startsWith(IMP_SIM_PREFIX)) return null;
  if (!process.env.APP_SECRET || String(process.env.APP_SECRET).length < 16) return null;

  const body = token.slice(IMP_SIM_PREFIX.length);
  const dotIdx = body.indexOf('.');
  if (dotIdx <= 0) return null;

  const payloadB64 = body.slice(0, dotIdx);
  const providedSig = body.slice(dotIdx + 1);
  if (!/^[0-9a-f]{64}$/i.test(providedSig)) return null;

  const expectedSig = computePrefixedHmac(IMP_SIM_PREFIX, payloadB64);
  const providedBuf = Buffer.from(providedSig, 'hex');
  const expectedBuf = Buffer.from(expectedSig, 'hex');
  if (providedBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (
      !parsed ||
      typeof parsed.email !== 'string' ||
      typeof parsed.actor !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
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
  if (authHeader.startsWith(`Bearer ${IMP_SIM_PREFIX}`)) {
    if (!isSysadminImpersonationEnabled()) {
      return res.status(401).json({ error: 'Simulación de usuarios deshabilitada en este entorno.' });
    }
    const token = authHeader.slice('Bearer '.length).trim();
    const payload = verifySysadminImpersonateToken(token);
    if (!payload) {
      return res.status(401).json({ error: 'Token de simulación inválido o expirado.' });
    }
    try {
      const actor = await resolveUserByIdentity({
        email: payload.actor,
        provider: 'sysadmin-impersonate-actor'
      });
      if (!actor || !isActorAllowedToImpersonate(actor)) {
        return res.status(403).json({ error: 'Tu cuenta ya no está autorizada para simular usuarios.' });
      }
      const target = await resolveUserByIdentity({
        email: payload.email,
        provider: 'sysadmin-impersonate'
      });
      if (!target) {
        return res.status(401).json({ error: 'Usuario simulado inactivo o inexistente.' });
      }
      req.currentUser = {
        ...target,
        impersonated_by: actor.email
      };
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
  isSysadminImpersonationEnabled,
  getImpersonationAllowedEmails,
  isActorAllowedToImpersonate,
  signSysadminImpersonateToken,
  verifySysadminImpersonateToken,
  resolveUserByIdentity,
  entraAuth,
  requireAuth,
  requireAnyRole,
  requireSystemsTeam,
  requireManagementViewer,
  requireSysadmin
};
