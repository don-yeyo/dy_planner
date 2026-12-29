'use strict';

const BASE_ROLES = ['solicitante', 'responsable', 'hardware', 'software', 'gerencia'];
const SYSTEMS_TEAM_ROLES = ['hardware', 'software'];
const SYSTEMS_ROLES = ['sysadmin', 'software', 'hardware'];
const MANAGEMENT_VIEWER_ROLES = ['sysadmin', 'software', 'hardware', 'gerencia'];

const TEAMS_META = {
  sin_clasificar: {
    code: 'sin_clasificar',
    label: 'Sin clasificar',
    shortLabel: 'Sin clasificar',
    pluralShort: 'Sin clasificar'
  },
  software: {
    code: 'software',
    label: 'Software y Consultoría',
    shortLabel: 'Desarrollo',
    pluralShort: 'Desarrolladores'
  },
  hardware: {
    code: 'hardware',
    label: 'Hardware, Redes e Infraestructura',
    shortLabel: 'Técnico',
    pluralShort: 'Técnicos'
  }
};

const ROLE_PRIORITY = [
  'sysadmin',
  'software',
  'hardware',
  'gerencia',
  'responsable',
  'solicitante'
];

function mapLegacyRole(role) {
  const clean = String(role || '').trim().toLowerCase();
  if (clean === 'helpdesk') return 'hardware';
  if (clean === 'proyectos') return 'software';
  return clean;
}

/**
 * Valida la regla de exclusividad de roles:
 * - Cada usuario tiene exactamente 1 rol base: solicitante | responsable | hardware | software | gerencia.
 * - `sysadmin` solo puede activarse cuando el rol base es `software` (Software y Consultoría).
 */
function normalizeAndValidateUserRoles(rawRoles = []) {
  const list = Array.isArray(rawRoles) ? rawRoles : [rawRoles];
  const mapped = Array.from(new Set(list.map(mapLegacyRole).filter(Boolean)));

  if (mapped.length === 0) {
    const err = new Error('Debe asignarse exactamente un rol base.');
    err.statusCode = 400;
    throw err;
  }

  const hasSysadmin = mapped.includes('sysadmin');
  const baseCandidates = mapped.filter((r) => BASE_ROLES.includes(r));
  const unknown = mapped.filter((r) => r !== 'sysadmin' && !BASE_ROLES.includes(r));

  if (unknown.length > 0) {
    const err = new Error(`Rol(es) inválido(s): ${unknown.join(', ')}. Roles permitidos: ${BASE_ROLES.join(', ')} (y sysadmin solo junto a software).`);
    err.statusCode = 400;
    throw err;
  }

  // Compatibilidad si llega únicamente ['sysadmin']: pertenece a Software y Consultoría
  if (hasSysadmin && baseCandidates.length === 0) {
    return ['software', 'sysadmin'];
  }

  if (baseCandidates.length !== 1) {
    const err = new Error('Los roles son excluyentes: asigná exactamente un rol base (solo Software y Consultoría puede combinar Sysadmin).');
    err.statusCode = 400;
    throw err;
  }

  const baseRole = baseCandidates[0];
  if (hasSysadmin && baseRole !== 'software') {
    const err = new Error('El rol Sysadmin solo puede activarse para usuarios de Software y Consultoría.');
    err.statusCode = 400;
    throw err;
  }

  return hasSysadmin ? ['software', 'sysadmin'] : [baseRole];
}

function resolveBaseRole(roles = []) {
  const mapped = (Array.isArray(roles) ? roles : [roles]).map(mapLegacyRole).filter(Boolean);
  for (const r of ['software', 'hardware', 'gerencia', 'responsable', 'solicitante']) {
    if (mapped.includes(r)) return r;
  }
  if (mapped.includes('sysadmin')) return 'software';
  return 'solicitante';
}

function resolveUserTeam(roles = []) {
  const mapped = (Array.isArray(roles) ? roles : [roles]).map(mapLegacyRole).filter(Boolean);
  if (mapped.includes('hardware')) return 'hardware';
  if (mapped.includes('software') || mapped.includes('sysadmin')) return 'software';
  return null;
}

function resolveEffectiveTeam(user, requestedTeam = null) {
  const reqClean = String(requestedTeam || '').trim().toLowerCase();
  const validReq = reqClean === 'hardware' || reqClean === 'software' ? reqClean : null;

  if (!user) return validReq;
  if (user.es_sysadmin || user.es_gerencia) {
    return validReq; // null representa "todos los equipos"
  }
  if (user.es_equipo_sistemas) {
    return user.equipo_sistemas || resolveUserTeam(user.roles) || 'software';
  }
  return null;
}

function pickPrimaryRole(roles = []) {
  const mapped = (Array.isArray(roles) ? roles : [roles]).map(mapLegacyRole).filter(Boolean);
  for (const r of ROLE_PRIORITY) {
    if (mapped.includes(r)) return r;
  }
  return 'solicitante';
}

function isSystemsTeamMember(user) {
  if (!user || !Array.isArray(user.roles)) return false;
  return user.roles.some((r) => SYSTEMS_ROLES.includes(mapLegacyRole(r)));
}

function hasAnyRole(user, allowedRoles = []) {
  if (!user) return false;
  const userRoles = (Array.isArray(user.roles) ? user.roles : [user.rol].filter(Boolean)).map(mapLegacyRole);
  if (userRoles.includes('sysadmin')) return true;
  if (allowedRoles.length === 0) return true;
  return userRoles.some((r) => allowedRoles.includes(r));
}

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
  hasAnyRole
};
