'use strict';

/**
 * Controla si el cambio de estado de una solicitud/tarea debe respetar estrictamente
 * la tabla `workflow_transiciones`. Por defecto `false` (transiciones libres).
 */
function isWorkflowEnforced() {
  const raw = String(process.env.WORKFLOW_ENFORCE_TRANSITIONS || 'false').trim().toLowerCase();
  return ['true', '1', 'yes', 'si'].includes(raw);
}

/**
 * Ventana máxima (en horas) durante la cual el autor de un comentario puede editarlo.
 */
function getCommentEditWindowHours() {
  const raw = Number(process.env.COMMENT_EDIT_WINDOW_HOURS || 6);
  if (!Number.isFinite(raw) || raw <= 0) return 6;
  return raw;
}

module.exports = {
  isWorkflowEnforced,
  getCommentEditWindowHours
};
