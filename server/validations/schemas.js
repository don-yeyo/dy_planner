'use strict';

const { z } = require('zod');
const { getObjetivoEstados, normalizeLegacyEstado } = require('../config/objetivos');
const { normalizeAndValidateUserRoles } = require('../config/roles');
const { stripHtmlToText } = require('../utils/richHtmlSanitizer');

const EQUIPOS_SISTEMAS = ['software', 'hardware'];
const EQUIPOS_SOLICITUD = ['sin_clasificar', 'software', 'hardware'];
const MODALIDADES = ['soporte', 'proyecto'];

const NIVELES = ['solicitud', 'epica', 'tarea', 'subtarea'];
const PRIORIDADES = ['baja', 'media', 'alta', 'critica'];
const TIPOS_NOVEDAD = [
  'mensaje_usuario',
  'respuesta_sistemas',
  'nota_interna',
  'avance',
  'cambio_estado',
  'aprobacion',
  'sistema'
];
const TIPOS_RELACION = [
  'bloquea',
  'es_bloqueada_por',
  'depende_de',
  'relacionada_con',
  'duplica',
  'clonada_de'
];

const nullableInt = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
  z.number().int().positive().nullable()
);

const optionalNullableInt = nullableInt.optional();

const createSolicitudSchema = z.object({
  titulo: z.string().trim().min(3, 'El título debe tener al menos 3 caracteres.').max(255),
  descripcion: z.string().trim().max(20000).optional().default(''),
  equipo_sistemas: z.enum(EQUIPOS_SOLICITUD).optional(),
  modalidad: z.enum(MODALIDADES).nullable().optional(),
  nivel_jerarquia: z.enum(NIVELES).default('solicitud'),
  tipo_solicitud_id: z.coerce.number().int().positive().optional(),
  categoria_id: optionalNullableInt,
  area_id: optionalNullableInt,
  area_nombre: z.string().trim().min(2, 'El nombre del área debe tener al menos 2 caracteres.').max(120).nullable().optional(),
  padre_id: optionalNullableInt,
  epica_id: optionalNullableInt,
  sprint_id: optionalNullableInt,
  objetivo_id: optionalNullableInt,
  asignado_a_id: optionalNullableInt,
  prioridad_usuario: z.enum(PRIORIDADES).default('media'),
  prioridad_sistemas: z.enum(PRIORIDADES).nullable().optional(),
  justificacion_prioridad: z.string().trim().max(2000).nullable().optional(),
  fecha_necesidad: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().or(z.literal('').transform(() => null)),
  estimacion_horas: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
    z.number().min(0).max(5000).nullable().optional()
  ),
  solucion_propuesta: z.string().trim().max(10000).nullable().optional(),
  datos_dinamicos_json: z.record(z.string(), z.any()).optional().default({}),
  seguidores_ids: z.array(z.coerce.number().int().positive()).optional().default([])
}).superRefine((val, ctx) => {
  if (val.nivel_jerarquia !== 'subtarea' && stripHtmlToText(val.descripcion || '').length < 5) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['descripcion'],
      message: 'La descripción es obligatoria (mínimo 5 caracteres).'
    });
  }
});

const updateSolicitudSchema = z.object({
  titulo: z.string().trim().min(3).max(255).optional(),
  descripcion: z.string().trim().min(3).optional(),
  nivel_jerarquia: z.enum(NIVELES).optional(),
  equipo_sistemas: z.enum(EQUIPOS_SOLICITUD).optional(),
  modalidad: z.enum(MODALIDADES).nullable().optional(),
  tipo_solicitud_id: z.coerce.number().int().positive().optional(),
  categoria_id: optionalNullableInt,
  area_id: optionalNullableInt,
  area_nombre: z.string().trim().min(2, 'El nombre del área debe tener al menos 2 caracteres.').max(120).nullable().optional(),
  padre_id: optionalNullableInt,
  epica_id: optionalNullableInt,
  sprint_id: optionalNullableInt,
  objetivo_id: optionalNullableInt,
  asignado_a_id: optionalNullableInt,
  estado_id: z.coerce.number().int().positive().optional(),
  prioridad_usuario: z.enum(PRIORIDADES).optional(),
  prioridad_sistemas: z.enum(PRIORIDADES).nullable().optional(),
  justificacion_prioridad: z.string().trim().max(2000).nullable().optional(),
  fecha_necesidad: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().or(z.literal('').transform(() => null)),
  estimacion_horas: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
    z.number().min(0).max(5000).nullable().optional()
  ),
  solucion_propuesta: z.string().trim().max(10000).nullable().optional(),
  resumen_estado: z.string().trim().max(5000).nullable().optional(),
  datos_dinamicos_json: z.record(z.string(), z.any()).optional(),
  orden_kanban: z.coerce.number().int().min(0).optional(),
  orden_backlog: z.coerce.number().int().min(0).optional()
});

const aprobacionSchema = z.object({
  comentario: z.string().trim().max(500).optional().default('')
});

const reabrirSolicitudSchema = z.object({
  comentario: z.string().trim().max(1000).optional().default(''),
  solicitar_nueva_aprobacion: z.boolean().optional().default(false)
});

const setAutorizadoresSchema = z.object({
  autorizadores_ids: z.array(z.coerce.number().int().positive()).max(20),
  modo_aprobacion: z.enum(['cualquiera', 'todos']).default('cualquiera')
});

const emailApprovalRespondSchema = z.object({
  token: z.string().trim().min(16, 'Token inválido.').max(200),
  accion: z.enum(['aprobar', 'rechazar']),
  comentario: z.string().trim().max(1000).optional().default('')
}).superRefine((val, ctx) => {
  if (val.accion === 'rechazar' && String(val.comentario || '').trim().length < 3) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['comentario'],
      message: 'Debés indicar el motivo del rechazo (mínimo 3 caracteres).'
    });
  }
});

const aprobarSistemasSchema = z.object({
  nivel_jerarquia: z.enum(['tarea', 'epica', 'subtarea']).default('tarea'),
  equipo_sistemas: z.enum(EQUIPOS_SISTEMAS).optional(),
  modalidad: z.enum(MODALIDADES).nullable().optional(),
  padre_id: optionalNullableInt,
  epica_id: optionalNullableInt,
  sprint_id: optionalNullableInt,
  prioridad_sistemas: z.enum(PRIORIDADES).nullable().optional(),
  asignado_a_id: optionalNullableInt,
  comentario: z.string().trim().max(500).optional().default('')
});

const deleteSolicitudSchema = z.object({
  confirm_subtareas: z.boolean().optional().default(false)
});

const clonarSchema = z.object({
  titulo: z.string().trim().min(3).max(255).optional(),
  incluir_subtareas: z.boolean().optional().default(true),
  incluir_en_sprint_actual: z.boolean().optional().default(false)
});

const createRelacionSchema = z.object({
  solicitud_destino_id: z.coerce.number().int().positive(),
  tipo_relacion: z.enum(TIPOS_RELACION)
});

const createNovedadSchema = z.object({
  tipo_novedad: z.enum(TIPOS_NOVEDAD),
  visibilidad: z.enum(['publica', 'interna']).optional(),
  contenido: z.string().trim().min(1, 'El contenido de la novedad es obligatorio.').max(20000),
  horas_hombre: z.coerce.number().min(0).max(999.9).optional().default(0),
  url_referencia: z.string().trim().url('URL inválida').max(1024).nullable().optional().or(z.literal('').transform(() => null)),
  notificar_email: z.boolean().optional(),
  notificar_teams: z.boolean().optional(),
  destinatarios_externos: z.array(z.string().trim().toLowerCase().email('Email externo inválido.')).max(20).optional().default([])
});

const inboundEmailReplySchema = z.object({
  from_email: z.string().trim().toLowerCase().email('from_email inválido.'),
  from_name: z.string().trim().max(160).optional().default(''),
  subject: z.string().trim().max(500).optional().default(''),
  codigo: z.string().trim().max(40).optional().default(''),
  body_text: z.string().max(50000).optional().default(''),
  body_html: z.string().max(100000).optional().default(''),
  message_id: z.string().trim().max(255).optional().default(''),
  in_reply_to: z.string().trim().max(255).optional().default(''),
  attachments: z.array(z.object({
    filename: z.string().trim().min(1).max(255),
    content_type: z.string().trim().max(160).optional().default('application/octet-stream'),
    content_base64: z.string().min(1)
  })).max(5).optional().default([])
});

const updateNovedadSchema = z.object({
  contenido: z.string().trim().min(1, 'El contenido del comentario es obligatorio.').max(20000)
});

const createChecklistItemSchema = z.object({
  texto: z.string().trim().min(1, 'El texto del ítem es obligatorio.').max(500)
});

const updateChecklistItemSchema = z.object({
  texto: z.string().trim().min(1, 'El texto del ítem no puede quedar vacío.').max(500).optional(),
  completado: z.boolean().optional(),
  orden: z.coerce.number().int().min(0).optional()
});

const createSprintSchema = z.object({
  codigo: z.string().trim().min(2).max(40).optional(),
  nombre: z.string().trim().min(3).max(120),
  equipo_sistemas: z.enum(EQUIPOS_SISTEMAS).optional(),
  objetivo_sprint: z.string().trim().max(2000).optional().default(''),
  fecha_inicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  fecha_fin: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
});

const updateSprintSchema = z.object({
  nombre: z.string().trim().min(3).max(120).optional(),
  equipo_sistemas: z.enum(EQUIPOS_SISTEMAS).optional(),
  objetivo_sprint: z.string().trim().max(2000).optional(),
  fecha_inicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  fecha_fin: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  estado: z.enum(['planificado', 'activo', 'cerrado']).optional()
});

const moverKanbanSchema = z.object({
  solicitud_id: z.coerce.number().int().positive(),
  estado_destino_id: z.coerce.number().int().positive(),
  orden_kanban: z.coerce.number().int().min(0).optional().default(0)
});

const reorderKanbanSchema = z.object({
  estado_id: z.coerce.number().int().positive(),
  ordered_ids: z.array(z.coerce.number().int().positive()).min(1),
  moved_solicitud_id: optionalNullableInt
});

const reorderBacklogSchema = z.object({
  sprint_id: optionalNullableInt,
  ordered_ids: z.array(z.coerce.number().int().positive()).min(1),
  moved_solicitud_id: optionalNullableInt
});

const nullableDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato de fecha inválido (YYYY-MM-DD)')
  .nullable()
  .optional()
  .or(z.literal('').transform(() => null));

const createObjetivoSchema = z.object({
  usuario_id: optionalNullableInt,
  propietarios_ids: z.array(z.coerce.number().int().positive()).optional(),
  equipo_sistemas: z.enum(EQUIPOS_SISTEMAS).optional(),
  anio: z.coerce.number().int().min(2020).max(2040).optional(),
  mes: z.coerce.number().int().min(1).max(12).optional(),
  fecha_inicio: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha de inicio inválida (YYYY-MM-DD)').optional(),
  fecha_fin: nullableDate,
  titulo: z.string().trim().min(3, 'El título debe tener al menos 3 caracteres.').max(180),
  descripcion: z.string().trim().max(2000).optional().default(''),
  peso_porcentaje: z.coerce.number().int().min(1).max(100).optional().default(25),
  estado: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .optional()
    .refine((val) => {
      if (val === undefined) return true;
      const estados = getObjetivoEstados();
      return Boolean(normalizeLegacyEstado(val, estados));
    }, 'Estado de objetivo no permitido según OBJETIVOS_ESTADOS.'),
  progreso_porcentaje: z.coerce.number().int().min(0).max(100).optional().default(0)
});

const updateObjetivoSchema = createObjetivoSchema.partial();

const createObjetivoNovedadSchema = z.object({
  contenido: z.string().trim().min(1, 'El contenido de la novedad es obligatorio.').max(20000),
  progreso_porcentaje: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
    z.number().int().min(0).max(100).nullable().optional()
  ),
  estado_objetivo: z
    .string()
    .trim()
    .max(60)
    .nullable()
    .optional()
    .refine((val) => {
      if (!val) return true;
      const estados = getObjetivoEstados();
      return Boolean(normalizeLegacyEstado(val, estados));
    }, 'Estado de objetivo no permitido según OBJETIVOS_ESTADOS.')
});

const vincularObjetivoSchema = z.object({
  solicitud_id: z.coerce.number().int().positive()
});

const createUserAdminSchema = z.object({
  nombre: z.string().trim().min(2, 'El nombre y apellido debe tener al menos 2 caracteres.').max(160),
  email: z.string().trim().toLowerCase().email('Email corporativo inválido.').max(160),
  area_id: optionalNullableInt,
  cargo: z.string().trim().max(120).nullable().optional(),
  activo: z.boolean().optional().default(true),
  roles: z
    .array(z.string().trim().min(2).max(40))
    .min(1)
    .superRefine((vals, ctx) => {
      try {
        normalizeAndValidateUserRoles(vals);
      } catch (err) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: err.message });
      }
    })
});

const updateUserAdminSchema = z.object({
  nombre: z.string().trim().min(2).max(160).optional(),
  email: z.string().trim().toLowerCase().email('Email corporativo inválido.').max(160).optional(),
  area_id: optionalNullableInt,
  cargo: z.string().trim().max(120).nullable().optional(),
  activo: z.boolean().optional(),
  roles: z
    .array(z.string().trim().min(2).max(40))
    .min(1)
    .superRefine((vals, ctx) => {
      try {
        normalizeAndValidateUserRoles(vals);
      } catch (err) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: err.message });
      }
    })
    .optional()
});

const quickAutorizadorSchema = z.object({
  nombre: z.string().trim().min(2, 'Ingresá nombre y apellido.').max(160),
  email: z.string().trim().toLowerCase().email('Ingresá un email válido.').max(160),
  area_id: optionalNullableInt
});

const notificadorSchema = z.object({
  usuario_id: z.coerce.number().int().positive(),
  notificado_usuario_id: z.coerce.number().int().positive(),
  area_id: optionalNullableInt,
  requiere_aprobacion: z.boolean().optional().default(false),
  notificar_creacion: z.boolean().optional().default(true),
  notificar_respuestas: z.boolean().optional().default(true)
});

const reglaAprobacionSchema = z.object({
  area_id: optionalNullableInt,
  usuario_id: optionalNullableInt,
  tipo_solicitud_id: optionalNullableInt,
  aprobador_usuario_id: z.coerce.number().int().positive(),
  requiere_aprobacion: z.boolean().default(true),
  orden_aprobacion: z.coerce.number().int().min(1).max(10).optional().default(1),
  activo: z.boolean().optional().default(true)
});

const updateConfigSchema = z.object({
  configs: z.record(z.string(), z.any())
});

const createDropdownOptionSchema = z.object({
  value: z.string().trim().min(1, 'El valor de la opción es obligatorio.').max(160)
});

const updateDropdownOptionSchema = z.object({
  oldValue: z.string().trim().min(1, 'El valor actual es obligatorio.').max(160),
  newValue: z.string().trim().min(1, 'El nuevo valor es obligatorio.').max(160)
});

const deleteDropdownOptionSchema = z.object({
  value: z.string().trim().min(1, 'El valor a eliminar es obligatorio.').max(160)
});

const resetOperativoSchema = z.object({
  confirmacion: z.string().trim().refine(
    (v) => v.toLowerCase() === 'vaciar',
    { message: 'Debés escribir exactamente "vaciar" para confirmar el reinicio.' }
  ),
  incluir_solicitudes: z.boolean().optional().default(false),
  incluir_items_agiles: z.boolean().optional().default(false),
  incluir_sprints: z.boolean().optional().default(false),
  incluir_objetivos: z.boolean().optional().default(false),
  incluir_notificaciones_log: z.boolean().optional().default(false)
}).superRefine((val, ctx) => {
  const anySelected =
    val.incluir_solicitudes ||
    val.incluir_items_agiles ||
    val.incluir_sprints ||
    val.incluir_objetivos ||
    val.incluir_notificaciones_log;
  if (!anySelected) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['incluir_solicitudes'],
      message: 'Seleccioná al menos un bloque de datos para vaciar.'
    });
  }
  if ((val.incluir_objetivos || val.incluir_notificaciones_log) && !val.incluir_items_agiles) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['incluir_items_agiles'],
      message: 'Para eliminar objetivos o el historial de informes/notificaciones debés seleccionar también Tareas, Épicas y Subtareas.'
    });
  }
});

const enviarInformeSchema = z.object({
  tipo: z.enum(['avances', 'gerencial']),
  desde: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  hasta: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  equipo_sistemas: z.enum(EQUIPOS_SISTEMAS).optional(),
  solicitud_id: optionalNullableInt,
  area_id: optionalNullableInt,
  asignado_a_id: optionalNullableInt,
  destinatarios: z.array(z.string().email()).optional(),
  enviar_teams: z.boolean().optional().default(false)
});

module.exports = {
  createSolicitudSchema,
  updateSolicitudSchema,
  aprobacionSchema,
  reabrirSolicitudSchema,
  setAutorizadoresSchema,
  emailApprovalRespondSchema,
  aprobarSistemasSchema,
  deleteSolicitudSchema,
  clonarSchema,
  createRelacionSchema,
  createNovedadSchema,
  updateNovedadSchema,
  createChecklistItemSchema,
  updateChecklistItemSchema,
  inboundEmailReplySchema,
  createSprintSchema,
  updateSprintSchema,
  moverKanbanSchema,
  reorderKanbanSchema,
  reorderBacklogSchema,
  createObjetivoSchema,
  updateObjetivoSchema,
  createObjetivoNovedadSchema,
  vincularObjetivoSchema,
  createUserAdminSchema,
  updateUserAdminSchema,
  quickAutorizadorSchema,
  notificadorSchema,
  reglaAprobacionSchema,
  updateConfigSchema,
  createDropdownOptionSchema,
  updateDropdownOptionSchema,
  deleteDropdownOptionSchema,
  resetOperativoSchema,
  enviarInformeSchema
};
