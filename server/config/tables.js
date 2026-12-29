'use strict';

const PREFIX_REGEX = /^[a-zA-Z0-9_]{0,20}$/;

const BASE_TABLES = [
  'areas',
  'usuarios',
  'roles',
  'usuario_roles',
  'usuario_notificadores',
  'reglas_aprobacion',
  'workflows',
  'workflow_estados',
  'workflow_transiciones',
  'categorias_solicitud',
  'tipos_solicitud',
  'sprints',
  'objetivos',
  'objetivo_propietarios',
  'objetivo_novedades',
  'solicitudes',
  'epica_cierre_pendiente',
  'objetivo_solicitudes',
  'solicitud_relaciones',
  'solicitud_seguidores',
  'solicitud_autorizadores',
  'solicitud_checklist',
  'novedades',
  'adjuntos',
  'upload_chunks',
  'configuraciones',
  'notificaciones_log',
  'push_subscriptions',
  'auditoria'
];

function getTablePrefix() {
  const raw = process.env.DB_TABLE_PREFIX === undefined ? 'pl_' : String(process.env.DB_TABLE_PREFIX);
  if (!PREFIX_REGEX.test(raw)) {
    throw new Error(`DB_TABLE_PREFIX inválido ("${raw}"). Solo se permiten letras, números y guiones bajos (máx. 20 caracteres).`);
  }
  return raw;
}

function tbl(baseName) {
  if (!BASE_TABLES.includes(baseName)) {
    throw new Error(`Nombre de tabla no reconocido: ${baseName}`);
  }
  return `${getTablePrefix()}${baseName}`;
}

module.exports = {
  BASE_TABLES,
  getTablePrefix,
  tbl
};
