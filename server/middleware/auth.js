'use strict';

const {
  createEntraAuthMiddleware,
  requireRoleOn
} = require('@don-yeyo/security-kit');
const { getRepository } = require('../repositories');

const ROLE_PRIORITY = [
  'sysadmin',
  'proyectos',
  'software',
  'hardware',
  'helpdesk',
  'responsable',
  'solicitante'
];

const SYSTEMS_ROLES = ['sysadmin', 'hardware', 'software', 'helpdesk', 'proyectos'];

function pickPrimaryRole(roles = []) {
  for (const r of ROLE_PRIORITY) {
    if (roles.includes(r)) return r;
  }
  return 'solicitante';
}

function isSystemsTeamMember(user) {
  if (!user || !Array.isArray(user.roles)) return false;
  return user.roles.some((r) => SYSTEMS_ROLES.includes(r));
}

function hasAnyRole(user, allowedRoles = []) {
  if (!user) return false;
  const userRoles = Array.isArray(user.roles) ? user.roles : [user.rol].filter(Boolean);
  if (userRoles.includes('sysadmin')) return true;
  if (allowedRoles.length === 0) return true;
  return userRoles.some((r) => allowedRoles.includes(r));
}

const requireAuth = createEntraAuthMiddleware({
  userProperty: 'currentUser',
  resolveUser: async (identity) => {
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

    const roles = Array.isArray(dbUser.roles) && dbUser.roles.length > 0
      ? dbUser.roles
      : ['solicitante'];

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
      es_equipo_sistemas: roles.some((r) => SYSTEMS_ROLES.includes(r)),
      es_lider: roles.includes('responsable') || Boolean(dbUser.es_lider),
      activo: Boolean(dbUser.activo),
      provider: identity.provider
    };
  }
});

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
const requireSysadmin = requireRoleOn('currentUser', 'sysadmin');

module.exports = {
  SYSTEMS_ROLES,
  ROLE_PRIORITY,
  pickPrimaryRole,
  isSystemsTeamMember,
  hasAnyRole,
  requireAuth,
  requireAnyRole,
  requireSystemsTeam,
  requireSysadmin
};
