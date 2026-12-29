'use strict';

const crypto = require('node:crypto');
const {
  getObjetivoEstados,
  normalizeLegacyEstado,
  todayDateOnly,
  formatDateOnly,
  getPeriodBounds,
  resolveFechaInicioInput
} = require('../config/objetivos');
const {
  TEAMS_META,
  normalizeAndValidateUserRoles,
  resolveBaseRole,
  resolveUserTeam,
  resolveEffectiveTeam
} = require('../config/roles');
const { isWorkflowEnforced, getCommentEditWindowHours } = require('../config/workflow');
const { sanitizeRichHtml } = require('../utils/richHtmlSanitizer');

function defaultDashboardRange() {
  const now = new Date();
  const hasta = now.toISOString().slice(0, 10);
  const yearAgo = new Date(now.getTime());
  yearAgo.setFullYear(yearAgo.getFullYear() - 1);
  const desde = yearAgo.toISOString().slice(0, 10);
  return { desde, hasta };
}

function inferEquipoSistemas(tipo, data, currentUser) {
  if (data?.equipo_sistemas === 'hardware' || data?.equipo_sistemas === 'software' || data?.equipo_sistemas === 'sin_clasificar') {
    return data.equipo_sistemas;
  }
  if (!currentUser?.es_equipo_sistemas) {
    return 'sin_clasificar';
  }
  if (tipo && ['hardware', 'infraestructura'].includes(tipo.categoria)) {
    return 'hardware';
  }
  if (tipo && ['EPICA', 'TAREA', 'SUBTAREA'].includes(tipo.codigo) && currentUser?.equipo_sistemas) {
    return currentUser.equipo_sistemas;
  }
  return 'software';
}

function clone(obj) {
  return obj === undefined ? undefined : JSON.parse(JSON.stringify(obj));
}

function nowIso() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

function addHoursIso(hours) {
  return new Date(Date.now() + hours * 3600 * 1000).toISOString().slice(0, 19).replace('T', ' ');
}

const RELATION_INVERSES = {
  bloquea: 'es_bloqueada_por',
  es_bloqueada_por: 'bloquea'
};

class MemoryRepository {
  constructor() {
    this.reset();
  }

  reset() {
    this.seq = {
      areas: 10,
      usuarios: 20,
      notificadores: 10,
      reglas: 10,
      sprints: 10,
      objetivos: 10,
      solicitudes: 100,
      relaciones: 20,
      novedades: 50,
      adjuntos: 20,
      notificaciones_log: 10,
      push: 10,
      auditoria: 100,
      objetivo_novedades: 20,
      solicitud_autorizadores: 1,
      solicitud_checklist: 10,
      tipos: 20,
      categorias: 20
    };

    this.areas = [
      { id: 1, codigo: 'SISTEMAS', nombre: 'Sistemas y Tecnología', descripcion: 'Desarrollo, soporte, infraestructura y proyectos IT', requiere_aprobacion_default: false, activo: true },
      { id: 2, codigo: 'PRODUCCION', nombre: 'Producción y Planta', descripcion: 'Operaciones industriales y líneas de elaboración', requiere_aprobacion_default: true, activo: true },
      { id: 3, codigo: 'ADMINISTRACION', nombre: 'Administración y Finanzas', descripcion: 'Contabilidad, pagos, tesorería y facturación', requiere_aprobacion_default: true, activo: true },
      { id: 4, codigo: 'COMERCIAL', nombre: 'Comercial y Ventas', descripcion: 'Preventa, facturación comercial y distribución', requiere_aprobacion_default: false, activo: true },
      { id: 5, codigo: 'LOGISTICA', nombre: 'Logística y Depósito', descripcion: 'Control de stock, despachos y transporte', requiere_aprobacion_default: true, activo: true }
    ];

    this.roles = [
      { id: 1, codigo: 'solicitante', nombre: 'Solicitante', descripcion: 'Usuario externo a Sistemas: crea y sigue sus solicitudes', es_equipo_sistemas: false },
      { id: 2, codigo: 'responsable', nombre: 'Responsable', descripcion: 'Superior externo a Sistemas: aprueba y sigue solicitudes de su área/equipo', es_equipo_sistemas: false },
      { id: 3, codigo: 'hardware', nombre: 'Hardware, Redes e Infraestructura', descripcion: 'Equipo Técnico de Sistemas: infraestructura, redes, equipamiento y soporte', es_equipo_sistemas: true },
      { id: 4, codigo: 'software', nombre: 'Software y Consultoría', descripcion: 'Equipo de Desarrollo de Sistemas: desarrollos, ERP, automatizaciones y consultoría', es_equipo_sistemas: true },
      { id: 5, codigo: 'gerencia', nombre: 'Gerencia', descripcion: 'Externo a Sistemas: lectura integral de equipos, informes y aprobación global', es_equipo_sistemas: false },
      { id: 6, codigo: 'sysadmin', nombre: 'Sysadmin', descripcion: 'Control total del sistema (exclusivo de Software y Consultoría)', es_equipo_sistemas: true }
    ];

    this.usuarios = [
      { id: 1, email: 'gabriel@donyeyo.com.ar', nombre: 'Gabriel Tonelli', area_id: 1, cargo: 'Gerente de Sistemas', teams_user_id: null, activo: true, roles: ['software', 'sysadmin'] },
      { id: 2, email: 'soporte@donyeyo.com.ar', nombre: 'Lucía Fernández', area_id: 1, cargo: 'Técnica Hardware, Redes e Infraestructura', teams_user_id: null, activo: true, roles: ['hardware'] },
      { id: 3, email: 'dev@donyeyo.com.ar', nombre: 'Martín Gómez', area_id: 1, cargo: 'Desarrollador Software y Consultoría', teams_user_id: null, activo: true, roles: ['software'] },
      { id: 4, email: 'jefe.produccion@donyeyo.com.ar', nombre: 'Carlos Pereyra', area_id: 2, cargo: 'Jefe de Producción', teams_user_id: null, activo: true, roles: ['responsable'] },
      { id: 5, email: 'operario@donyeyo.com.ar', nombre: 'Ana Martínez', area_id: 2, cargo: 'Supervisora de Línea', teams_user_id: null, activo: true, roles: ['solicitante'] },
      { id: 6, email: 'admin.finanzas@donyeyo.com.ar', nombre: 'Sofía Ruiz', area_id: 3, cargo: 'Analista Contable', teams_user_id: null, activo: true, roles: ['solicitante'] },
      { id: 7, email: 'jefe.admin@donyeyo.com.ar', nombre: 'Roberto Díaz', area_id: 3, cargo: 'Gerente Administrativo', teams_user_id: null, activo: true, roles: ['responsable'] },
      { id: 8, email: 'gerencia@donyeyo.com.ar', nombre: 'Laura Giménez', area_id: 3, cargo: 'Gerencia General', teams_user_id: null, activo: true, roles: ['gerencia'] }
    ];

    this.usuario_notificadores = [
      { id: 1, usuario_id: 5, notificado_usuario_id: 4, area_id: 2, requiere_aprobacion: true, notificar_creacion: true, notificar_respuestas: true, activo: true },
      { id: 2, usuario_id: 6, notificado_usuario_id: 7, area_id: 3, requiere_aprobacion: true, notificar_creacion: true, notificar_respuestas: true, activo: true }
    ];

    this.reglas_aprobacion = [
      { id: 1, area_id: 2, usuario_id: null, tipo_solicitud_id: 4, aprobador_usuario_id: 4, requiere_aprobacion: true, orden_aprobacion: 1, activo: true },
      { id: 2, area_id: 3, usuario_id: 6, tipo_solicitud_id: null, aprobador_usuario_id: 7, requiere_aprobacion: true, orden_aprobacion: 1, activo: true }
    ];

    this.workflows = [
      { id: 1, codigo: 'WF_ESTANDAR', nombre: 'Workflow Estándar Sistemas', descripcion: 'Flujo ágil para soporte y proyectos', es_default: true, activo: true }
    ];

    this.workflow_estados = [
      { id: 1, workflow_id: 1, codigo: 'NUEVA', nombre: 'Nueva', tipo_estado: 'pendiente', color_hex: '#64748b', orden: 1, es_inicial: true, es_final: false, visible_en_kanban: true },
      { id: 2, workflow_id: 1, codigo: 'PEND_APROBACION', nombre: 'Pend. Aprobación', tipo_estado: 'pendiente', color_hex: '#f59e0b', orden: 2, es_inicial: false, es_final: false, visible_en_kanban: true },
      { id: 3, workflow_id: 1, codigo: 'ANALISIS', nombre: 'En Análisis', tipo_estado: 'en_curso', color_hex: '#0284c7', orden: 3, es_inicial: false, es_final: false, visible_en_kanban: true },
      { id: 4, workflow_id: 1, codigo: 'EN_PROGRESO', nombre: 'En Progreso', tipo_estado: 'en_curso', color_hex: '#2563eb', orden: 4, es_inicial: false, es_final: false, visible_en_kanban: true },
      { id: 5, workflow_id: 1, codigo: 'BLOQUEADA', nombre: 'Bloqueada', tipo_estado: 'bloqueado', color_hex: '#e40521', orden: 5, es_inicial: false, es_final: false, visible_en_kanban: true },
      { id: 6, workflow_id: 1, codigo: 'REVISION', nombre: 'En Revisión / UAT', tipo_estado: 'revision', color_hex: '#7c3aed', orden: 6, es_inicial: false, es_final: false, visible_en_kanban: true },
      { id: 7, workflow_id: 1, codigo: 'RESUELTA', nombre: 'Resuelta / Cerrada', tipo_estado: 'completado', color_hex: '#10b981', orden: 7, es_inicial: false, es_final: true, visible_en_kanban: true },
      { id: 8, workflow_id: 1, codigo: 'RECHAZADA', nombre: 'Rechazada / Cancelada', tipo_estado: 'cancelado', color_hex: '#ef4444', orden: 8, es_inicial: false, es_final: true, visible_en_kanban: false }
    ];

    this.workflow_transiciones = [
      { id: 1, workflow_id: 1, estado_origen_id: 1, estado_destino_id: 2 },
      { id: 2, workflow_id: 1, estado_origen_id: 1, estado_destino_id: 3 },
      { id: 3, workflow_id: 1, estado_origen_id: 1, estado_destino_id: 4 },
      { id: 4, workflow_id: 1, estado_origen_id: 1, estado_destino_id: 8 },
      { id: 5, workflow_id: 1, estado_origen_id: 2, estado_destino_id: 3 },
      { id: 6, workflow_id: 1, estado_origen_id: 2, estado_destino_id: 8 },
      { id: 7, workflow_id: 1, estado_origen_id: 3, estado_destino_id: 4 },
      { id: 8, workflow_id: 1, estado_origen_id: 3, estado_destino_id: 5 },
      { id: 9, workflow_id: 1, estado_origen_id: 3, estado_destino_id: 8 },
      { id: 10, workflow_id: 1, estado_origen_id: 4, estado_destino_id: 5 },
      { id: 11, workflow_id: 1, estado_origen_id: 4, estado_destino_id: 6 },
      { id: 12, workflow_id: 1, estado_origen_id: 4, estado_destino_id: 7 },
      { id: 13, workflow_id: 1, estado_origen_id: 5, estado_destino_id: 3 },
      { id: 14, workflow_id: 1, estado_origen_id: 5, estado_destino_id: 4 },
      { id: 15, workflow_id: 1, estado_origen_id: 6, estado_destino_id: 4 },
      { id: 16, workflow_id: 1, estado_origen_id: 6, estado_destino_id: 7 },
      { id: 17, workflow_id: 1, estado_origen_id: 7, estado_destino_id: 4 }
    ];

    this.categorias_solicitud = [
      { id: 1, codigo: 'SOPORTE_SW', nombre: 'Soporte sobre Sistemas Existentes', grupo: 'software', activo: true },
      { id: 2, codigo: 'SOPORTE_HW', nombre: 'Mantenimiento y Reparación de Hardware', grupo: 'hardware', activo: true },
      { id: 3, codigo: 'INFRA_RED', nombre: 'Infraestructura, Redes y Accesos', grupo: 'infraestructura', activo: true },
      { id: 4, codigo: 'PROYECTO_NUEVO', nombre: 'Nuevos Proyectos y Mejoras Evolutivas', grupo: 'proyecto', activo: true }
    ];

    this.tipos_solicitud = [
      {
        id: 1,
        codigo: 'SOPORTE_SOFTWARE',
        nombre: 'Soporte de Software / ERP',
        categoria: 'software',
        descripcion: 'Incidencias o consultas sobre sistemas existentes',
        workflow_id: 1,
        sla_horas_objetivo: 16,
        requiere_aprobacion_default: false,
        activo: true,
        esquema_campos_json: [
          { key: 'sistema_afectado', label: 'Sistema / Aplicación afectada', type: 'select', required: true, options: ['ERP Finnegans', 'DY Shigma', 'DY Comex', 'Control Ingresos/Egresos', 'Office 365 / Email', 'Otro'] },
          { key: 'modulo_pantalla', label: 'Módulo o pantalla', type: 'text', required: false, placeholder: 'Ej: Facturación / Remitos' },
          { key: 'usuarios_impactados', label: 'Cantidad de usuarios impactados', type: 'select', required: true, options: ['Solo yo', 'Mi sector', 'Toda la empresa'] },
          { key: 'pasos_reproducir', label: 'Pasos para reproducir el problema', type: 'textarea', required: false, placeholder: 'Describí qué estabas haciendo cuando ocurrió' }
        ]
      },
      {
        id: 2,
        codigo: 'SOPORTE_HARDWARE',
        nombre: 'Soporte y Mantenimiento de Hardware',
        categoria: 'hardware',
        descripcion: 'Fallas, mantenimiento o reemplazo de equipamiento físico',
        workflow_id: 1,
        sla_horas_objetivo: 24,
        requiere_aprobacion_default: false,
        activo: true,
        esquema_campos_json: [
          { key: 'tipo_equipo', label: 'Tipo de equipo', type: 'select', required: true, options: ['Notebook / PC', 'Impresora / Etiquetadora', 'Colector / Lector código barras', 'Teléfono IP / Celular', 'Balanza / Periférico planta'] },
          { key: 'codigo_inventario', label: 'Nro. de inventario / serie', type: 'text', required: false, placeholder: 'Ej: DY-PC-042' },
          { key: 'ubicacion_fisica', label: 'Ubicación física', type: 'text', required: true, placeholder: 'Ej: Planta - Sector Empaque' },
          { key: 'equipo_operativo', label: '¿El equipo sigue operativo?', type: 'select', required: true, options: ['No, totalmente detenido', 'Funciona con fallas', 'Sí, preventivo'] }
        ]
      },
      {
        id: 3,
        codigo: 'INFRAESTRUCTURA',
        nombre: 'Infraestructura, Redes y Accesos',
        categoria: 'infraestructura',
        descripcion: 'Alta/baja de usuarios, VPN, permisos, Wi-Fi o servidores',
        workflow_id: 1,
        sla_horas_objetivo: 24,
        requiere_aprobacion_default: true,
        activo: true,
        esquema_campos_json: [
          { key: 'tipo_requerimiento', label: 'Tipo de gestión', type: 'select', required: true, options: ['Nuevo acceso / usuario', 'Permiso carpeta / SharePoint', 'VPN / Acceso remoto', 'Wi-Fi / Conectividad', 'Otro infraestructura'] },
          { key: 'usuario_beneficiario', label: 'Usuario o puesto beneficiario', type: 'text', required: true, placeholder: 'Nombre completo o email' },
          { key: 'alcance_temporal', label: '¿Es acceso permanente o temporal?', type: 'select', required: true, options: ['Permanente', 'Temporal'] }
        ]
      },
      {
        id: 4,
        codigo: 'NUEVO_PROYECTO',
        nombre: 'Nuevo Proyecto o Mejora Evolutiva',
        categoria: 'proyecto',
        descripcion: 'Requerimiento de nuevo desarrollo, automatización o integración',
        workflow_id: 1,
        sla_horas_objetivo: 120,
        requiere_aprobacion_default: true,
        activo: true,
        esquema_campos_json: [
          { key: 'objetivo_negocio', label: 'Objetivo de negocio esperado', type: 'textarea', required: true, placeholder: '¿Qué problema resuelve o qué ahorro genera?' },
          { key: 'impacto_estimado', label: 'Impacto en el negocio', type: 'select', required: true, options: ['Alto - Estratégico / Regulatorio', 'Medio - Eficiencia operativa', 'Bajo - Mejora visual / menor'] },
          { key: 'frecuencia_uso', label: 'Frecuencia de uso esperada', type: 'select', required: false, options: ['Diaria', 'Semanal', 'Mensual', 'Eventual'] }
        ]
      },
      {
        id: 5,
        codigo: 'EPICA',
        nombre: 'Épica de Proyecto',
        categoria: 'proyecto',
        descripcion: 'Iniciativa mayor que agrupa tareas y solicitudes',
        workflow_id: 1,
        sla_horas_objetivo: 240,
        requiere_aprobacion_default: false,
        activo: true,
        esquema_campos_json: [
          { key: 'sponsor_area', label: 'Sponsor / Líder de negocio', type: 'text', required: false, placeholder: 'Responsable del área' },
          { key: 'hito_clave', label: 'Hito clave / Entregable', type: 'text', required: false, placeholder: 'Ej: Salida a producción Fase 1' }
        ]
      },
      {
        id: 6,
        codigo: 'TAREA',
        nombre: 'Tarea Técnica / Operativa',
        categoria: 'proyecto',
        descripcion: 'Unidad ejecutable en Sprint o Kanban',
        workflow_id: 1,
        sla_horas_objetivo: 48,
        requiere_aprobacion_default: false,
        activo: true,
        esquema_campos_json: [
          { key: 'componente', label: 'Componente / Repositorio', type: 'text', required: false, placeholder: 'Ej: API / Frontend' }
        ]
      },
      {
        id: 7,
        codigo: 'SUBTAREA',
        nombre: 'Subtarea',
        categoria: 'proyecto',
        descripcion: 'Desglose puntual dentro de una tarea o solicitud',
        workflow_id: 1,
        sla_horas_objetivo: 24,
        requiere_aprobacion_default: false,
        activo: false,
        esquema_campos_json: []
      }
    ];

    this.sprints = [
      { id: 1, codigo: 'SPR-2026-12', nombre: 'Sprint 12 · Cierre Diciembre', equipo_sistemas: 'software', objetivo_sprint: 'Estabilizar portal de solicitudes y cerrar pendientes de Planta', fecha_inicio: '2026-12-07', fecha_fin: '2026-12-20', estado: 'activo', creado_por_id: 1 },
      { id: 2, codigo: 'SPR-2027-01', nombre: 'Sprint 13 · Arranque Enero 2027', equipo_sistemas: 'software', objetivo_sprint: 'Integración ERP Finnegans y automatización de remitos', fecha_inicio: '2027-01-04', fecha_fin: '2027-01-17', estado: 'planificado', creado_por_id: 1 },
      { id: 3, codigo: 'SPR-HW-2026-12', nombre: 'Sprint 12 · Infraestructura (Técnico)', equipo_sistemas: 'hardware', objetivo_sprint: 'Mantenimiento etiquetadoras y Wi-Fi depósito', fecha_inicio: '2026-12-07', fecha_fin: '2026-12-20', estado: 'activo', creado_por_id: 2 }
    ];

    this.objetivos = [
      {
        id: 1,
        usuario_id: 1,
        equipo_sistemas: 'software',
        anio: 2026,
        mes: 12,
        fecha_inicio: '2026-12-01',
        fecha_fin: null,
        titulo: 'Lanzamiento integral DY Planner y portal de autoservicio',
        descripcion: 'Centralizar 100% de tickets y proyectos con métricas de SLA',
        peso_porcentaje: 40,
        estado: 'En Progreso',
        progreso_porcentaje: 65,
        creado_por_id: 1
      },
      {
        id: 2,
        usuario_id: 2,
        equipo_sistemas: 'hardware',
        anio: 2026,
        mes: 12,
        fecha_inicio: '2026-12-05',
        fecha_fin: null,
        titulo: 'Automatización de trazabilidad en Planta Empaque',
        descripcion: 'Reducir tiempos muertos de etiquetadoras y balanzas',
        peso_porcentaje: 35,
        estado: 'En Progreso',
        progreso_porcentaje: 40,
        creado_por_id: 1
      },
      {
        id: 3,
        usuario_id: 3,
        equipo_sistemas: 'software',
        anio: 2026,
        mes: 12,
        fecha_inicio: '2026-12-10',
        fecha_fin: null,
        titulo: 'Integración API Finnegans Facturación',
        descripcion: 'Eliminar carga manual de comprobantes',
        peso_porcentaje: 50,
        estado: 'En Pruebas',
        progreso_porcentaje: 50,
        creado_por_id: 1
      }
    ];

    this.objetivo_propietarios = [
      { objetivo_id: 1, usuario_id: 1 },
      { objetivo_id: 1, usuario_id: 3 },
      { objetivo_id: 2, usuario_id: 1 },
      { objetivo_id: 2, usuario_id: 2 },
      { objetivo_id: 3, usuario_id: 3 }
    ];

    this.objetivo_novedades = [
      {
        id: 1,
        objetivo_id: 1,
        autor_id: 1,
        contenido: 'Tableros principales y autenticación Entra ID operativos en producción.',
        progreso_porcentaje: 65,
        estado_objetivo: 'En Progreso',
        creado_en: '2026-12-15 10:30:00'
      },
      {
        id: 2,
        objetivo_id: 2,
        autor_id: 2,
        contenido: 'Relevamiento inicial de impresoras Zebra y balanzas en Línea 2.',
        progreso_porcentaje: 40,
        estado_objetivo: 'En Progreso',
        creado_en: '2026-12-16 14:15:00'
      }
    ];

    const tNow = nowIso();
    this.solicitudes = [
      {
        id: 1,
        codigo: 'DY-0001',
        equipo_sistemas: 'software',
        nivel_jerarquia: 'epica',
        padre_id: null,
        epica_id: null,
        tipo_solicitud_id: 5,
        categoria_id: 4,
        area_id: 1,
        solicitante_id: 1,
        asignado_a_id: 1,
        creado_por_id: 1,
        sprint_id: 1,
        objetivo_id: 1,
        workflow_id: 1,
        estado_id: 4,
        orden_kanban: 1,
        titulo: 'Implementación Portal Unificado de Sistemas (DY Planner)',
        descripcion: 'Unificar soporte técnico, mantenimiento de hardware y planificación ágil de proyectos en una sola plataforma corporativa.',
        datos_dinamicos_json: { sponsor_area: 'Dirección / Sistemas', hito_clave: 'Go-live Enero 2027' },
        prioridad_usuario: 'alta',
        prioridad_sistemas: 'critica',
        justificacion_prioridad: 'Objetivo estratégico Q1 2027 para trazabilidad de gerencia.',
        requiere_aprobacion: false,
        estado_aprobacion: 'no_requerida',
        aprobado_por_id: null,
        fecha_aprobacion: null,
        comentario_aprobacion: null,
        fecha_necesidad: '2027-01-15',
        fecha_limite_sla: addHoursIso(240),
        estimacion_horas: 80,
        horas_registradas: 24,
        solucion_propuesta: 'Despliegue progresivo por módulos con SSO Entra ID.',
        resumen_estado: 'En desarrollo avanzado con pruebas E2E.',
        clonada_desde_id: null,
        creado_en: tNow,
        actualizado_en: tNow,
        cerrado_en: null
      },
      {
        id: 2,
        codigo: 'DY-0002',
        equipo_sistemas: 'software',
        nivel_jerarquia: 'tarea',
        padre_id: 1,
        epica_id: 1,
        tipo_solicitud_id: 6,
        categoria_id: 4,
        area_id: 1,
        solicitante_id: 1,
        asignado_a_id: 3,
        creado_por_id: 1,
        sprint_id: 1,
        objetivo_id: 1,
        workflow_id: 1,
        estado_id: 4,
        orden_kanban: 1,
        titulo: 'Configurar tablero y workflow de transiciones',
        descripcion: 'Permitir movimiento de tarjetas entre estados respetando transiciones y roles permitidos.',
        datos_dinamicos_json: { componente: 'Frontend + Backend Kanban' },
        prioridad_usuario: 'alta',
        prioridad_sistemas: 'alta',
        justificacion_prioridad: 'Habilita seguimiento diario del Sprint 12.',
        requiere_aprobacion: false,
        estado_aprobacion: 'no_requerida',
        aprobado_por_id: null,
        fecha_aprobacion: null,
        comentario_aprobacion: null,
        fecha_necesidad: '2026-12-20',
        fecha_limite_sla: addHoursIso(48),
        estimacion_horas: 16,
        horas_registradas: 6.5,
        solucion_propuesta: null,
        resumen_estado: 'En progreso en rama principal.',
        clonada_desde_id: null,
        creado_en: tNow,
        actualizado_en: tNow,
        cerrado_en: null
      },
      {
        id: 3,
        codigo: 'DY-0003',
        equipo_sistemas: 'hardware',
        nivel_jerarquia: 'solicitud',
        padre_id: null,
        epica_id: null,
        tipo_solicitud_id: 2,
        categoria_id: 2,
        area_id: 2,
        solicitante_id: 5,
        asignado_a_id: 2,
        creado_por_id: 5,
        sprint_id: 1,
        objetivo_id: 2,
        workflow_id: 1,
        estado_id: 3,
        orden_kanban: 1,
        titulo: 'Impresora Zebra de Línea 2 imprime etiquetas desalineadas',
        descripcion: 'Desde esta mañana la etiquetadora térmica de línea 2 corta el código de barras en el margen derecho.',
        datos_dinamicos_json: { tipo_equipo: 'Impresora / Etiquetadora', codigo_inventario: 'DY-ZEB-008', ubicacion_fisica: 'Planta - Empaque Línea 2', equipo_operativo: 'Funciona con fallas' },
        prioridad_usuario: 'critica',
        prioridad_sistemas: 'alta',
        justificacion_prioridad: 'Afecta despacho de producción en línea 2.',
        requiere_aprobacion: false,
        estado_aprobacion: 'no_requerida',
        aprobado_por_id: null,
        fecha_aprobacion: null,
        comentario_aprobacion: null,
        fecha_necesidad: '2026-12-18',
        fecha_limite_sla: addHoursIso(16),
        estimacion_horas: 3,
        horas_registradas: 1.5,
        solucion_propuesta: 'Calibrar sensor de gap y actualizar driver térmico.',
        resumen_estado: 'Helpdesk revisando calibración.',
        clonada_desde_id: null,
        creado_en: tNow,
        actualizado_en: tNow,
        cerrado_en: null
      },
      {
        id: 4,
        codigo: 'DY-0004',
        equipo_sistemas: 'software',
        nivel_jerarquia: 'solicitud',
        padre_id: null,
        epica_id: null,
        tipo_solicitud_id: 4,
        categoria_id: 4,
        area_id: 3,
        solicitante_id: 6,
        asignado_a_id: null,
        creado_por_id: 6,
        sprint_id: null,
        objetivo_id: null,
        workflow_id: 1,
        estado_id: 2,
        orden_kanban: 1,
        titulo: 'Reporte automático de conciliación bancaria semanal',
        descripcion: 'Solicitamos automatizar el cruce de extractos bancarios contra cobranzas en Finnegans.',
        datos_dinamicos_json: { objetivo_negocio: 'Ahorrar 6 horas semanales de conciliación manual', impacto_estimado: 'Alto - Estratégico / Regulatorio', frecuencia_uso: 'Semanal' },
        prioridad_usuario: 'alta',
        prioridad_sistemas: null,
        justificacion_prioridad: null,
        requiere_aprobacion: true,
        estado_aprobacion: 'pendiente',
        aprobado_por_id: null,
        fecha_aprobacion: null,
        comentario_aprobacion: null,
        fecha_necesidad: '2027-01-30',
        fecha_limite_sla: addHoursIso(120),
        estimacion_horas: null,
        horas_registradas: 0,
        solucion_propuesta: null,
        resumen_estado: 'Aguardando aprobación del Gerente Administrativo.',
        clonada_desde_id: null,
        creado_en: tNow,
        actualizado_en: tNow,
        cerrado_en: null
      },
      {
        id: 5,
        codigo: 'DY-0005',
        equipo_sistemas: 'software',
        nivel_jerarquia: 'subtarea',
        padre_id: 2,
        epica_id: 1,
        tipo_solicitud_id: 7,
        categoria_id: 4,
        area_id: 1,
        solicitante_id: 1,
        asignado_a_id: 3,
        creado_por_id: 1,
        sprint_id: 1,
        objetivo_id: 1,
        workflow_id: 1,
        estado_id: 7,
        orden_kanban: 1,
        titulo: 'Definir tabla de transiciones válidas en workflow',
        descripcion: 'Implementar validación estricta de transiciones origen -> destino en backend.',
        datos_dinamicos_json: {},
        prioridad_usuario: 'media',
        prioridad_sistemas: 'media',
        justificacion_prioridad: null,
        requiere_aprobacion: false,
        estado_aprobacion: 'no_requerida',
        aprobado_por_id: null,
        fecha_aprobacion: null,
        comentario_aprobacion: null,
        fecha_necesidad: null,
        fecha_limite_sla: addHoursIso(24),
        estimacion_horas: 4,
        horas_registradas: 3.5,
        solucion_propuesta: 'Completado y verificado.',
        resumen_estado: 'Cerrada',
        clonada_desde_id: null,
        creado_en: tNow,
        actualizado_en: tNow,
        cerrado_en: tNow
      }
    ];

    this.objetivo_solicitudes = [
      { objetivo_id: 1, solicitud_id: 1 },
      { objetivo_id: 1, solicitud_id: 2 },
      { objetivo_id: 2, solicitud_id: 3 }
    ];

    this.solicitud_relaciones = [
      { id: 1, solicitud_origen_id: 5, solicitud_destino_id: 2, tipo_relacion: 'bloquea', creado_por_id: 1, creado_en: tNow },
      { id: 2, solicitud_origen_id: 2, solicitud_destino_id: 5, tipo_relacion: 'es_bloqueada_por', creado_por_id: 1, creado_en: tNow }
    ];

    this.solicitud_seguidores = [
      { solicitud_id: 3, usuario_id: 4, motivo: 'notificador_automatico', creado_en: tNow },
      { solicitud_id: 4, usuario_id: 7, motivo: 'aprobador', creado_en: tNow }
    ];

    this.solicitud_autorizadores = [];

    this.solicitud_checklist = [
      { id: 1, solicitud_id: 2, texto: 'Validar diseño responsive en escritorio y móvil', completado: true, orden: 1, creado_por_id: 1, creado_en: tNow, actualizado_en: tNow },
      { id: 2, solicitud_id: 2, texto: 'Verificar permisos por rol y sanitización HTML', completado: false, orden: 2, creado_por_id: 1, creado_en: tNow, actualizado_en: tNow }
    ];

    this.novedades = [
      {
        id: 1,
        solicitud_id: 3,
        tipo_novedad: 'respuesta_sistemas',
        visibilidad: 'publica',
        autor_id: 2,
        contenido: 'Recibimos el reporte. Pasamos por Empaque Línea 2 a revisar la calibración del cabezal y el sensor de etiquetas.',
        horas_hombre: 1.0,
        url_referencia: null,
        notificar_email: true,
        email_enviado_en: tNow,
        teams_enviado_en: null,
        creado_en: tNow,
        actualizado_en: tNow
      },
      {
        id: 2,
        solicitud_id: 3,
        tipo_novedad: 'nota_interna',
        visibilidad: 'interna',
        autor_id: 2,
        contenido: 'Nota interna IT: verificar si tenemos rodillo de repuesto Zebra ZT230 en pañol de sistemas.',
        horas_hombre: 0.5,
        url_referencia: null,
        notificar_email: false,
        email_enviado_en: null,
        teams_enviado_en: null,
        creado_en: tNow,
        actualizado_en: tNow
      },
      {
        id: 3,
        solicitud_id: 2,
        tipo_novedad: 'avance',
        visibilidad: 'publica',
        autor_id: 3,
        contenido: 'Implementado modelo de columnas Kanban y validación de transiciones en API.',
        horas_hombre: 6.5,
        url_referencia: null,
        notificar_email: false,
        email_enviado_en: null,
        teams_enviado_en: null,
        creado_en: tNow,
        actualizado_en: tNow
      }
    ];

    this.adjuntos = [];
    this.upload_chunks = [];
    this.notificaciones_log = [];
    this.push_subscriptions = [];
    this.auditoria = [
      {
        id: 1,
        tabla_nombre: 'solicitudes',
        registro_id: '1',
        operacion: 'INSERT',
        usuario_actor: 'gabriel@donyeyo.com.ar',
        datos_anteriores_json: null,
        datos_nuevos_json: { codigo: 'DY-0001', titulo: 'Implementación Portal Unificado de Sistemas (DY Planner)' },
        creado_en: tNow
      }
    ];

    this.configuraciones = {
      'general.nombre_sistema': { valor_json: { valor: 'DY Planner' }, categoria: 'general', descripcion: 'Nombre visible del portal', es_sensible: false },
      'general.auto_asignar_codigo_prefijo': { valor_json: { valor: 'DY' }, categoria: 'general', descripcion: 'Prefijo de código de solicitud', es_sensible: false },
      'sla.horas_por_prioridad': { valor_json: { critica: 4, alta: 16, media: 48, baja: 96 }, categoria: 'sla', descripcion: 'Horas SLA por prioridad Sistemas', es_sensible: false },
      'adjuntos.extensiones_permitidas': { valor_json: ['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.txt', '.csv', '.xlsx', '.xls', '.docx', '.doc', '.pptx', '.zip', '.log'], categoria: 'adjuntos', descripcion: 'Extensiones permitidas', es_sensible: false },
      'adjuntos.extensiones_bloqueadas': { valor_json: ['.exe', '.bat', '.cmd', '.msi', '.ps1', '.vbs', '.js', '.mjs', '.cjs', '.sh', '.dll', '.scr', '.jar', '.hta', '.com', '.pif', '.reg'], categoria: 'adjuntos', descripcion: 'Extensiones bloqueadas por seguridad', es_sensible: false },
      'adjuntos.tamano_max_mb': { valor_json: { valor: 10 }, categoria: 'adjuntos', descripcion: 'Tamaño máximo de adjunto (MB)', es_sensible: false },
      'notificaciones.email_al_responder': { valor_json: { habilitado: true, copiar_lideres: true }, categoria: 'notificaciones', descripcion: 'Email automático al responder una solicitud', es_sensible: false },
      'notificaciones.teams_al_crear': { valor_json: { habilitado: true }, categoria: 'teams', descripcion: 'Enviar tarjeta Teams al crear solicitudes críticas', es_sensible: false },
      'notificaciones.teams_al_responder': { valor_json: { habilitado: false }, categoria: 'teams', descripcion: 'Enviar tarjeta Teams en respuestas de Sistemas', es_sensible: false },
      'informes.emails_destinatarios_periodicos': { valor_json: ['gerencia@donyeyo.com.ar', 'sistemas@donyeyo.com.ar'], categoria: 'informes', descripcion: 'Emails destinatarios de informes periódicos y gerenciales', es_sensible: false },
      'informes.frecuencia_envio': { valor_json: { frecuencia: 'semanal', dia: 'lunes', hora: '08:30' }, categoria: 'informes', descripcion: 'Frecuencia de informes periódicos', es_sensible: false }
    };
  }

  _audit(tabla, id, operacion, actor, antes = null, despues = null) {
    this.auditoria.unshift({
      id: ++this.seq.auditoria,
      tabla_nombre: tabla,
      registro_id: String(id),
      operacion,
      usuario_actor: actor || 'sistema@donyeyo.com.ar',
      datos_anteriores_json: antes ? clone(antes) : null,
      datos_nuevos_json: despues ? clone(despues) : null,
      creado_en: nowIso()
    });
  }

  _hydrateUser(u) {
    if (!u) return null;
    const area = this.areas.find((a) => a.id === u.area_id);
    const es_lider = u.roles.includes('responsable') || this.usuario_notificadores.some((n) => n.notificado_usuario_id === u.id && n.activo);
    return {
      ...clone(u),
      es_externo: Boolean(u.es_externo),
      area_nombre: area ? area.nombre : null,
      es_lider
    };
  }

  _hydrateSolicitud(s) {
    if (!s) return null;
    const tipo = this.tipos_solicitud.find((t) => t.id === s.tipo_solicitud_id);
    const cat = this.categorias_solicitud.find((c) => c.id === s.categoria_id);
    const area = this.areas.find((a) => a.id === s.area_id);
    const estado = this.workflow_estados.find((e) => e.id === s.estado_id);
    const solicitante = this.usuarios.find((u) => u.id === s.solicitante_id);
    const asignado = this.usuarios.find((u) => u.id === s.asignado_a_id);
    const aprobador = this.usuarios.find((u) => u.id === s.aprobado_por_id);
    const sprint = this.sprints.find((sp) => sp.id === s.sprint_id);
    const objetivo = this.objetivos.find((o) => o.id === s.objetivo_id);
    const epica = s.epica_id ? this.solicitudes.find((ep) => ep.id === s.epica_id) : null;
    const padre = s.padre_id ? this.solicitudes.find((pa) => pa.id === s.padre_id) : null;
    const bloqueadaPor = this.solicitud_relaciones.some(
      (r) => r.solicitud_origen_id === s.id && r.tipo_relacion === 'es_bloqueada_por'
    );

    return {
      ...clone(s),
      tipo_codigo: tipo?.codigo || null,
      tipo_nombre: tipo?.nombre || null,
      tipo_categoria: tipo?.categoria || null,
      categoria_nombre: cat?.nombre || null,
      area_nombre: area?.nombre || null,
      estado_codigo: estado?.codigo || null,
      estado_nombre: estado?.nombre || null,
      estado_tipo: estado?.tipo_estado || null,
      estado_color: estado?.color_hex || '#64748b',
      estado_es_final: Boolean(estado?.es_final),
      solicitante_nombre: solicitante?.nombre || null,
      solicitante_email: solicitante?.email || null,
      asignado_nombre: asignado?.nombre || null,
      asignado_email: asignado?.email || null,
      aprobador_nombre: aprobador?.nombre || null,
      sprint_nombre: sprint?.nombre || null,
      objetivo_titulo: objetivo?.titulo || null,
      epica_codigo: epica?.codigo || null,
      epica_titulo: epica?.titulo || null,
      padre_codigo: padre?.codigo || null,
      padre_titulo: padre?.titulo || null,
      esta_bloqueada: bloqueadaPor,
      cantidad_subtareas: this.solicitudes.filter((sub) => sub.padre_id === s.id).length,
      subtareas_total: this.solicitudes.filter((sub) => sub.padre_id === s.id && sub.nivel_jerarquia === 'subtarea').length,
      subtareas_completadas: this.solicitudes.filter((sub) => {
        if (sub.padre_id !== s.id || sub.nivel_jerarquia !== 'subtarea') return false;
        const st = this.workflow_estados.find((e) => e.id === sub.estado_id);
        return Boolean(st?.es_final);
      }).length,
      checklist_total: this.solicitud_checklist.filter((c) => c.solicitud_id === s.id).length,
      checklist_completados: this.solicitud_checklist.filter((c) => c.solicitud_id === s.id && c.completado).length,
      cantidad_adjuntos: this.adjuntos.filter((a) => a.solicitud_id === s.id).length,
      cantidad_novedades: this.novedades.filter((n) => n.solicitud_id === s.id).length
    };
  }

  async ping() {
    return true;
  }

  async findUserByEmail(email) {
    const clean = String(email || '').trim().toLowerCase();
    const u = this.usuarios.find((item) => item.email.toLowerCase() === clean);
    return this._hydrateUser(u);
  }

  async findUserById(id) {
    const u = this.usuarios.find((item) => item.id === Number(id));
    return this._hydrateUser(u);
  }

  async listUsers() {
    return this.usuarios.map((u) => this._hydrateUser(u));
  }

  async createUser(data, actorEmail) {
    const cleanEmail = String(data.email || '').trim().toLowerCase();
    const existing = this.usuarios.find((u) => u.email.toLowerCase() === cleanEmail);
    if (existing) {
      const err = new Error(`Ya existe un usuario registrado con el email ${cleanEmail}.`);
      err.statusCode = 409;
      throw err;
    }
    const roles = Array.isArray(data.roles) && data.roles.length > 0
      ? normalizeAndValidateUserRoles(data.roles)
      : ['solicitante'];
    const nuevo = {
      id: ++this.seq.usuarios,
      email: cleanEmail,
      nombre: String(data.nombre || '').trim(),
      area_id: data.area_id || null,
      cargo: data.cargo || null,
      teams_user_id: data.teams_user_id || null,
      es_externo: Boolean(data.es_externo),
      activo: data.activo !== false,
      roles
    };
    this.usuarios.push(nuevo);
    this._audit('usuarios', nuevo.id, 'INSERT', actorEmail, null, nuevo);
    return this._hydrateUser(nuevo);
  }

  async updateUser(id, patch, actorEmail) {
    const idx = this.usuarios.findIndex((u) => u.id === Number(id));
    if (idx === -1) return null;
    const before = clone(this.usuarios[idx]);
    const current = this.usuarios[idx];
    const prevBaseRole = resolveBaseRole(current.roles);

    if (patch.email !== undefined) {
      const cleanEmail = String(patch.email).trim().toLowerCase();
      const dup = this.usuarios.find((u) => u.id !== current.id && u.email.toLowerCase() === cleanEmail);
      if (dup) {
        const err = new Error(`Ya existe otro usuario con el email ${cleanEmail}.`);
        err.statusCode = 409;
        throw err;
      }
      current.email = cleanEmail;
    }
    if (patch.nombre !== undefined) current.nombre = patch.nombre;
    if (patch.area_id !== undefined) current.area_id = patch.area_id;
    if (patch.cargo !== undefined) current.cargo = patch.cargo;
    if (patch.es_externo !== undefined) current.es_externo = Boolean(patch.es_externo);
    if (patch.activo !== undefined) current.activo = patch.activo;
    if (Array.isArray(patch.roles) && patch.roles.length > 0) {
      current.roles = normalizeAndValidateUserRoles(patch.roles);
    }
    this._audit('usuarios', id, 'UPDATE', actorEmail, before, current);

    // Si se promovió de solicitante a responsable / gerencia / Sistemas,
    // sus solicitudes pendientes de aprobación de área pasan a Nueva (pendientes de aprobación de Sistemas).
    const nextBaseRole = resolveBaseRole(current.roles);
    if (prevBaseRole === 'solicitante' && nextBaseRole !== 'solicitante') {
      const actor = this.usuarios.find((u) => u.email.toLowerCase() === String(actorEmail || '').toLowerCase()) || current;
      const pendingSols = this.solicitudes.filter(
        (s) => s.solicitante_id === current.id && s.nivel_jerarquia === 'solicitud' && s.estado_aprobacion === 'pendiente'
      );
      for (const sol of pendingSols) {
        const solBefore = clone(sol);
        const nuevaEst = this.workflow_estados.find((e) => e.workflow_id === sol.workflow_id && e.codigo === 'NUEVA');
        sol.requiere_aprobacion = false;
        sol.estado_aprobacion = 'no_requerida';
        if (nuevaEst) sol.estado_id = nuevaEst.id;
        sol.actualizado_en = nowIso();
        this._audit('solicitudes', sol.id, 'UPDATE', actorEmail, solBefore, sol);
        this.novedades.push({
          id: ++this.seq.novedades,
          solicitud_id: sol.id,
          tipo_novedad: 'sistema',
          visibilidad: 'publica',
          autor_id: actor.id,
          contenido: `Rol de ${current.nombre} actualizado a **${nextBaseRole}**. La solicitud pasó automáticamente a estado **Nueva**, pendiente de aprobación por Sistemas.`,
          horas_hombre: 0,
          url_referencia: null,
          notificar_email: false,
          email_enviado_en: null,
          teams_enviado_en: null,
          creado_en: nowIso()
        });
      }
    }

    return this._hydrateUser(current);
  }

  async deleteUser(id, actorEmail) {
    const uid = Number(id);
    const idx = this.usuarios.findIndex((u) => u.id === uid);
    if (idx === -1) return false;
    const refs = [];
    const solCount = this.solicitudes.filter(
      (s) => s.solicitante_id === uid || s.asignado_a_id === uid || s.creado_por_id === uid || s.aprobado_por_id === uid
    ).length;
    if (solCount > 0) refs.push(`${solCount} solicitud(es)`);
    const novCount = this.novedades.filter((n) => n.autor_id === uid).length;
    if (novCount > 0) refs.push(`${novCount} novedad(es)`);
    const objCount = this.objetivos.filter((o) => o.usuario_id === uid).length +
      this.objetivo_propietarios.filter((op) => op.usuario_id === uid).length;
    if (objCount > 0) refs.push(`${objCount} objetivo(s)`);
    const objNovCount = this.objetivo_novedades.filter((n) => n.autor_id === uid).length;
    if (objNovCount > 0) refs.push(`${objNovCount} novedad(es) de objetivo`);
    const spCount = this.sprints.filter((sp) => sp.creado_por_id === uid).length;
    if (spCount > 0) refs.push(`${spCount} sprint(s)`);
    const notCount = this.usuario_notificadores.filter((n) => n.usuario_id === uid || n.notificado_usuario_id === uid).length;
    if (notCount > 0) refs.push(`${notCount} asociación(es) de notificación`);
    const regCount = this.reglas_aprobacion.filter((r) => r.usuario_id === uid || r.aprobador_usuario_id === uid).length;
    if (regCount > 0) refs.push(`${regCount} regla(s) de aprobación`);
    const adjCount = this.adjuntos.filter((a) => a.subido_por_id === uid).length;
    if (adjCount > 0) refs.push(`${adjCount} adjunto(s)`);
    const segCount = this.solicitud_seguidores.filter((seg) => seg.usuario_id === uid).length;
    if (segCount > 0) refs.push(`${segCount} seguimiento(s)`);

    if (refs.length > 0) {
      const err = new Error(`No se puede eliminar el usuario porque tiene registros asociados: ${refs.join(', ')}. Podés desactivarlo en su lugar.`);
      err.statusCode = 409;
      throw err;
    }

    const removed = clone(this.usuarios[idx]);
    this.usuarios.splice(idx, 1);
    this._audit('usuarios', uid, 'DELETE', actorEmail, removed, null);
    return true;
  }

  async getNotificadoresForUser(usuarioId) {
    const user = this.usuarios.find((u) => u.id === Number(usuarioId));
    const matches = this.usuario_notificadores.filter(
      (n) => n.activo && (n.usuario_id === Number(usuarioId) || (user?.area_id && n.area_id === user.area_id && n.usuario_id === Number(usuarioId)))
    );
    return matches.map((n) => {
      const dest = this.usuarios.find((u) => u.id === n.notificado_usuario_id);
      return {
        ...clone(n),
        email: dest?.email || null,
        nombre: dest?.nombre || null
      };
    }).filter((n) => n.email);
  }

  async listNotificadores() {
    return this.usuario_notificadores.map((n) => {
      const colab = this.usuarios.find((u) => u.id === n.usuario_id);
      const leader = this.usuarios.find((u) => u.id === n.notificado_usuario_id);
      const area = this.areas.find((a) => a.id === n.area_id);
      return {
        ...clone(n),
        usuario_nombre: colab?.nombre || null,
        usuario_email: colab?.email || null,
        notificado_nombre: leader?.nombre || null,
        notificado_email: leader?.email || null,
        area_nombre: area?.nombre || null
      };
    });
  }

  async upsertNotificador(data, actorEmail) {
    const existing = this.usuario_notificadores.find(
      (n) => n.usuario_id === Number(data.usuario_id) && n.notificado_usuario_id === Number(data.notificado_usuario_id)
    );
    if (existing) {
      const before = clone(existing);
      Object.assign(existing, {
        area_id: data.area_id ?? existing.area_id,
        requiere_aprobacion: Boolean(data.requiere_aprobacion),
        notificar_creacion: data.notificar_creacion !== false,
        notificar_respuestas: data.notificar_respuestas !== false,
        activo: true
      });
      this._audit('usuario_notificadores', existing.id, 'UPDATE', actorEmail, before, existing);
      return clone(existing);
    }
    const nuevo = {
      id: ++this.seq.notificadores,
      usuario_id: Number(data.usuario_id),
      notificado_usuario_id: Number(data.notificado_usuario_id),
      area_id: data.area_id || null,
      requiere_aprobacion: Boolean(data.requiere_aprobacion),
      notificar_creacion: data.notificar_creacion !== false,
      notificar_respuestas: data.notificar_respuestas !== false,
      activo: true
    };
    this.usuario_notificadores.push(nuevo);
    this._audit('usuario_notificadores', nuevo.id, 'INSERT', actorEmail, null, nuevo);
    return clone(nuevo);
  }

  async deleteNotificador(id, actorEmail) {
    const idx = this.usuario_notificadores.findIndex((n) => n.id === Number(id));
    if (idx === -1) return false;
    const [removed] = this.usuario_notificadores.splice(idx, 1);
    this._audit('usuario_notificadores', id, 'DELETE', actorEmail, removed, null);
    return true;
  }

  async listReglasAprobacion() {
    return this.reglas_aprobacion.map((r) => {
      const area = this.areas.find((a) => a.id === r.area_id);
      const user = this.usuarios.find((u) => u.id === r.usuario_id);
      const tipo = this.tipos_solicitud.find((t) => t.id === r.tipo_solicitud_id);
      const aprobador = this.usuarios.find((u) => u.id === r.aprobador_usuario_id);
      return {
        ...clone(r),
        area_nombre: area?.nombre || null,
        usuario_nombre: user?.nombre || null,
        tipo_nombre: tipo?.nombre || null,
        aprobador_nombre: aprobador?.nombre || null,
        aprobador_email: aprobador?.email || null
      };
    });
  }

  async createReglaAprobacion(data, actorEmail) {
    const nueva = {
      id: ++this.seq.reglas,
      area_id: data.area_id || null,
      usuario_id: data.usuario_id || null,
      tipo_solicitud_id: data.tipo_solicitud_id || null,
      aprobador_usuario_id: Number(data.aprobador_usuario_id),
      requiere_aprobacion: Boolean(data.requiere_aprobacion),
      orden_aprobacion: Number(data.orden_aprobacion || 1),
      activo: data.activo !== false
    };
    this.reglas_aprobacion.push(nueva);
    this._audit('reglas_aprobacion', nueva.id, 'INSERT', actorEmail, null, nueva);
    return clone(nueva);
  }

  async deleteReglaAprobacion(id, actorEmail) {
    const idx = this.reglas_aprobacion.findIndex((r) => r.id === Number(id));
    if (idx === -1) return false;
    const [removed] = this.reglas_aprobacion.splice(idx, 1);
    this._audit('reglas_aprobacion', id, 'DELETE', actorEmail, removed, null);
    return true;
  }

  async evaluateApprovalRequirement({ usuarioId, areaId, tipoSolicitudId }) {
    const tipo = this.tipos_solicitud.find((t) => t.id === Number(tipoSolicitudId));
    const area = this.areas.find((a) => a.id === Number(areaId));
    const notificadores = await this.getNotificadoresForUser(usuarioId);
    const aprobadoresIds = new Set();
    let requiere = false;

    for (const n of notificadores) {
      if (n.requiere_aprobacion) {
        requiere = true;
        aprobadoresIds.add(n.notificado_usuario_id);
      }
    }

    const matchingRules = this.reglas_aprobacion.filter((r) => {
      if (!r.activo) return false;
      const matchUser = r.usuario_id === null || r.usuario_id === Number(usuarioId);
      const matchArea = r.area_id === null || r.area_id === Number(areaId);
      const matchTipo = r.tipo_solicitud_id === null || r.tipo_solicitud_id === Number(tipoSolicitudId);
      return matchUser && matchArea && matchTipo;
    });

    for (const rule of matchingRules) {
      if (rule.requiere_aprobacion) {
        requiere = true;
        aprobadoresIds.add(rule.aprobador_usuario_id);
      }
    }

    if (tipo?.requiere_aprobacion_default || area?.requiere_aprobacion_default) {
      if (notificadores.length > 0 || aprobadoresIds.size > 0 || tipo?.requiere_aprobacion_default) {
        requiere = true;
        for (const n of notificadores) aprobadoresIds.add(n.notificado_usuario_id);
      }
    }

    return {
      requiere_aprobacion: requiere,
      aprobadores_ids: Array.from(aprobadoresIds)
    };
  }

  async getSubordinateIdsForLeader(leaderId) {
    const ids = new Set();
    for (const n of this.usuario_notificadores) {
      if (n.activo && n.notificado_usuario_id === Number(leaderId)) {
        ids.add(n.usuario_id);
      }
    }
    for (const r of this.reglas_aprobacion) {
      if (r.activo && r.aprobador_usuario_id === Number(leaderId) && r.usuario_id) {
        ids.add(r.usuario_id);
      }
    }
    return Array.from(ids);
  }

  async getResponsablesByArea(areaId) {
    if (!areaId) return [];
    const targetAreaId = Number(areaId);
    const matches = this.usuarios.filter(
      (u) => u.activo && Number(u.area_id) === targetAreaId && Array.isArray(u.roles) && u.roles.includes('responsable')
    );
    return matches.map((u) => clone(u));
  }

  async countPendingApprovalsForUser(currentUser) {
    if (!currentUser) return 0;
    const isSysadmin = Boolean(currentUser.es_sysadmin || currentUser.roles?.includes('sysadmin'));
    const isGerencia = Boolean(currentUser.es_gerencia || currentUser.roles?.includes('gerencia'));
    if (isSysadmin || isGerencia) {
      return this.solicitudes.filter((s) => s.estado_aprobacion === 'pendiente').length;
    }
    if (currentUser.es_equipo_sistemas) {
      const team = currentUser.equipo_sistemas || resolveUserTeam(currentUser.roles) || 'software';
      return this.solicitudes.filter((s) => s.estado_aprobacion === 'pendiente' && ((s.equipo_sistemas || 'software') === team || s.equipo_sistemas === 'sin_clasificar')).length;
    }
    const subIds = currentUser.es_lider ? await this.getSubordinateIdsForLeader(currentUser.id) : [];
    return this.solicitudes.filter((s) => {
      if (s.estado_aprobacion !== 'pendiente') return false;
      if (this.solicitud_autorizadores.some((sa) => sa.solicitud_id === s.id && sa.usuario_id === currentUser.id && sa.estado === 'pendiente')) return true;
      if (currentUser.es_lider && subIds.includes(s.solicitante_id)) return true;
      if (currentUser.es_lider && currentUser.area_id && Number(s.area_id) === Number(currentUser.area_id)) return true;
      return currentUser.es_lider && this.solicitud_seguidores.some((seg) => seg.solicitud_id === s.id && seg.usuario_id === currentUser.id);
    }).length;
  }

  async getCatalogos() {
    return {
      areas: clone(this.areas.filter((a) => a.activo)),
      roles: clone(this.roles),
      equipos_sistemas: Object.values(TEAMS_META),
      categorias: clone(this.categorias_solicitud.filter((c) => c.activo)),
      tipos_solicitud: clone(this.tipos_solicitud.filter((t) => t.activo && t.codigo !== 'SUBTAREA')),
      workflows: clone(this.workflows.filter((w) => w.activo)),
      workflow_estados: clone(this.workflow_estados).sort((a, b) => a.orden - b.orden),
      workflow_transiciones: clone(this.workflow_transiciones),
      sprints: clone(this.sprints),
      objetivo_estados: getObjetivoEstados(),
      tecnicos: this.usuarios
        .filter((u) => u.activo && u.roles.some((r) => ['sysadmin', 'hardware', 'software'].includes(r)))
        .map((u) => {
          const hydrated = this._hydrateUser(u);
          return { ...hydrated, equipo_sistemas: resolveUserTeam(u.roles) };
        }),
      usuarios_basicos: this.usuarios
        .filter((u) => u.activo)
        .map((u) => ({ id: u.id, nombre: u.nombre, email: u.email, area_id: u.area_id, roles: u.roles, equipo_sistemas: resolveUserTeam(u.roles) }))
    };
  }

  async listAreas() {
    return clone(this.areas);
  }

  async createArea(data, actorEmail) {
    const nueva = {
      id: ++this.seq.areas,
      codigo: String(data.codigo).toUpperCase().trim(),
      nombre: data.nombre,
      descripcion: data.descripcion || '',
      requiere_aprobacion_default: Boolean(data.requiere_aprobacion_default),
      activo: true
    };
    this.areas.push(nueva);
    this._audit('areas', nueva.id, 'INSERT', actorEmail, null, nueva);
    return clone(nueva);
  }

  async updateArea(id, patch, actorEmail) {
    const area = this.areas.find((a) => a.id === Number(id));
    if (!area) return null;
    const before = clone(area);
    Object.assign(area, patch);
    this._audit('areas', id, 'UPDATE', actorEmail, before, area);
    return clone(area);
  }

  async deleteArea(id, actorEmail) {
    const numId = Number(id);
    const idx = this.areas.findIndex((a) => a.id === numId);
    if (idx === -1) return false;

    const solCount = this.solicitudes.filter((s) => Number(s.area_id) === numId).length;
    const usrCount = this.usuarios.filter((u) => Number(u.area_id) === numId).length;
    const ruleCount = this.reglas_aprobacion.filter((r) => Number(r.area_id) === numId).length;
    const notifCount = this.usuario_notificadores.filter((n) => Number(n.area_id) === numId).length;
    const total = solCount + usrCount + ruleCount + notifCount;

    if (total > 0) {
      const reasons = [];
      if (solCount) reasons.push(`${solCount} solicitud(es)`);
      if (usrCount) reasons.push(`${usrCount} usuario(s)`);
      if (ruleCount) reasons.push(`${ruleCount} regla(s) de aprobación`);
      if (notifCount) reasons.push(`${notifCount} asociación(es) de notificación`);
      const err = new Error(`No se puede eliminar el área porque está en uso en: ${reasons.join(', ')}.`);
      err.statusCode = 409;
      throw err;
    }

    const [removed] = this.areas.splice(idx, 1);
    this._audit('areas', numId, 'DELETE', actorEmail, removed, null);
    return true;
  }

  async createTipoSolicitud(data, actorEmail) {
    const nuevo = {
      id: ++this.seq.tipos,
      codigo: String(data.codigo).toUpperCase().trim(),
      nombre: data.nombre,
      categoria: data.categoria || 'soporte',
      descripcion: data.descripcion || '',
      workflow_id: Number(data.workflow_id || 1),
      sla_horas_objetivo: Number(data.sla_horas_objetivo || 24),
      requiere_aprobacion_default: Boolean(data.requiere_aprobacion_default),
      esquema_campos_json: Array.isArray(data.esquema_campos_json) ? data.esquema_campos_json : [],
      activo: true
    };
    this.tipos_solicitud.push(nuevo);
    this._audit('tipos_solicitud', nuevo.id, 'INSERT', actorEmail, null, nuevo);
    return clone(nuevo);
  }

  async updateTipoSolicitud(id, patch, actorEmail) {
    const tipo = this.tipos_solicitud.find((t) => t.id === Number(id));
    if (!tipo) return null;
    const before = clone(tipo);
    Object.assign(tipo, patch);
    this._audit('tipos_solicitud', id, 'UPDATE', actorEmail, before, tipo);
    return clone(tipo);
  }

  async deleteTipoSolicitud(id, actorEmail) {
    const numId = Number(id);
    const idx = this.tipos_solicitud.findIndex((t) => t.id === numId);
    if (idx === -1) return false;

    const solCount = this.solicitudes.filter((s) => Number(s.tipo_solicitud_id) === numId).length;
    const ruleCount = this.reglas_aprobacion.filter((r) => Number(r.tipo_solicitud_id) === numId).length;
    if (solCount > 0 || ruleCount > 0) {
      const reasons = [];
      if (solCount) reasons.push(`${solCount} solicitud(es)`);
      if (ruleCount) reasons.push(`${ruleCount} regla(s) de aprobación`);
      const err = new Error(`No se puede eliminar el tipo de solicitud porque está en uso en: ${reasons.join(', ')}.`);
      err.statusCode = 409;
      throw err;
    }

    const [removed] = this.tipos_solicitud.splice(idx, 1);
    this._audit('tipos_solicitud', numId, 'DELETE', actorEmail, removed, null);
    return true;
  }

  async addTipoCampoOption(tipoId, fieldKey, value, actorEmail) {
    const tipo = this.tipos_solicitud.find((t) => t.id === Number(tipoId));
    if (!tipo) {
      const err = new Error('Tipo de solicitud no encontrado.');
      err.statusCode = 404;
      throw err;
    }
    const schema = Array.isArray(tipo.esquema_campos_json) ? tipo.esquema_campos_json : [];
    const field = schema.find((f) => f.key === fieldKey && f.type === 'select');
    if (!field) {
      const err = new Error('Campo de lista desplegable no encontrado.');
      err.statusCode = 404;
      throw err;
    }
    const cleanVal = String(value || '').trim();
    const options = Array.isArray(field.options) ? [...field.options] : [];
    if (options.some((o) => String(o).trim().toLowerCase() === cleanVal.toLowerCase())) {
      const err = new Error(`La opción "${cleanVal}" ya existe en esta lista.`);
      err.statusCode = 409;
      throw err;
    }
    const before = clone(tipo);
    options.push(cleanVal);
    field.options = options;
    this._audit('tipos_solicitud', tipo.id, 'UPDATE', actorEmail, before, tipo);
    return clone(tipo);
  }

  async updateTipoCampoOption(tipoId, fieldKey, oldValue, newValue, actorEmail) {
    const tipo = this.tipos_solicitud.find((t) => t.id === Number(tipoId));
    if (!tipo) {
      const err = new Error('Tipo de solicitud no encontrado.');
      err.statusCode = 404;
      throw err;
    }
    const schema = Array.isArray(tipo.esquema_campos_json) ? tipo.esquema_campos_json : [];
    const field = schema.find((f) => f.key === fieldKey && f.type === 'select');
    if (!field) {
      const err = new Error('Campo de lista desplegable no encontrado.');
      err.statusCode = 404;
      throw err;
    }
    const options = Array.isArray(field.options) ? [...field.options] : [];
    const idx = options.findIndex((o) => o === oldValue);
    if (idx === -1) {
      const err = new Error(`La opción "${oldValue}" no existe en esta lista.`);
      err.statusCode = 404;
      throw err;
    }
    const cleanNew = String(newValue || '').trim();
    if (options.some((o, i) => i !== idx && String(o).trim().toLowerCase() === cleanNew.toLowerCase())) {
      const err = new Error(`Ya existe una opción llamada "${cleanNew}" en esta lista.`);
      err.statusCode = 409;
      throw err;
    }

    const before = clone(tipo);
    options[idx] = cleanNew;
    field.options = options;

    for (const sol of this.solicitudes) {
      if (Number(sol.tipo_solicitud_id) === Number(tipoId) && sol.datos_dinamicos_json?.[fieldKey] === oldValue) {
        sol.datos_dinamicos_json = { ...sol.datos_dinamicos_json, [fieldKey]: cleanNew };
      }
    }

    this._audit('tipos_solicitud', tipo.id, 'UPDATE', actorEmail, before, tipo);
    return clone(tipo);
  }

  async deleteTipoCampoOption(tipoId, fieldKey, value, actorEmail) {
    const tipo = this.tipos_solicitud.find((t) => t.id === Number(tipoId));
    if (!tipo) {
      const err = new Error('Tipo de solicitud no encontrado.');
      err.statusCode = 404;
      throw err;
    }
    const schema = Array.isArray(tipo.esquema_campos_json) ? tipo.esquema_campos_json : [];
    const field = schema.find((f) => f.key === fieldKey && f.type === 'select');
    if (!field) {
      const err = new Error('Campo de lista desplegable no encontrado.');
      err.statusCode = 404;
      throw err;
    }
    const options = Array.isArray(field.options) ? [...field.options] : [];
    if (!options.includes(value)) {
      const err = new Error(`La opción "${value}" no existe en esta lista.`);
      err.statusCode = 404;
      throw err;
    }

    const usageCount = this.solicitudes.filter(
      (s) => Number(s.tipo_solicitud_id) === Number(tipoId) && s.datos_dinamicos_json?.[fieldKey] === value
    ).length;
    if (usageCount > 0) {
      const err = new Error(
        `No se puede eliminar la opción "${value}" porque está asignada en ${usageCount} solicitud(es).`
      );
      err.statusCode = 409;
      throw err;
    }

    const before = clone(tipo);
    field.options = options.filter((o) => o !== value);
    this._audit('tipos_solicitud', tipo.id, 'UPDATE', actorEmail, before, tipo);
    return clone(tipo);
  }

  async getConfigValue(clave) {
    return this.configuraciones[clave] ? clone(this.configuraciones[clave].valor_json) : null;
  }

  async listConfigs() {
    return Object.entries(this.configuraciones).map(([clave, val]) => ({
      clave,
      ...clone(val)
    }));
  }

  async updateConfigs(configsMap, actorUser) {
    for (const [clave, valor] of Object.entries(configsMap || {})) {
      const prev = this.configuraciones[clave] ? clone(this.configuraciones[clave]) : null;
      if (!this.configuraciones[clave]) {
        this.configuraciones[clave] = {
          categoria: clave.split('.')[0] || 'general',
          valor_json: valor,
          descripcion: clave,
          es_sensible: false
        };
      } else {
        this.configuraciones[clave].valor_json = valor;
      }
      this._audit('configuraciones', clave, prev ? 'UPDATE' : 'INSERT', actorUser?.email, prev, this.configuraciones[clave]);
    }
    return this.listConfigs();
  }

  async listSolicitudes(filters = {}, currentUser = null) {
    let items = [...this.solicitudes];

    if (currentUser) {
      const isSysadmin = Boolean(currentUser.es_sysadmin || currentUser.roles?.includes('sysadmin'));
      const isGerencia = Boolean(currentUser.es_gerencia || currentUser.roles?.includes('gerencia'));
      const isAgileOnlyQuery = Boolean(
        String(filters.solo_planificables) === '1' ||
        filters.solo_planificables === true ||
        ['epica', 'tarea', 'subtarea'].includes(filters.nivel_jerarquia)
      );

      if (isSysadmin || isGerencia) {
        if (filters.equipo_sistemas === 'hardware' || filters.equipo_sistemas === 'software') {
          if (isAgileOnlyQuery) {
            items = items.filter((s) => (s.equipo_sistemas || 'software') === filters.equipo_sistemas);
          } else {
            items = items.filter(
              (s) =>
                (s.equipo_sistemas || 'software') === filters.equipo_sistemas ||
                (s.equipo_sistemas === 'sin_clasificar' && s.nivel_jerarquia === 'solicitud')
            );
          }
        } else if (filters.equipo_sistemas === 'sin_clasificar') {
          items = items.filter((s) => s.equipo_sistemas === 'sin_clasificar');
        }
      } else if (currentUser.es_equipo_sistemas) {
        const userTeam = currentUser.equipo_sistemas || resolveUserTeam(currentUser.roles) || 'software';
        if (filters.solo_mi_equipo) {
          items = items.filter(
            (s) =>
              (s.equipo_sistemas || 'software') === userTeam ||
              (s.equipo_sistemas === 'sin_clasificar' && s.nivel_jerarquia === 'solicitud')
          );
        } else {
          items = items.filter(
            (s) =>
              (s.equipo_sistemas || 'software') === userTeam ||
              (s.equipo_sistemas === 'sin_clasificar' && s.nivel_jerarquia === 'solicitud') ||
              s.solicitante_id === currentUser.id ||
              s.creado_por_id === currentUser.id
          );
          if (filters.equipo_sistemas === 'hardware' || filters.equipo_sistemas === 'software') {
            if (isAgileOnlyQuery || filters.equipo_sistemas !== userTeam) {
              items = items.filter((s) => (s.equipo_sistemas || 'software') === filters.equipo_sistemas);
            }
          } else if (filters.equipo_sistemas === 'sin_clasificar') {
            items = items.filter((s) => s.equipo_sistemas === 'sin_clasificar');
          }
        }
      } else {
        const subIds = currentUser.es_lider ? await this.getSubordinateIdsForLeader(currentUser.id) : [];
        items = items.filter((s) => {
          if (s.solicitante_id === currentUser.id || s.creado_por_id === currentUser.id) return true;
          if (subIds.includes(s.solicitante_id)) return true;
          if (currentUser.es_lider && currentUser.area_id && s.area_id === currentUser.area_id) return true;
          if (this.solicitud_seguidores.some((seg) => seg.solicitud_id === s.id && seg.usuario_id === currentUser.id)) return true;
          if (this.solicitud_autorizadores.some((sa) => sa.solicitud_id === s.id && sa.usuario_id === currentUser.id)) return true;
          return false;
        });
      }
    } else if (filters.equipo_sistemas === 'hardware' || filters.equipo_sistemas === 'software') {
      items = items.filter((s) => (s.equipo_sistemas || 'software') === filters.equipo_sistemas);
    }

    if (filters.vista === 'mias' && currentUser) {
      items = items.filter((s) => s.solicitante_id === currentUser.id || s.asignado_a_id === currentUser.id);
    } else if (filters.vista === 'equipo' && currentUser) {
      const subIds = await this.getSubordinateIdsForLeader(currentUser.id);
      items = items.filter((s) => subIds.includes(s.solicitante_id) || (currentUser.area_id && s.area_id === currentUser.area_id));
    } else if (filters.vista === 'backlog') {
      items = items.filter((s) => !s.sprint_id);
    } else if (filters.vista === 'aprobaciones' && currentUser) {
      items = items.filter((s) => s.estado_aprobacion === 'pendiente');
    }

    if (filters.q) {
      const q = String(filters.q).toLowerCase();
      items = items.filter((s) =>
        s.codigo.toLowerCase().includes(q) ||
        s.titulo.toLowerCase().includes(q) ||
        s.descripcion.toLowerCase().includes(q)
      );
    }
    if (filters.nivel_jerarquia) items = items.filter((s) => s.nivel_jerarquia === filters.nivel_jerarquia);
    if (filters.niveles) {
      const allowedNiveles = String(filters.niveles).split(',').map((v) => v.trim()).filter(Boolean);
      if (allowedNiveles.length > 0) {
        items = items.filter((s) => allowedNiveles.includes(s.nivel_jerarquia));
      }
    }
    if (String(filters.solo_planificables) === '1' || filters.solo_planificables === true) {
      items = items.filter((s) => s.nivel_jerarquia === 'epica' || s.nivel_jerarquia === 'tarea');
    }
    if (filters.estado_id) items = items.filter((s) => s.estado_id === Number(filters.estado_id));
    if (filters.tipo_solicitud_id) items = items.filter((s) => s.tipo_solicitud_id === Number(filters.tipo_solicitud_id));
    if (filters.area_id) items = items.filter((s) => s.area_id === Number(filters.area_id));
    if (filters.asignado_a_id === 'none' || filters.asignado_a_id === 'unassigned') {
      items = items.filter((s) => !s.asignado_a_id);
    } else if (filters.asignado_a_id) {
      items = items.filter((s) => s.asignado_a_id === Number(filters.asignado_a_id));
    }
    if (filters.sprint_id === 'none' || filters.sprint_id === 'sin_sprint') items = items.filter((s) => !s.sprint_id);
    else if (filters.sprint_id) items = items.filter((s) => s.sprint_id === Number(filters.sprint_id));
    if (filters.epica_id) items = items.filter((s) => s.epica_id === Number(filters.epica_id));
    if (filters.objetivo_id) {
      const objId = Number(filters.objetivo_id);
      const linked = new Set(this.objetivo_solicitudes.filter((o) => o.objetivo_id === objId).map((o) => o.solicitud_id));
      items = items.filter((s) => s.objetivo_id === objId || linked.has(s.id));
    }
    if (filters.prioridad_usuario) items = items.filter((s) => s.prioridad_usuario === filters.prioridad_usuario);
    if (filters.prioridad_sistemas) items = items.filter((s) => s.prioridad_sistemas === filters.prioridad_sistemas);
    if (filters.estado_aprobacion) items = items.filter((s) => s.estado_aprobacion === filters.estado_aprobacion);
    if (filters.categoria) {
      const tipoIds = new Set(this.tipos_solicitud.filter((t) => t.categoria === filters.categoria).map((t) => t.id));
      items = items.filter((s) => tipoIds.has(s.tipo_solicitud_id));
    }
    if (filters.desde) {
      const startStr = `${filters.desde} 00:00:00`;
      items = items.filter((s) => String(s.creado_en || '').slice(0, 19).replace('T', ' ') >= startStr);
    }
    if (filters.hasta) {
      const endStr = `${filters.hasta} 23:59:59`;
      items = items.filter((s) => String(s.creado_en || '').slice(0, 19).replace('T', ' ') <= endStr);
    }

    if (filters.ordenar_por === 'backlog') {
      items.sort((a, b) => (a.orden_backlog || 0) - (b.orden_backlog || 0) || b.id - a.id);
    } else {
      items.sort((a, b) => {
        const cmpDate = String(b.creado_en || '').localeCompare(String(a.creado_en || ''));
        return cmpDate !== 0 ? cmpDate : b.id - a.id;
      });
    }

    const includeNovs = filters.incluir_novedades !== '0' && filters.incluir_novedades !== false;
    if (!includeNovs) {
      return items.map((s) => this._hydrateSolicitud(s));
    }

    const canSeeInternal = Boolean(currentUser?.es_equipo_sistemas);
    const subIdsSet = currentUser && !canSeeInternal && !currentUser.es_gerencia && !currentUser.es_sysadmin && currentUser.es_lider
      ? new Set(this.usuario_notificadores.filter((un) => un.notificado_usuario_id === currentUser.id).map((un) => un.usuario_id))
      : new Set();
    const canUserViewSol = (target) => {
      if (!target || !currentUser) return Boolean(target);
      if (canSeeInternal || currentUser.es_gerencia || currentUser.es_sysadmin) return true;
      if (target.solicitante_id === currentUser.id || target.creado_por_id === currentUser.id) return true;
      if (currentUser.es_lider && currentUser.area_id && target.area_id === currentUser.area_id) return true;
      if (subIdsSet.has(target.solicitante_id)) return true;
      if (this.solicitud_seguidores.some((seg) => seg.solicitud_id === target.id && seg.usuario_id === currentUser.id)) return true;
      return false;
    };

    return items.map((s) => {
      const hydrated = this._hydrateSolicitud(s);
      const visibleNovs = this.novedades
        .filter((n) => n.solicitud_id === s.id && (canSeeInternal || n.visibilidad === 'publica'))
        .sort((a, b) => {
          const cmpDate = String(a.creado_en || '').localeCompare(String(b.creado_en || ''));
          return cmpDate !== 0 ? cmpDate : a.id - b.id;
        });

      const ultimasNovedades = visibleNovs.slice(-2).map((n) => {
        const autor = this.usuarios.find((u) => u.id === n.autor_id);
        return {
          ...clone(n),
          autor_nombre: autor?.nombre || 'Sistema',
          autor_email: autor?.email || null,
          adjuntos: this.adjuntos
            .filter((a) => a.novedad_id === n.id)
            .map((a) => ({ ...clone(a), contenido_blob: undefined }))
        };
      });

      const relaciones = this.solicitud_relaciones
        .filter((r) => r.solicitud_origen_id === s.id)
        .map((r) => {
          const dest = this.solicitudes.find((item) => item.id === r.solicitud_destino_id);
          const destEstado = dest ? this.workflow_estados.find((e) => e.id === dest.estado_id) : null;
          return {
            ...clone(r),
            destino_codigo: dest?.codigo || null,
            destino_titulo: dest?.titulo || null,
            destino_estado_nombre: destEstado?.nombre || null,
            destino_estado_color: destEstado?.color_hex || '#64748b',
            puede_ver_destino: canUserViewSol(dest)
          };
        });

      return {
        ...hydrated,
        relaciones,
        cantidad_novedades: visibleNovs.length,
        ultimas_novedades: ultimasNovedades
      };
    });
  }

  async createSolicitud(data, currentUser) {
    const nivel = data.nivel_jerarquia || 'solicitud';
    let resolvedEpicaId = data.epica_id || null;

    if (nivel === 'subtarea') {
      if (!data.padre_id) {
        const err = new Error('Para crear una subtarea debés asociarla a una tarea existente.');
        err.statusCode = 400;
        throw err;
      }
      const padre = await this.getSolicitudById(data.padre_id, currentUser);
      if (!padre) {
        const err = new Error('La tarea padre seleccionada no existe.');
        err.statusCode = 404;
        throw err;
      }
      if (padre.nivel_jerarquia !== 'tarea') {
        const err = new Error('Una subtarea solo puede asociarse a una solicitud de nivel Tarea.');
        err.statusCode = 400;
        throw err;
      }
      if (padre.estado_es_final) {
        const err = new Error('No se puede crear una subtarea bajo una tarea que ya está cerrada.');
        err.statusCode = 400;
        throw err;
      }
      if (!resolvedEpicaId && padre.epica_id) {
        resolvedEpicaId = padre.epica_id;
      }
    }

    const tipo = data.tipo_solicitud_id
      ? this.tipos_solicitud.find((t) => t.id === Number(data.tipo_solicitud_id))
      : this.tipos_solicitud.find((t) => t.activo !== false && !['EPICA', 'TAREA', 'SUBTAREA'].includes(t.codigo));
    if (!tipo) {
      const err = new Error('Tipo de solicitud inválido.');
      err.statusCode = 400;
      throw err;
    }

    const prefijoObj = await this.getConfigValue('general.auto_asignar_codigo_prefijo');
    const prefijo = prefijoObj?.valor || 'DY';
    const nextId = ++this.seq.solicitudes;
    const codigo = `${prefijo}-${String(nextId).padStart(4, '0')}`;

    let areaId = data.area_id ?? currentUser.area_id ?? null;
    if (!data.area_id && data.area_nombre && String(data.area_nombre).trim()) {
      const cleanName = String(data.area_nombre).trim();
      const existingArea = this.areas.find((a) => a.nombre.trim().toLowerCase() === cleanName.toLowerCase());
      if (existingArea) {
        areaId = existingArea.id;
      } else {
        const baseCode = cleanName
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-zA-Z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .toUpperCase()
          .slice(0, 28) || 'AREA';
        let finalCode = baseCode;
        let suffix = 1;
        while (this.areas.some((a) => a.codigo === finalCode)) {
          suffix += 1;
          finalCode = `${baseCode.slice(0, 24)}_${suffix}`;
        }
        const createdArea = await this.createArea({ codigo: finalCode, nombre: cleanName }, currentUser.email);
        areaId = createdArea.id;
      }
    }
    const baseRole = currentUser.rol_base || resolveBaseRole(currentUser.roles);
    let evalAprob = { requiere_aprobacion: false, aprobadores_ids: [] };
    if (baseRole === 'solicitante') {
      const ruleEval = await this.evaluateApprovalRequirement({
        usuarioId: currentUser.id,
        areaId,
        tipoSolicitudId: tipo.id
      });
      // Opción A: toda solicitud creada por un rol 'solicitante' (incluso nuevo sin área/responsable)
      // requiere aprobación antes de pasar a Nueva para Sistemas.
      evalAprob = {
        requiere_aprobacion: true,
        aprobadores_ids: ruleEval.aprobadores_ids || []
      };
    }

    const equipoSistemas = inferEquipoSistemas(tipo, data, currentUser);

    const estadosWf = this.workflow_estados
      .filter((e) => e.workflow_id === tipo.workflow_id)
      .sort((a, b) => a.orden - b.orden);
    const estadoInicial = evalAprob.requiere_aprobacion
      ? (estadosWf.find((e) => e.codigo === 'PEND_APROBACION') || estadosWf[0])
      : (estadosWf.find((e) => e.es_inicial) || estadosWf[0]);

    const slaConfig = await this.getConfigValue('sla.horas_por_prioridad');
    const prioSistemas = currentUser.es_equipo_sistemas ? (data.prioridad_sistemas || data.prioridad_usuario) : null;
    const slaHours = prioSistemas && slaConfig?.[prioSistemas]
      ? Number(slaConfig[prioSistemas])
      : Number(tipo.sla_horas_objetivo || 24);

    const cat = this.categorias_solicitud.find((c) => c.grupo === tipo.categoria);
    const tNow = nowIso();

    const nueva = {
      id: nextId,
      codigo,
      equipo_sistemas: equipoSistemas,
      modalidad: data.modalidad || null,
      nivel_jerarquia: nivel,
      padre_id: data.padre_id || null,
      epica_id: resolvedEpicaId,
      tipo_solicitud_id: tipo.id,
      categoria_id: data.categoria_id || cat?.id || null,
      area_id: areaId,
      solicitante_id: currentUser.id,
      asignado_a_id: data.asignado_a_id || null,
      creado_por_id: currentUser.id,
      sprint_id: data.sprint_id || null,
      objetivo_id: data.objetivo_id || null,
      workflow_id: tipo.workflow_id,
      estado_id: estadoInicial.id,
      orden_kanban: 0,
      orden_backlog: 0,
      titulo: data.titulo,
      descripcion: sanitizeRichHtml(data.descripcion),
      datos_dinamicos_json: data.datos_dinamicos_json || {},
      prioridad_usuario: data.prioridad_usuario || 'media',
      prioridad_sistemas: prioSistemas,
      justificacion_prioridad: currentUser.es_equipo_sistemas ? (data.justificacion_prioridad || null) : null,
      requiere_aprobacion: evalAprob.requiere_aprobacion,
      estado_aprobacion: evalAprob.requiere_aprobacion ? 'pendiente' : 'no_requerida',
      aprobado_por_id: null,
      fecha_aprobacion: null,
      comentario_aprobacion: null,
      fecha_necesidad: data.fecha_necesidad || null,
      fecha_limite_sla: addHoursIso(slaHours),
      estimacion_horas: data.estimacion_horas ?? null,
      horas_registradas: 0,
      solucion_propuesta: data.solucion_propuesta || null,
      resumen_estado: null,
      clonada_desde_id: data.clonada_desde_id || null,
      creado_en: tNow,
      actualizado_en: tNow,
      cerrado_en: null
    };

    this.solicitudes.push(nueva);
    if (nueva.objetivo_id) {
      this.objetivo_solicitudes.push({ objetivo_id: nueva.objetivo_id, solicitud_id: nueva.id });
    }

    const notificadores = await this.getNotificadoresForUser(currentUser.id);
    const segIds = new Set([...(data.seguidores_ids || []), ...evalAprob.aprobadores_ids, ...notificadores.map((n) => n.notificado_usuario_id)]);
    for (const uid of segIds) {
      const motivo = evalAprob.aprobadores_ids.includes(uid) ? 'aprobador' : 'notificador_automatico';
      this.solicitud_seguidores.push({ solicitud_id: nueva.id, usuario_id: uid, motivo, creado_en: tNow });
    }

    this._audit('solicitudes', nueva.id, 'INSERT', currentUser.email, null, nueva);

    return {
      solicitud: this._hydrateSolicitud(nueva),
      notificadores
    };
  }

  async findSolicitudByCodigo(codigo) {
    const clean = String(codigo || '').trim().toUpperCase();
    if (!clean) return null;
    const s = this.solicitudes.find((item) => String(item.codigo || '').toUpperCase() === clean);
    return s ? this._hydrateSolicitud(s) : null;
  }

  async getSolicitudById(id, currentUser = null) {
    const s = this.solicitudes.find((item) => item.id === Number(id));
    if (!s) return null;

    if (currentUser) {
      const isSysadmin = Boolean(currentUser.es_sysadmin || currentUser.roles?.includes('sysadmin'));
      const isGerencia = Boolean(currentUser.es_gerencia || currentUser.roles?.includes('gerencia'));
      if (!isSysadmin && !isGerencia) {
        if (currentUser.es_equipo_sistemas) {
          const userTeam = currentUser.equipo_sistemas || resolveUserTeam(currentUser.roles) || 'software';
          const isFollower = this.solicitud_seguidores.some((seg) => seg.solicitud_id === s.id && seg.usuario_id === currentUser.id);
          const allowed =
            (s.equipo_sistemas || 'software') === userTeam ||
            s.equipo_sistemas === 'sin_clasificar' ||
            s.solicitante_id === currentUser.id ||
            s.creado_por_id === currentUser.id ||
            isFollower;
          if (!allowed) {
            const err = new Error('No tenés permisos para visualizar esta solicitud.');
            err.statusCode = 403;
            throw err;
          }
        } else {
          const subIds = currentUser.es_lider ? await this.getSubordinateIdsForLeader(currentUser.id) : [];
          const isFollower = this.solicitud_seguidores.some((seg) => seg.solicitud_id === s.id && seg.usuario_id === currentUser.id);
          const allowed =
            s.solicitante_id === currentUser.id ||
            s.creado_por_id === currentUser.id ||
            subIds.includes(s.solicitante_id) ||
            (currentUser.es_lider && currentUser.area_id && s.area_id === currentUser.area_id) ||
            isFollower;
          if (!allowed) {
            const err = new Error('No tenés permisos para visualizar esta solicitud.');
            err.statusCode = 403;
            throw err;
          }
        }
      }
    }

    const hydrated = this._hydrateSolicitud(s);
    const subtareas = this.solicitudes
      .filter((item) => item.padre_id === s.id || (s.nivel_jerarquia === 'epica' && item.epica_id === s.id))
      .map((item) => this._hydrateSolicitud(item));

    const canSeeAllDest = !currentUser || currentUser.es_equipo_sistemas || currentUser.es_gerencia || currentUser.es_sysadmin;
    const subIdsForRel = !canSeeAllDest && currentUser?.es_lider
      ? new Set(this.usuario_notificadores.filter((un) => un.notificado_usuario_id === currentUser.id).map((un) => un.usuario_id))
      : new Set();

    const relaciones = this.solicitud_relaciones
      .filter((r) => r.solicitud_origen_id === s.id)
      .map((r) => {
        const dest = this.solicitudes.find((item) => item.id === r.solicitud_destino_id);
        const destEstado = dest ? this.workflow_estados.find((e) => e.id === dest.estado_id) : null;
        const puedeVer = Boolean(
          dest && (
            canSeeAllDest ||
            dest.solicitante_id === currentUser.id ||
            dest.creado_por_id === currentUser.id ||
            (currentUser.es_lider && currentUser.area_id && dest.area_id === currentUser.area_id) ||
            subIdsForRel.has(dest.solicitante_id) ||
            this.solicitud_seguidores.some((seg) => seg.solicitud_id === dest.id && seg.usuario_id === currentUser.id)
          )
        );
        return {
          ...clone(r),
          destino_codigo: dest?.codigo || null,
          destino_titulo: dest?.titulo || null,
          destino_estado_nombre: destEstado?.nombre || null,
          destino_estado_color: destEstado?.color_hex || '#64748b',
          puede_ver_destino: puedeVer
        };
      });

    let novedades = this.novedades
      .filter((n) => n.solicitud_id === s.id)
      .map((n) => {
        const autor = this.usuarios.find((u) => u.id === n.autor_id);
        return {
          ...clone(n),
          autor_nombre: autor?.nombre || 'Sistema',
          autor_email: autor?.email || null,
          adjuntos: this.adjuntos.filter((a) => a.novedad_id === n.id).map((a) => ({ ...clone(a), contenido_blob: undefined }))
        };
      });

    if (currentUser && !currentUser.es_equipo_sistemas) {
      novedades = novedades.filter((n) => n.visibilidad === 'publica');
    }
    novedades.sort((a, b) => new Date(a.creado_en) - new Date(b.creado_en) || a.id - b.id);

    const adjuntos = this.adjuntos
      .filter((a) => a.solicitud_id === s.id)
      .map((a) => {
        const subidor = this.usuarios.find((u) => u.id === a.subido_por_id);
        return { ...clone(a), contenido_blob: undefined, subido_por_nombre: subidor?.nombre || null };
      });

    const seguidores = this.solicitud_seguidores
      .filter((seg) => seg.solicitud_id === s.id)
      .map((seg) => {
        const u = this.usuarios.find((item) => item.id === seg.usuario_id);
        return { ...clone(seg), nombre: u?.nombre || null, email: u?.email || null };
      });

    const transiciones_permitidas = isWorkflowEnforced() && s.nivel_jerarquia !== 'subtarea'
      ? this.workflow_estados.filter((e) =>
          this.workflow_transiciones.some(
            (t) => t.workflow_id === s.workflow_id && t.estado_origen_id === s.estado_id && t.estado_destino_id === e.id
          )
        )
      : this.workflow_estados.filter((e) => e.workflow_id === s.workflow_id && e.id !== s.estado_id);

    const autorizadores = this.solicitud_autorizadores
      .filter((sa) => sa.solicitud_id === s.id)
      .map((sa) => {
        const u = this.usuarios.find((item) => item.id === sa.usuario_id);
        return {
          ...clone(sa),
          nombre: u?.nombre || null,
          email: u?.email || null,
          es_externo: Boolean(u?.es_externo)
        };
      });

    const checklist = this.solicitud_checklist
      .filter((c) => c.solicitud_id === s.id)
      .sort((a, b) => (a.orden || 0) - (b.orden || 0) || a.id - b.id)
      .map((c) => ({ ...clone(c), completado: Boolean(c.completado) }));

    return {
      ...hydrated,
      subtareas,
      checklist,
      relaciones,
      novedades,
      adjuntos,
      seguidores,
      autorizadores,
      transiciones_permitidas
    };
  }

  async updateSolicitud(id, patch, currentUser) {
    const s = this.solicitudes.find((item) => item.id === Number(id));
    if (!s) return null;
    const before = clone(s);

    if (patch.estado_id !== undefined && Number(patch.estado_id) !== s.estado_id) {
      const shouldEnforce = isWorkflowEnforced() && s.nivel_jerarquia !== 'subtarea' && !currentUser.roles.includes('sysadmin');
      if (shouldEnforce) {
        const valid = this.workflow_transiciones.some(
          (t) => t.workflow_id === s.workflow_id && t.estado_origen_id === s.estado_id && t.estado_destino_id === Number(patch.estado_id)
        );
        if (!valid) {
          const err = new Error('Transición de estado no permitida por el workflow configurado.');
          err.statusCode = 400;
          throw err;
        }
      }
      const nextEstado = this.workflow_estados.find((e) => e.id === Number(patch.estado_id));
      if (!nextEstado) {
        const err = new Error('Estado destino inválido.');
        err.statusCode = 400;
        throw err;
      }
      s.estado_id = nextEstado.id;
      if (nextEstado.es_final) s.cerrado_en = nowIso();
      else s.cerrado_en = null;

      await this.addNovedad(s.id, {
        tipo_novedad: 'cambio_estado',
        visibilidad: 'publica',
        contenido: `Estado actualizado de "${before.estado_id}" a "${nextEstado.nombre}".`,
        horas_hombre: 0
      }, currentUser);
    }

    const editableFields = [
      'titulo', 'descripcion', 'modalidad', 'nivel_jerarquia', 'tipo_solicitud_id', 'categoria_id', 'area_id',
      'padre_id', 'epica_id', 'sprint_id', 'objetivo_id', 'asignado_a_id',
      'prioridad_usuario', 'fecha_necesidad', 'estimacion_horas',
      'solucion_propuesta', 'resumen_estado', 'datos_dinamicos_json', 'orden_kanban', 'orden_backlog'
    ];
    for (const key of editableFields) {
      if (patch[key] !== undefined) {
        s[key] = key === 'descripcion' ? sanitizeRichHtml(patch[key]) : patch[key];
      }
    }

    if (patch.prioridad_sistemas !== undefined || patch.justificacion_prioridad !== undefined) {
      if (!currentUser.es_equipo_sistemas) {
        const err = new Error('Solo el equipo operativo puede definir la prioridad de gestión.');
        err.statusCode = 403;
        throw err;
      }
      if (patch.prioridad_sistemas !== undefined) s.prioridad_sistemas = patch.prioridad_sistemas;
      if (patch.justificacion_prioridad !== undefined) s.justificacion_prioridad = patch.justificacion_prioridad;
    }

    if (patch.equipo_sistemas !== undefined && patch.equipo_sistemas !== s.equipo_sistemas) {
      if (!currentUser.es_equipo_sistemas) {
        const err = new Error('Solo el equipo de Sistemas puede derivar solicitudes a otro equipo.');
        err.statusCode = 403;
        throw err;
      }
      const prevTeam = s.equipo_sistemas;
      const nextTeam = patch.equipo_sistemas;
      s.equipo_sistemas = nextTeam;
      s.sprint_id = null;
      if (s.asignado_a_id && (nextTeam === 'software' || nextTeam === 'hardware')) {
        const assignee = this.usuarios.find((u) => u.id === Number(s.asignado_a_id));
        if (!assignee || resolveUserTeam(assignee.roles) !== nextTeam) {
          s.asignado_a_id = null;
        }
      }
      if (s.datos_dinamicos_json && typeof s.datos_dinamicos_json === 'object' && Object.prototype.hasOwnProperty.call(s.datos_dinamicos_json, 'equipo_destino')) {
        s.datos_dinamicos_json = {
          ...s.datos_dinamicos_json,
          equipo_destino: TEAMS_META[nextTeam]?.label || nextTeam
        };
      }
      await this.addNovedad(s.id, {
        tipo_novedad: 'sistema',
        visibilidad: 'publica',
        contenido: prevTeam === 'sin_clasificar'
          ? `Solicitud clasificada para el equipo **${TEAMS_META[nextTeam]?.label || nextTeam}**.`
          : `Solicitud derivada al equipo **${TEAMS_META[nextTeam]?.label || nextTeam}**.`,
        horas_hombre: 0
      }, currentUser);
    }

    if (patch.objetivo_id) {
      const exists = this.objetivo_solicitudes.some((o) => o.objetivo_id === Number(patch.objetivo_id) && o.solicitud_id === s.id);
      if (!exists) {
        this.objetivo_solicitudes.push({ objetivo_id: Number(patch.objetivo_id), solicitud_id: s.id });
      }
    }

    s.actualizado_en = nowIso();
    this._audit('solicitudes', s.id, 'UPDATE', currentUser.email, before, s);

    if (s.nivel_jerarquia === 'tarea') {
      if (s.epica_id) await this._checkAutoCloseEpic(s.epica_id, currentUser);
      if (before.epica_id && before.epica_id !== s.epica_id) {
        await this._checkAutoCloseEpic(before.epica_id, currentUser);
      }
    }

    return this._hydrateSolicitud(s);
  }

  async _checkAutoCloseEpic(epicaId, currentUser) {
    if (!epicaId) return;
    const epica = this.solicitudes.find((x) => x.id === Number(epicaId) && x.nivel_jerarquia === 'epica');
    if (!epica) return;
    const tareas = this.solicitudes.filter((t) => t.nivel_jerarquia === 'tarea' && t.epica_id === epica.id);
    if (tareas.length === 0) return;
    const allClosed = tareas.every((t) => {
      const est = this.workflow_estados.find((e) => e.id === t.estado_id);
      return Boolean(est?.es_final);
    });
    const epicaEst = this.workflow_estados.find((e) => e.id === epica.estado_id);
    if (allClosed && !epicaEst?.es_final) {
      const resolvedEst = this.workflow_estados.find((e) => e.workflow_id === epica.workflow_id && e.codigo === 'RESUELTA');
      if (resolvedEst) {
        const beforeEp = clone(epica);
        epica.estado_id = resolvedEst.id;
        epica.cerrado_en = nowIso();
        epica.actualizado_en = nowIso();
        this._audit('solicitudes', epica.id, 'UPDATE', currentUser?.email || 'sistema', beforeEp, epica);
        this.novedades.push({
          id: ++this.seq.novedades,
          solicitud_id: epica.id,
          tipo_novedad: 'sistema',
          visibilidad: 'publica',
          autor_id: currentUser?.id || epica.creado_por_id,
          contenido: 'Épica cerrada automáticamente al completarse todas sus tareas asociadas.',
          horas_hombre: 0,
          url_referencia: null,
          notificar_email: false,
          email_enviado_en: null,
          teams_enviado_en: null,
          creado_en: nowIso()
        });
      }
    }
  }

  async approveSolicitud(id, approved, comentario, currentUser) {
    const s = this.solicitudes.find((item) => item.id === Number(id));
    if (!s) return null;

    const assignedAut = this.solicitud_autorizadores.find((sa) => sa.solicitud_id === s.id && sa.usuario_id === currentUser.id);
    const canApprove =
      currentUser.roles.includes('sysadmin') ||
      currentUser.es_gerencia ||
      currentUser.roles.includes('gerencia') ||
      currentUser.es_equipo_sistemas ||
      currentUser.es_lider ||
      Boolean(assignedAut);
    if (!canApprove) {
      const err = new Error('Solo Responsables, Autorizadores designados, Gerencia o equipos de Sistemas pueden aprobar o rechazar solicitudes.');
      err.statusCode = 403;
      throw err;
    }

    if (assignedAut) {
      const res = await this.respondAutorizadorDecision({
        solicitudId: s.id,
        usuarioId: currentUser.id,
        approved,
        comentario,
        actorUser: currentUser
      });
      return res?.solicitud || this._hydrateSolicitud(s);
    }

    if (!currentUser.es_equipo_sistemas && (s.estado_aprobacion === 'aprobada' || s.estado_aprobacion === 'rechazada')) {
      const estadoLabel = s.estado_aprobacion === 'aprobada' ? 'Aprobada' : 'Rechazada';
      const err = new Error(
        `Ya determinaste un estado (${estadoLabel}) para esta solicitud. Si necesitás cambiarlo, comunicate con el equipo de Sistemas para reabrir el caso.`
      );
      err.statusCode = 409;
      throw err;
    }

    const before = clone(s);
    s.estado_aprobacion = approved ? 'aprobada' : 'rechazada';
    s.aprobado_por_id = currentUser.id;
    s.fecha_aprobacion = nowIso();
    s.comentario_aprobacion = comentario || null;

    const targetCode = approved
      ? (s.nivel_jerarquia === 'solicitud' ? 'NUEVA' : 'ANALISIS')
      : 'RECHAZADA';
    const nextEstado = this.workflow_estados.find((e) => e.workflow_id === s.workflow_id && e.codigo === targetCode);
    if (nextEstado) {
      s.estado_id = nextEstado.id;
      if (nextEstado.es_final) s.cerrado_en = nowIso();
    }
    s.actualizado_en = nowIso();

    this._audit('solicitudes', s.id, 'UPDATE', currentUser.email, before, s);

    await this.addNovedad(s.id, {
      tipo_novedad: 'aprobacion',
      visibilidad: 'publica',
      contenido: approved
        ? (s.nivel_jerarquia === 'solicitud'
            ? `Solicitud aprobada por ${currentUser.nombre}. Queda en estado **Nueva**, pendiente de aprobación e incorporación por Sistemas.${comentario ? ` Comentario: ${comentario}` : ''}`
            : `Solicitud aprobada por ${currentUser.nombre}.${comentario ? ` Comentario: ${comentario}` : ''}`)
        : `Solicitud rechazada por ${currentUser.nombre}.${comentario ? ` Motivo: ${comentario}` : ''}`,
      horas_hombre: 0
    }, currentUser);

    return this._hydrateSolicitud(s);
  }

  async reabrirSolicitud(id, { comentario = '', solicitar_nueva_aprobacion = false } = {}, currentUser) {
    if (!currentUser?.es_equipo_sistemas) {
      const err = new Error('Solo integrantes del equipo de Sistemas pueden reabrir solicitudes rechazadas.');
      err.statusCode = 403;
      throw err;
    }
    const s = this.solicitudes.find((item) => item.id === Number(id));
    if (!s) return null;

    const currEst = this.workflow_estados.find((e) => e.id === s.estado_id);
    if (s.estado_aprobacion !== 'rechazada' && currEst?.codigo !== 'RECHAZADA') {
      const err = new Error('Solo se pueden reabrir solicitudes que se encuentren rechazadas.');
      err.statusCode = 400;
      throw err;
    }

    const before = clone(s);
    const autRows = this.solicitud_autorizadores.filter((sa) => sa.solicitud_id === s.id);
    const shouldReRequest = Boolean(solicitar_nueva_aprobacion && autRows.length > 0);
    const autorizadoresConToken = [];

    s.cerrado_en = null;
    s.aprobado_por_id = null;
    s.fecha_aprobacion = null;
    s.comentario_aprobacion = null;

    if (shouldReRequest) {
      const ttlDays = Math.max(1, Number(process.env.APPROVAL_TOKEN_TTL_DAYS || 7));
      const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000).toISOString();
      for (const row of autRows) {
        const u = this.usuarios.find((item) => item.id === row.usuario_id && item.activo);
        const rawToken = crypto.randomBytes(32).toString('hex');
        row.estado = 'pendiente';
        row.comentario = null;
        row.token_hash = crypto.createHash('sha256').update(rawToken).digest('hex');
        row.token_expira_en = expiresAt;
        row.token_usado_en = null;
        row.respondido_en = null;
        if (u) {
          autorizadoresConToken.push({
            usuario_id: u.id,
            nombre: u.nombre,
            email: u.email,
            es_externo: Boolean(u.es_externo),
            rawToken
          });
        }
      }
      s.requiere_aprobacion = true;
      s.estado_aprobacion = 'pendiente';
      const pendEst = this.workflow_estados.find((e) => e.workflow_id === s.workflow_id && e.codigo === 'PEND_APROBACION')
        || this.workflow_estados.find((e) => e.workflow_id === s.workflow_id && e.codigo === 'NUEVA');
      if (pendEst) s.estado_id = pendEst.id;
    } else {
      s.requiere_aprobacion = false;
      s.estado_aprobacion = 'no_requerida';
      const targetCode = s.nivel_jerarquia === 'solicitud' ? 'NUEVA' : 'ANALISIS';
      const openEst = this.workflow_estados.find((e) => e.workflow_id === s.workflow_id && e.codigo === targetCode)
        || this.workflow_estados.find((e) => e.workflow_id === s.workflow_id && !e.es_final);
      if (openEst) s.estado_id = openEst.id;
    }
    s.actualizado_en = nowIso();

    this._audit('solicitudes', s.id, 'UPDATE', currentUser.email, before, s);

    await this.addNovedad(s.id, {
      tipo_novedad: 'sistema',
      visibilidad: 'publica',
      contenido: `Solicitud **reabierta** por ${currentUser.nombre}${shouldReRequest ? ' (se volvió a solicitar aprobación a los autorizadores).' : ' (habilitada directamente para gestión de Sistemas).'}${comentario ? ` Motivo: ${comentario}` : ''}`,
      horas_hombre: 0
    }, currentUser);

    return {
      solicitud: await this.getSolicitudById(s.id, currentUser),
      autorizadoresConToken
    };
  }

  async setSolicitudAutorizadores(solicitudId, { autorizadores_ids = [], modo_aprobacion = 'cualquiera' }, currentUser) {
    if (!currentUser?.es_equipo_sistemas) {
      const err = new Error('Solo el equipo de Sistemas puede asignar autorizadores.');
      err.statusCode = 403;
      throw err;
    }
    const s = this.solicitudes.find((item) => item.id === Number(solicitudId));
    if (!s) {
      const err = new Error('Solicitud no encontrada.');
      err.statusCode = 404;
      throw err;
    }

    const uniqueIds = Array.from(new Set(autorizadores_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0)));
    const ttlDays = Math.max(1, Number(process.env.APPROVAL_TOKEN_TTL_DAYS || 7));
    const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000).toISOString();
    this.solicitud_autorizadores = this.solicitud_autorizadores.filter((sa) => sa.solicitud_id !== s.id);
    const autorizadoresConToken = [];

    if (uniqueIds.length === 0) {
      const currEst = this.workflow_estados.find((e) => e.id === s.estado_id);
      if (currEst?.codigo === 'PEND_APROBACION') {
        const nuevaEst = this.workflow_estados.find((e) => e.workflow_id === s.workflow_id && e.codigo === 'NUEVA');
        if (nuevaEst) s.estado_id = nuevaEst.id;
      }
      s.requiere_aprobacion = false;
      s.estado_aprobacion = 'no_requerida';
      s.modo_aprobacion = modo_aprobacion;
      s.actualizado_en = nowIso();
      await this.addNovedad(s.id, {
        tipo_novedad: 'sistema',
        visibilidad: 'publica',
        contenido: 'Sistemas eliminó los autorizadores requeridos. La solicitud no requiere autorización externa.',
        horas_hombre: 0
      }, currentUser);
      const solicitud = await this.getSolicitudById(s.id, currentUser);
      return { solicitud, autorizadoresConToken };
    }

    for (const uid of uniqueIds) {
      const u = this.usuarios.find((item) => item.id === uid && item.activo);
      if (!u) continue;
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      this.solicitud_autorizadores.push({
        id: ++this.seq.solicitud_autorizadores,
        solicitud_id: s.id,
        usuario_id: u.id,
        estado: 'pendiente',
        comentario: null,
        token_hash: tokenHash,
        token_expira_en: expiresAt,
        token_usado_en: null,
        respondido_en: null,
        asignado_por_id: currentUser.id,
        creado_en: nowIso()
      });
      if (!this.solicitud_seguidores.some((seg) => seg.solicitud_id === s.id && seg.usuario_id === u.id)) {
        this.solicitud_seguidores.push({ solicitud_id: s.id, usuario_id: u.id, motivo: 'aprobador', creado_en: nowIso() });
      }
      autorizadoresConToken.push({
        usuario_id: u.id,
        nombre: u.nombre,
        email: u.email,
        es_externo: Boolean(u.es_externo),
        rawToken
      });
    }

    const currEst = this.workflow_estados.find((e) => e.id === s.estado_id);
    if (currEst?.codigo === 'NUEVA') {
      const pendEst = this.workflow_estados.find((e) => e.workflow_id === s.workflow_id && e.codigo === 'PEND_APROBACION');
      if (pendEst) s.estado_id = pendEst.id;
    }
    s.requiere_aprobacion = true;
    s.estado_aprobacion = 'pendiente';
    s.modo_aprobacion = modo_aprobacion;
    s.actualizado_en = nowIso();

    const modoLabel = modo_aprobacion === 'todos' ? 'todos deben aprobar' : 'al menos uno debe aprobar';
    await this.addNovedad(s.id, {
      tipo_novedad: 'sistema',
      visibilidad: 'publica',
      contenido: `Sistemas asignó autorizadores (${modoLabel}): **${autorizadoresConToken.map((a) => a.nombre).join(', ')}**.`,
      horas_hombre: 0
    }, currentUser);

    const solicitud = await this.getSolicitudById(s.id, currentUser);
    return { solicitud, autorizadoresConToken };
  }

  async getAutorizadorByToken(rawToken) {
    const tokenHash = crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');
    const row = this.solicitud_autorizadores.find((sa) => sa.token_hash === tokenHash);
    if (!row) return null;
    const u = this.usuarios.find((item) => item.id === row.usuario_id);
    const s = this.solicitudes.find((item) => item.id === row.solicitud_id);
    if (!s) return null;
    return {
      autorizador: { ...clone(row), nombre: u?.nombre || null, email: u?.email || null, es_externo: Boolean(u?.es_externo) },
      solicitud: this._hydrateSolicitud(s),
      usado: Boolean(row.token_usado_en) || row.estado !== 'pendiente',
      expirado: Boolean(row.token_expira_en && new Date(row.token_expira_en).getTime() < Date.now())
    };
  }

  async respondAutorizadorDecision({ solicitudId = null, usuarioId = null, token = null, approved, comentario = '', actorUser = null }) {
    let autRow = null;
    if (token) {
      const tokenHash = crypto.createHash('sha256').update(String(token)).digest('hex');
      autRow = this.solicitud_autorizadores.find((sa) => sa.token_hash === tokenHash) || null;
    } else if (solicitudId && usuarioId) {
      autRow = this.solicitud_autorizadores.find(
        (sa) => sa.solicitud_id === Number(solicitudId) && sa.usuario_id === Number(usuarioId)
      ) || null;
    }
    if (!autRow) return null;

    if (autRow.token_usado_en || autRow.estado !== 'pendiente') {
      const estadoLabel = autRow.estado === 'aprobada' ? 'Aprobada' : 'Rechazada';
      const err = new Error(
        `Ya determinaste un estado (${estadoLabel}) para esta solicitud. Si necesitás cambiarlo, comunicate con el equipo de Sistemas para reabrir el caso.`
      );
      err.statusCode = 409;
      throw err;
    }
    if (token && autRow.token_expira_en && new Date(autRow.token_expira_en).getTime() < Date.now()) {
      const err = new Error('El enlace de autorización ha expirado.');
      err.statusCode = 410;
      throw err;
    }

    const u = this.usuarios.find((item) => item.id === autRow.usuario_id);
    const s = this.solicitudes.find((item) => item.id === autRow.solicitud_id);
    if (!s) return null;

    if (s.estado_aprobacion === 'aprobada' || s.estado_aprobacion === 'rechazada') {
      const estadoLabel = s.estado_aprobacion === 'aprobada' ? 'Aprobada' : 'Rechazada';
      const err = new Error(
        `Esta solicitud ya tiene un estado determinado (${estadoLabel}). Si necesitás modificarlo, comunicate con el equipo de Sistemas para reabrir el caso.`
      );
      err.statusCode = 409;
      throw err;
    }

    autRow.estado = approved ? 'aprobada' : 'rechazada';
    autRow.comentario = comentario || null;
    autRow.token_usado_en = nowIso();
    autRow.respondido_en = nowIso();

    const allAuts = this.solicitud_autorizadores.filter((sa) => sa.solicitud_id === s.id);
    const modo = s.modo_aprobacion || 'cualquiera';
    let nextSolAprob = 'pendiente';
    let targetEstadoCodigo = null;

    if (!approved) {
      nextSolAprob = 'rechazada';
      targetEstadoCodigo = 'RECHAZADA';
    } else if (modo === 'cualquiera') {
      nextSolAprob = 'aprobada';
      targetEstadoCodigo = s.nivel_jerarquia === 'solicitud' ? 'NUEVA' : 'ANALISIS';
    } else if (allAuts.length > 0 && allAuts.every((a) => a.estado === 'aprobada')) {
      nextSolAprob = 'aprobada';
      targetEstadoCodigo = s.nivel_jerarquia === 'solicitud' ? 'NUEVA' : 'ANALISIS';
    }

    if (nextSolAprob !== 'pendiente') {
      s.estado_aprobacion = nextSolAprob;
      s.aprobado_por_id = autRow.usuario_id;
      s.fecha_aprobacion = nowIso();
      s.comentario_aprobacion = comentario || null;
      const nextEst = this.workflow_estados.find((e) => e.workflow_id === s.workflow_id && e.codigo === targetEstadoCodigo);
      if (nextEst) {
        s.estado_id = nextEst.id;
        if (targetEstadoCodigo === 'RECHAZADA') s.cerrado_en = nowIso();
      }
    }
    s.actualizado_en = nowIso();

    const autName = u?.nombre || actorUser?.nombre || 'Autorizador';
    await this.addNovedad(s.id, {
      tipo_novedad: 'aprobacion',
      visibilidad: 'publica',
      contenido: approved
        ? `Autorizada por **${autName}**${nextSolAprob === 'aprobada' ? ' (solicitud aprobada)' : ' (pendiente de otros autorizadores)'}.${comentario ? ` Comentario: ${comentario}` : ''}`
        : `Rechazada por **${autName}**.${comentario ? ` Motivo: ${comentario}` : ''}`,
      horas_hombre: 0
    }, actorUser || u || { id: autRow.usuario_id, nombre: autName, email: u?.email });

    return {
      solicitud: this._hydrateSolicitud(s),
      autorizador: { ...clone(autRow), nombre: u?.nombre || null, email: u?.email || null }
    };
  }

  async approveSolicitudBySystems(id, payload, currentUser) {
    const s = this.solicitudes.find((item) => item.id === Number(id));
    if (!s) return null;

    if (!currentUser.es_equipo_sistemas) {
      const err = new Error('Solo el equipo de Sistemas puede aprobar e incorporar solicitudes al Backlog o Sprint.');
      err.statusCode = 403;
      throw err;
    }

    const isSysadmin = Boolean(currentUser.es_sysadmin || currentUser.roles?.includes('sysadmin'));
    if (
      !isSysadmin &&
      s.equipo_sistemas &&
      s.equipo_sistemas !== 'sin_clasificar' &&
      s.equipo_sistemas !== currentUser.equipo_sistemas
    ) {
      const err = new Error('Solo podés incorporar solicitudes asignadas a tu equipo de Sistemas.');
      err.statusCode = 403;
      throw err;
    }

    const nextEquipo = payload.equipo_sistemas || (s.equipo_sistemas !== 'sin_clasificar' ? s.equipo_sistemas : null);
    if (!nextEquipo || !['software', 'hardware'].includes(nextEquipo)) {
      const err = new Error('Debés clasificar el equipo destino (Software o Hardware) antes de incorporar la solicitud.');
      err.statusCode = 400;
      throw err;
    }
    const nextModalidad = payload.modalidad !== undefined ? payload.modalidad : (s.modalidad || null);

    const nivel = payload.nivel_jerarquia || 'tarea';
    let padreId = null;
    let epicaId = payload.epica_id ? Number(payload.epica_id) : null;
    let sprintId = payload.sprint_id ? Number(payload.sprint_id) : null;

    if (nivel === 'subtarea') {
      if (!payload.padre_id) {
        const err = new Error('Para convertir en subtarea debés seleccionar una tarea padre abierta.');
        err.statusCode = 400;
        throw err;
      }
      const padre = this.solicitudes.find((item) => item.id === Number(payload.padre_id));
      if (!padre || padre.nivel_jerarquia !== 'tarea') {
        const err = new Error('La tarea padre seleccionada no existe o no es una Tarea.');
        err.statusCode = 400;
        throw err;
      }
      const padreEst = this.workflow_estados.find((e) => e.id === padre.estado_id);
      if (padreEst?.es_final) {
        const err = new Error('No se puede asociar la subtarea a una tarea cerrada.');
        err.statusCode = 400;
        throw err;
      }
      padreId = padre.id;
      if (!epicaId && padre.epica_id) epicaId = padre.epica_id;
      if (!sprintId && padre.sprint_id) sprintId = padre.sprint_id;
    } else if (nivel === 'epica') {
      epicaId = null;
    }

    const before = clone(s);
    s.equipo_sistemas = nextEquipo;
    s.modalidad = nextModalidad;
    s.nivel_jerarquia = nivel;
    s.padre_id = padreId;
    s.epica_id = epicaId;
    s.sprint_id = sprintId;
    if (payload.prioridad_sistemas !== undefined) s.prioridad_sistemas = payload.prioridad_sistemas;
    if (payload.asignado_a_id !== undefined) s.asignado_a_id = payload.asignado_a_id;
    if (s.estado_aprobacion === 'pendiente' || s.estado_aprobacion === 'no_requerida') {
      s.estado_aprobacion = 'aprobada';
    }
    s.aprobado_por_id = currentUser.id;
    s.fecha_aprobacion = nowIso();
    if (payload.comentario) s.comentario_aprobacion = payload.comentario;

    const currentEst = this.workflow_estados.find((e) => e.id === s.estado_id);
    if (!currentEst || ['NUEVA', 'PEND_APROBACION'].includes(currentEst.codigo)) {
      const analisisEst = this.workflow_estados.find((e) => e.workflow_id === s.workflow_id && e.codigo === 'ANALISIS');
      if (analisisEst) s.estado_id = analisisEst.id;
    }
    s.actualizado_en = nowIso();
    this._audit('solicitudes', s.id, 'UPDATE', currentUser.email, before, s);

    const nivelLabel = nivel === 'epica' ? 'Épica' : nivel === 'subtarea' ? 'Subtarea' : 'Tarea';
    const destLabel = sprintId
      ? (this.sprints.find((sp) => sp.id === sprintId)?.nombre || `Sprint #${sprintId}`)
      : 'Backlog';

    await this.addNovedad(s.id, {
      tipo_novedad: 'aprobacion',
      visibilidad: 'publica',
      contenido: `Aprobada e incorporada por **${currentUser.nombre}** (Sistemas) como **${nivelLabel}** en **${destLabel}**.${payload.comentario ? ` Comentario: ${payload.comentario}` : ''}`,
      horas_hombre: 0
    }, currentUser);

    return this._hydrateSolicitud(s);
  }

  async getSolicitudDeleteInfo(id, currentUser = null) {
    const s = await this.getSolicitudById(id, currentUser);
    if (!s) return null;
    const subtareasCount = this.solicitudes.filter((x) => x.padre_id === s.id && x.nivel_jerarquia === 'subtarea').length;
    const tareasCount = s.nivel_jerarquia === 'epica'
      ? this.solicitudes.filter((x) => x.nivel_jerarquia === 'tarea' && (x.epica_id === s.id || x.padre_id === s.id)).length
      : 0;
    const objIds = new Set(
      this.objetivo_solicitudes.filter((os) => os.solicitud_id === s.id).map((os) => os.objetivo_id)
    );
    if (s.objetivo_id) objIds.add(s.objetivo_id);
    const objetivos = Array.from(objIds)
      .map((oid) => this.objetivos.find((o) => o.id === oid))
      .filter(Boolean)
      .map((o) => ({ id: o.id, titulo: o.titulo }));

    return {
      id: s.id,
      codigo: s.codigo,
      titulo: s.titulo,
      nivel_jerarquia: s.nivel_jerarquia,
      subtareas_count: subtareasCount,
      tareas_count: tareasCount,
      objetivos
    };
  }

  async deleteSolicitud(id, { confirm_subtareas = false } = {}, currentUser) {
    const s = this.solicitudes.find((item) => item.id === Number(id));
    if (!s) return null;
    if (!currentUser.es_equipo_sistemas) {
      const err = new Error('Solo el equipo de Sistemas puede eliminar ítems.');
      err.statusCode = 403;
      throw err;
    }

    const isSysadmin = Boolean(currentUser.es_sysadmin || currentUser.roles?.includes('sysadmin'));
    if (!isSysadmin && s.equipo_sistemas && s.equipo_sistemas !== currentUser.equipo_sistemas) {
      const err = new Error('No podés eliminar ítems pertenecientes a otro equipo de Sistemas.');
      err.statusCode = 403;
      throw err;
    }

    if (s.nivel_jerarquia === 'epica') {
      const tareasCount = this.solicitudes.filter(
        (x) => x.nivel_jerarquia === 'tarea' && (x.epica_id === s.id || x.padre_id === s.id)
      ).length;
      if (tareasCount > 0) {
        const err = new Error(`No se puede eliminar la épica ${s.codigo} porque tiene ${tareasCount} tarea(s) asociada(s).`);
        err.statusCode = 409;
        throw err;
      }
    }

    const subtareas = this.solicitudes.filter((x) => x.padre_id === s.id && x.nivel_jerarquia === 'subtarea');
    if (subtareas.length > 0 && !confirm_subtareas) {
      const err = new Error(`Esta tarea tiene ${subtareas.length} subtarea(s) asociada(s). Debés confirmar explícitamente su eliminación en cascada.`);
      err.statusCode = 400;
      throw err;
    }

    const parentEpicaId = s.nivel_jerarquia === 'tarea' ? s.epica_id : null;
    const idsToDelete = [...subtareas.map((sub) => sub.id), s.id];

    // Desvincular de objetivos y registrar en auditoría
    for (const targetId of idsToDelete) {
      const target = this.solicitudes.find((item) => item.id === targetId);
      const linkedObjIds = new Set(
        this.objetivo_solicitudes.filter((os) => os.solicitud_id === targetId).map((os) => os.objetivo_id)
      );
      if (target?.objetivo_id) linkedObjIds.add(target.objetivo_id);
      for (const oid of linkedObjIds) {
        const obj = this.objetivos.find((o) => o.id === oid);
        this._audit('objetivo_solicitudes', `${oid}:${targetId}`, 'DELETE', currentUser.email, {
          objetivo_id: oid,
          objetivo_titulo: obj?.titulo || null,
          solicitud_id: targetId,
          solicitud_codigo: target?.codigo || null,
          motivo: 'eliminacion_cascada'
        }, null);
      }
      this.objetivo_solicitudes = this.objetivo_solicitudes.filter((os) => os.solicitud_id !== targetId);
    }

    // Borrar dependientes y registros hijos en cascada auditando cada baja
    for (const targetId of idsToDelete) {
      const target = this.solicitudes.find((item) => item.id === targetId);
      const adjCount = this.adjuntos.filter((a) => a.solicitud_id === targetId).length;
      const novCount = this.novedades.filter((n) => n.solicitud_id === targetId).length;
      this.adjuntos = this.adjuntos.filter((a) => a.solicitud_id !== targetId);
      this.novedades = this.novedades.filter((n) => n.solicitud_id !== targetId);
      this.solicitud_relaciones = this.solicitud_relaciones.filter(
        (r) => r.solicitud_origen_id !== targetId && r.solicitud_destino_id !== targetId
      );
      this.solicitud_seguidores = this.solicitud_seguidores.filter((seg) => seg.solicitud_id !== targetId);
      this.solicitudes = this.solicitudes.filter((item) => item.id !== targetId);

      if (target) {
        this._audit('solicitudes', targetId, 'DELETE', currentUser.email, {
          codigo: target.codigo,
          nivel_jerarquia: target.nivel_jerarquia,
          titulo: target.titulo,
          padre_id: target.padre_id,
          epica_id: target.epica_id,
          equipo_sistemas: target.equipo_sistemas,
          eliminadas_en_cascada: { novedades: novCount, adjuntos: adjCount }
        }, null);
      }
    }

    if (parentEpicaId) {
      await this._checkAutoCloseEpic(parentEpicaId, currentUser);
    }

    return { ok: true, deleted_id: s.id, deleted_subtareas: subtareas.length };
  }

  async cloneSolicitud(id, options, currentUser) {
    const original = this.solicitudes.find((item) => item.id === Number(id));
    if (!original) return null;

    const { solicitud: cloned } = await this.createSolicitud({
      titulo: options.titulo || `${original.titulo} (Copia)`,
      descripcion: original.descripcion,
      nivel_jerarquia: original.nivel_jerarquia,
      tipo_solicitud_id: original.tipo_solicitud_id,
      categoria_id: original.categoria_id,
      area_id: original.area_id,
      padre_id: original.padre_id,
      epica_id: original.epica_id,
      sprint_id: options.incluir_en_sprint_actual ? original.sprint_id : null,
      objetivo_id: original.objetivo_id,
      asignado_a_id: original.asignado_a_id,
      prioridad_usuario: original.prioridad_usuario,
      prioridad_sistemas: currentUser.es_equipo_sistemas ? original.prioridad_sistemas : null,
      justificacion_prioridad: original.justificacion_prioridad,
      fecha_necesidad: original.fecha_necesidad,
      estimacion_horas: original.estimacion_horas,
      solucion_propuesta: original.solucion_propuesta,
      datos_dinamicos_json: clone(original.datos_dinamicos_json),
      clonada_desde_id: original.id
    }, currentUser);

    await this.addRelacion(cloned.id, original.id, 'clonada_de', currentUser);

    if (options.incluir_subtareas) {
      const subs = this.solicitudes.filter((item) => item.padre_id === original.id);
      for (const sub of subs) {
        await this.createSolicitud({
          titulo: sub.titulo,
          descripcion: sub.descripcion,
          nivel_jerarquia: sub.nivel_jerarquia,
          tipo_solicitud_id: sub.tipo_solicitud_id,
          area_id: sub.area_id,
          padre_id: cloned.id,
          epica_id: cloned.nivel_jerarquia === 'epica' ? cloned.id : cloned.epica_id,
          prioridad_usuario: sub.prioridad_usuario,
          estimacion_horas: sub.estimacion_horas,
          datos_dinamicos_json: clone(sub.datos_dinamicos_json),
          clonada_desde_id: sub.id
        }, currentUser);
      }
    }

    return this.getSolicitudById(cloned.id, currentUser);
  }

  async addRelacion(origenId, destinoId, tipoRelacion, currentUser) {
    if (Number(origenId) === Number(destinoId)) {
      const err = new Error('No se puede relacionar una solicitud consigo misma.');
      err.statusCode = 400;
      throw err;
    }
    const existeOrigen = this.solicitudes.some((s) => s.id === Number(origenId));
    const existeDestino = this.solicitudes.some((s) => s.id === Number(destinoId));
    if (!existeOrigen || !existeDestino) {
      const err = new Error('Solicitud origen o destino inexistente.');
      err.statusCode = 404;
      throw err;
    }

    const exists = this.solicitud_relaciones.find(
      (r) => r.solicitud_origen_id === Number(origenId) && r.solicitud_destino_id === Number(destinoId) && r.tipo_relacion === tipoRelacion
    );
    if (exists) return clone(exists);

    const rel = {
      id: ++this.seq.relaciones,
      solicitud_origen_id: Number(origenId),
      solicitud_destino_id: Number(destinoId),
      tipo_relacion: tipoRelacion,
      creado_por_id: currentUser?.id || null,
      creado_en: nowIso()
    };
    this.solicitud_relaciones.push(rel);

    const inverseType = RELATION_INVERSES[tipoRelacion];
    if (inverseType) {
      const invExists = this.solicitud_relaciones.some(
        (r) => r.solicitud_origen_id === Number(destinoId) && r.solicitud_destino_id === Number(origenId) && r.tipo_relacion === inverseType
      );
      if (!invExists) {
        this.solicitud_relaciones.push({
          id: ++this.seq.relaciones,
          solicitud_origen_id: Number(destinoId),
          solicitud_destino_id: Number(origenId),
          tipo_relacion: inverseType,
          creado_por_id: currentUser?.id || null,
          creado_en: nowIso()
        });
      }
    }

    return clone(rel);
  }

  async deleteRelacion(relId) {
    const idx = this.solicitud_relaciones.findIndex((r) => r.id === Number(relId));
    if (idx === -1) return false;
    const [removed] = this.solicitud_relaciones.splice(idx, 1);
    const invType = RELATION_INVERSES[removed.tipo_relacion];
    if (invType) {
      const invIdx = this.solicitud_relaciones.findIndex(
        (r) => r.solicitud_origen_id === removed.solicitud_destino_id &&
          r.solicitud_destino_id === removed.solicitud_origen_id &&
          r.tipo_relacion === invType
      );
      if (invIdx !== -1) this.solicitud_relaciones.splice(invIdx, 1);
    }
    return true;
  }

  async addChecklistItem(solicitudId, { texto }, currentUser) {
    const s = this.solicitudes.find((item) => item.id === Number(solicitudId));
    if (!s) return null;
    const existing = this.solicitud_checklist.filter((c) => c.solicitud_id === s.id);
    const maxOrden = existing.reduce((acc, item) => Math.max(acc, item.orden || 0), 0);
    const tNow = nowIso();
    const item = {
      id: ++this.seq.solicitud_checklist,
      solicitud_id: s.id,
      texto: String(texto || '').trim(),
      completado: false,
      orden: maxOrden + 1,
      creado_por_id: currentUser?.id || null,
      creado_en: tNow,
      actualizado_en: tNow
    };
    this.solicitud_checklist.push(item);
    s.actualizado_en = tNow;
    this._audit('solicitud_checklist', item.id, 'INSERT', currentUser?.email || 'sistema', null, item);
    return clone(item);
  }

  async updateChecklistItem(solicitudId, itemId, patch = {}, currentUser) {
    const item = this.solicitud_checklist.find(
      (c) => c.id === Number(itemId) && c.solicitud_id === Number(solicitudId)
    );
    if (!item) return null;
    const before = clone(item);
    if (patch.texto !== undefined) item.texto = String(patch.texto).trim();
    if (patch.completado !== undefined) item.completado = Boolean(patch.completado);
    if (patch.orden !== undefined) item.orden = Number(patch.orden);
    item.actualizado_en = nowIso();
    const s = this.solicitudes.find((sol) => sol.id === item.solicitud_id);
    if (s) s.actualizado_en = item.actualizado_en;
    this._audit('solicitud_checklist', item.id, 'UPDATE', currentUser?.email || 'sistema', before, item);
    return clone(item);
  }

  async deleteChecklistItem(solicitudId, itemId, currentUser) {
    const idx = this.solicitud_checklist.findIndex(
      (c) => c.id === Number(itemId) && c.solicitud_id === Number(solicitudId)
    );
    if (idx === -1) return false;
    const [removed] = this.solicitud_checklist.splice(idx, 1);
    const s = this.solicitudes.find((sol) => sol.id === removed.solicitud_id);
    if (s) s.actualizado_en = nowIso();
    this._audit('solicitud_checklist', removed.id, 'DELETE', currentUser?.email || 'sistema', removed, null);
    return true;
  }

  async addNovedad(solicitudId, data, currentUser) {
    const s = this.solicitudes.find((item) => item.id === Number(solicitudId));
    if (!s) return null;

    let visibilidad = data.visibilidad || 'publica';
    if (data.tipo_novedad === 'nota_interna') visibilidad = 'interna';
    if (!currentUser.es_equipo_sistemas && visibilidad === 'interna') {
      visibilidad = 'publica';
    }

    const horas = Number(data.horas_hombre || 0);
    const tNow = nowIso();
    const nov = {
      id: ++this.seq.novedades,
      solicitud_id: s.id,
      tipo_novedad: data.tipo_novedad,
      visibilidad,
      autor_id: currentUser.id,
      contenido: sanitizeRichHtml(data.contenido),
      horas_hombre: horas,
      url_referencia: data.url_referencia || null,
      notificar_email: Boolean(data.notificar_email || data.tipo_novedad === 'respuesta_sistemas'),
      notificar_teams: Boolean(data.notificar_teams),
      email_enviado_en: null,
      teams_enviado_en: null,
      creado_en: tNow,
      actualizado_en: tNow
    };
    this.novedades.push(nov);

    if (horas > 0) {
      s.horas_registradas = Number((Number(s.horas_registradas || 0) + horas).toFixed(1));
    }
    s.actualizado_en = tNow;

    this._audit('novedades', nov.id, 'INSERT', currentUser.email, null, nov);
    return {
      ...clone(nov),
      autor_nombre: currentUser.nombre,
      autor_email: currentUser.email,
      adjuntos: []
    };
  }

  async updateNovedad(solicitudId, novedadId, data, currentUser) {
    const nov = this.novedades.find((n) => n.id === Number(novedadId) && n.solicitud_id === Number(solicitudId));
    if (!nov) return null;
    if (['sistema', 'cambio_estado', 'aprobacion'].includes(nov.tipo_novedad)) {
      const err = new Error('Los registros automáticos del sistema no se pueden editar.');
      err.statusCode = 400;
      throw err;
    }
    if (Number(nov.autor_id) !== Number(currentUser.id)) {
      const err = new Error('Solo el autor puede editar este comentario.');
      err.statusCode = 403;
      throw err;
    }
    const maxHours = getCommentEditWindowHours();
    const ageMs = Date.now() - new Date(nov.creado_en).getTime();
    if (ageMs > maxHours * 3600 * 1000) {
      const err = new Error(`Solo se pueden editar comentarios dentro de las primeras ${maxHours} horas desde su envío.`);
      err.statusCode = 403;
      throw err;
    }

    const before = clone(nov);
    nov.contenido = sanitizeRichHtml(data.contenido);
    nov.actualizado_en = nowIso();
    this._audit('novedades', nov.id, 'UPDATE', currentUser.email, before, nov);

    const autor = this.usuarios.find((u) => u.id === nov.autor_id);
    const adjuntos = this.adjuntos
      .filter((a) => a.novedad_id === nov.id)
      .map((a) => ({ ...clone(a), contenido_blob: undefined }));
    return {
      ...clone(nov),
      editado: true,
      autor_nombre: autor?.nombre || currentUser.nombre,
      autor_email: autor?.email || currentUser.email,
      adjuntos
    };
  }

  async markNovedadNotification(novedadId, { emailSent, teamsSent }) {
    const nov = this.novedades.find((n) => n.id === Number(novedadId));
    if (!nov) return;
    if (emailSent) nov.email_enviado_en = nowIso();
    if (teamsSent) nov.teams_enviado_en = nowIso();
  }

  async getSeguidoresBySolicitud(solicitudId) {
    return this.solicitud_seguidores
      .filter((seg) => seg.solicitud_id === Number(solicitudId))
      .map((seg) => {
        const u = this.usuarios.find((item) => item.id === seg.usuario_id);
        return { ...clone(seg), email: u?.email || null, nombre: u?.nombre || null };
      });
  }

  async addAdjunto(data, currentUser) {
    const adj = {
      id: ++this.seq.adjuntos,
      solicitud_id: Number(data.solicitud_id),
      novedad_id: data.novedad_id ? Number(data.novedad_id) : null,
      es_inline: Boolean(data.es_inline),
      nombre_original: data.originalName,
      nombre_almacenado: data.nombre_almacenado,
      mime_type: data.mimeType,
      extension: data.ext,
      tamano_bytes: data.size,
      sha256_hash: data.sha256,
      storage_driver: data.storage_driver,
      storage_path: data.storage_path || null,
      remote_url: data.remote_url || null,
      remote_path: data.remote_path || null,
      contenido_blob: data.contenido_blob || null,
      subido_por_id: currentUser.id,
      creado_en: nowIso()
    };
    this.adjuntos.push(adj);
    return { ...clone({ ...adj, contenido_blob: undefined }), subido_por_nombre: currentUser.nombre };
  }

  async getAdjuntoById(id) {
    return this.adjuntos.find((a) => a.id === Number(id)) || null;
  }

  async listSprints(filters = {}, currentUser = null) {
    const team = resolveEffectiveTeam(currentUser, filters?.equipo_sistemas);
    const list = team
      ? this.sprints.filter((sp) => (sp.equipo_sistemas || 'software') === team)
      : this.sprints;
    return list.map((sp) => {
      const items = this.solicitudes.filter((s) => s.sprint_id === sp.id);
      const completadas = items.filter((s) => {
        const est = this.workflow_estados.find((e) => e.id === s.estado_id);
        return est?.es_final && est.tipo_estado === 'completado';
      }).length;
      return {
        ...clone(sp),
        equipo_sistemas: sp.equipo_sistemas || 'software',
        total_items: items.length,
        completadas
      };
    });
  }

  async createSprint(data, currentUser) {
    const id = ++this.seq.sprints;
    const team =
      data.equipo_sistemas === 'hardware' || data.equipo_sistemas === 'software'
        ? data.equipo_sistemas
        : (currentUser?.equipo_sistemas || 'software');
    const sp = {
      id,
      codigo: data.codigo || `SPR-${new Date().getFullYear()}-${String(id).padStart(2, '0')}`,
      nombre: data.nombre,
      equipo_sistemas: team,
      objetivo_sprint: data.objetivo_sprint || '',
      fecha_inicio: data.fecha_inicio,
      fecha_fin: data.fecha_fin,
      estado: 'planificado',
      creado_por_id: currentUser.id
    };
    this.sprints.push(sp);
    this._audit('sprints', sp.id, 'INSERT', currentUser.email, null, sp);
    return clone(sp);
  }

  async updateSprint(id, patch, currentUser) {
    const sp = this.sprints.find((item) => item.id === Number(id));
    if (!sp) return null;
    const before = clone(sp);
    if (patch.estado === 'activo') {
      const spTeam = sp.equipo_sistemas || 'software';
      for (const other of this.sprints) {
        if (other.id !== sp.id && other.estado === 'activo' && (other.equipo_sistemas || 'software') === spTeam) {
          other.estado = 'cerrado';
        }
      }
    }
    Object.assign(sp, patch);
    this._audit('sprints', sp.id, 'UPDATE', currentUser.email, before, sp);
    return clone(sp);
  }

  async getKanbanData({ sprint_id = null, tipo_solicitud_id = null, asignado_a_id = null, equipo_sistemas = null, incluir_epicas = false, q = '' } = {}, currentUser = null) {
    const team = resolveEffectiveTeam(currentUser, equipo_sistemas);
    const columnas = clone(this.workflow_estados.filter((e) => e.visible_en_kanban)).sort((a, b) => a.orden - b.orden);
    const allowedNiveles = incluir_epicas ? new Set(['tarea', 'subtarea', 'epica']) : new Set(['tarea', 'subtarea']);
    let cards = this.solicitudes.filter((s) => {
      if (!allowedNiveles.has(s.nivel_jerarquia)) return false;
      const est = this.workflow_estados.find((e) => e.id === s.estado_id);
      return est?.visible_en_kanban;
    });

    if (team) cards = cards.filter((s) => (s.equipo_sistemas || 'software') === team);
    if (sprint_id === 'none' || sprint_id === 'sin_sprint') {
      cards = cards.filter((s) => !s.sprint_id);
    } else if (sprint_id) {
      cards = cards.filter((s) => s.sprint_id === Number(sprint_id));
    }
    if (tipo_solicitud_id) cards = cards.filter((s) => s.tipo_solicitud_id === Number(tipo_solicitud_id));
    if (asignado_a_id === 'none' || asignado_a_id === 'unassigned') {
      cards = cards.filter((s) => !s.asignado_a_id);
    } else if (asignado_a_id) {
      cards = cards.filter((s) => s.asignado_a_id === Number(asignado_a_id));
    }
    if (q) {
      const cleanQ = String(q).toLowerCase();
      cards = cards.filter((s) => s.codigo.toLowerCase().includes(cleanQ) || s.titulo.toLowerCase().includes(cleanQ));
    }

    cards.sort((a, b) => (a.orden_kanban || 0) - (b.orden_kanban || 0) || b.id - a.id);
    const hydratedCards = cards.map((c) => this._hydrateSolicitud(c));

    return {
      columnas: columnas.map((col) => ({
        ...col,
        items: hydratedCards.filter((card) => card.estado_id === col.id)
      }))
    };
  }

  async reorderKanbanColumn({ estado_id, ordered_ids = [], moved_solicitud_id = null }, currentUser) {
    const targetEstadoId = Number(estado_id);
    if (moved_solicitud_id) {
      const moved = this.solicitudes.find((s) => s.id === Number(moved_solicitud_id));
      if (!moved) {
        const err = new Error('Tarjeta no encontrada.');
        err.statusCode = 404;
        throw err;
      }
      if (moved.estado_id !== targetEstadoId) {
        await this.updateSolicitud(moved.id, { estado_id: targetEstadoId }, currentUser);
      }
    }

    const tNow = nowIso();
    const orderedSet = new Set(ordered_ids.map(Number));
    ordered_ids.forEach((solId, idx) => {
      const s = this.solicitudes.find((item) => item.id === Number(solId));
      if (s && s.estado_id === targetEstadoId) {
        s.orden_kanban = idx + 1;
        s.actualizado_en = tNow;
      }
    });

    let nextOrder = ordered_ids.length + 1;
    const remaining = this.solicitudes
      .filter((s) => s.estado_id === targetEstadoId && !orderedSet.has(s.id))
      .sort((a, b) => (a.orden_kanban || 0) - (b.orden_kanban || 0) || b.id - a.id);
    for (const s of remaining) {
      s.orden_kanban = nextOrder++;
    }

    return { ok: true };
  }

  async reorderBacklogGroup({ sprint_id = null, ordered_ids = [], moved_solicitud_id = null }, currentUser) {
    const targetSprintId = sprint_id ? Number(sprint_id) : null;
    if (moved_solicitud_id) {
      const moved = this.solicitudes.find((s) => s.id === Number(moved_solicitud_id));
      if (!moved) {
        const err = new Error('Ítem no encontrado.');
        err.statusCode = 404;
        throw err;
      }
      if ((moved.sprint_id || null) !== targetSprintId) {
        await this.updateSolicitud(moved.id, { sprint_id: targetSprintId }, currentUser);
      }
    }

    const tNow = nowIso();
    const orderedSet = new Set(ordered_ids.map(Number));
    ordered_ids.forEach((solId, idx) => {
      const s = this.solicitudes.find((item) => item.id === Number(solId));
      if (s) {
        s.sprint_id = targetSprintId;
        s.orden_backlog = idx + 1;
        s.actualizado_en = tNow;
      }
    });

    let nextOrder = ordered_ids.length + 1;
    const remaining = this.solicitudes
      .filter((s) => (s.sprint_id || null) === targetSprintId && !orderedSet.has(s.id))
      .sort((a, b) => (a.orden_backlog || 0) - (b.orden_backlog || 0) || b.id - a.id);
    for (const s of remaining) {
      s.orden_backlog = nextOrder++;
    }

    return { ok: true };
  }

  _hydrateObjetivo(o) {
    const ownerIds = new Set(
      this.objetivo_propietarios.filter((op) => op.objetivo_id === o.id).map((op) => op.usuario_id)
    );
    if (o.usuario_id) ownerIds.add(o.usuario_id);

    const propietarios = Array.from(ownerIds)
      .map((uid) => this.usuarios.find((u) => u.id === uid))
      .filter(Boolean)
      .map((u) => ({ id: u.id, nombre: u.nombre, email: u.email }));

    const linkedIds = new Set([
      ...this.objetivo_solicitudes.filter((os) => os.objetivo_id === o.id).map((os) => os.solicitud_id),
      ...this.solicitudes.filter((s) => s.objetivo_id === o.id).map((s) => s.id)
    ]);
    const vinculadas = this.solicitudes.filter((s) => linkedIds.has(s.id)).map((s) => this._hydrateSolicitud(s));

    const novedades = this.objetivo_novedades
      .filter((n) => n.objetivo_id === o.id)
      .map((n) => {
        const autor = this.usuarios.find((u) => u.id === n.autor_id);
        return {
          ...clone(n),
          autor_nombre: autor?.nombre || 'Equipo'
        };
      })
      .sort((a, b) => new Date(b.creado_en) - new Date(a.creado_en) || b.id - a.id);

    return {
      ...clone(o),
      fecha_inicio: formatDateOnly(o.fecha_inicio),
      fecha_fin: formatDateOnly(o.fecha_fin),
      propietarios,
      usuario_id: propietarios[0]?.id || o.usuario_id || null,
      usuario_nombre: propietarios.map((p) => p.nombre).join(', ') || null,
      usuario_email: propietarios[0]?.email || null,
      vinculadas,
      novedades
    };
  }

  async listObjetivos(filters = {}, currentUser = null) {
    let hydrated = this.objetivos.map((o) => this._hydrateObjetivo(o));

    const team = resolveEffectiveTeam(currentUser, filters.equipo_sistemas);
    if (team) {
      hydrated = hydrated.filter((o) => (o.equipo_sistemas || 'software') === team);
    }

    const ownerFilter = filters.propietario_id || filters.usuario_id;
    if (ownerFilter) {
      const uid = Number(ownerFilter);
      hydrated = hydrated.filter((o) => o.propietarios.some((p) => p.id === uid));
    }

    if (filters.estado) {
      const target = String(filters.estado).trim().toLowerCase();
      hydrated = hydrated.filter((o) => String(o.estado || '').toLowerCase() === target);
    }

    if (filters.q) {
      const q = String(filters.q).trim().toLowerCase();
      hydrated = hydrated.filter(
        (o) => String(o.titulo || '').toLowerCase().includes(q) || String(o.descripcion || '').toLowerCase().includes(q)
      );
    }

    const bounds = getPeriodBounds(filters.anio, filters.mes);
    const cierre = filters.estado_cierre || 'todos';
    if (bounds) {
      hydrated = hydrated.filter((o) => {
        const fIni = o.fecha_inicio || '1900-01-01';
        const fFin = o.fecha_fin;
        if (cierre === 'no_finalizados') {
          return fIni <= bounds.finPeriodo && (!fFin || fFin > bounds.finPeriodo);
        }
        if (cierre === 'finalizados') {
          return Boolean(fFin) && fFin >= bounds.inicioPeriodo && fFin <= bounds.finPeriodo;
        }
        return fIni <= bounds.finPeriodo && (!fFin || fFin >= bounds.inicioPeriodo);
      });
    } else if (cierre === 'no_finalizados') {
      hydrated = hydrated.filter((o) => !o.fecha_fin);
    } else if (cierre === 'finalizados') {
      hydrated = hydrated.filter((o) => Boolean(o.fecha_fin));
    }

    hydrated.sort((a, b) => String(b.fecha_inicio || '').localeCompare(String(a.fecha_inicio || '')) || b.id - a.id);
    return hydrated;
  }

  async createObjetivo(data, currentUser) {
    const estados = getObjetivoEstados();
    const resolvedEstado = data.estado ? normalizeLegacyEstado(data.estado, estados) : estados[0];
    if (!resolvedEstado) {
      const err = new Error('Estado de objetivo no permitido.');
      err.statusCode = 400;
      throw err;
    }

    const fechaInicio = resolveFechaInicioInput(data);
    const dt = new Date(`${fechaInicio}T00:00:00`);
    const rawOwners = Array.isArray(data.propietarios_ids) && data.propietarios_ids.length > 0
      ? data.propietarios_ids.map(Number)
      : (data.usuario_id ? [Number(data.usuario_id)] : [currentUser.id]);
    const owners = Array.from(new Set(rawOwners.filter((n) => Number.isFinite(n) && n > 0)));
    if (owners.length === 0) owners.push(currentUser.id);

    const obj = {
      id: ++this.seq.objetivos,
      usuario_id: owners[0],
      equipo_sistemas:
        data.equipo_sistemas === 'hardware' || data.equipo_sistemas === 'software'
          ? data.equipo_sistemas
          : (currentUser?.equipo_sistemas || 'software'),
      anio: dt.getFullYear(),
      mes: dt.getMonth() + 1,
      fecha_inicio: fechaInicio,
      fecha_fin: formatDateOnly(data.fecha_fin) || null,
      titulo: data.titulo,
      descripcion: data.descripcion || '',
      peso_porcentaje: Number(data.peso_porcentaje || 25),
      estado: resolvedEstado,
      progreso_porcentaje: Number(data.progreso_porcentaje || 0),
      creado_por_id: currentUser.id
    };
    this.objetivos.push(obj);
    for (const uid of owners) {
      this.objetivo_propietarios.push({ objetivo_id: obj.id, usuario_id: uid });
    }
    this._audit('objetivos', obj.id, 'INSERT', currentUser.email, null, obj);
    return this._hydrateObjetivo(obj);
  }

  async updateObjetivo(id, patch, currentUser) {
    const obj = this.objetivos.find((o) => o.id === Number(id));
    if (!obj) return null;
    const before = clone(obj);

    const estados = getObjetivoEstados();
    if (patch.estado !== undefined) {
      const resolved = normalizeLegacyEstado(patch.estado, estados);
      if (!resolved) {
        const err = new Error('Estado de objetivo no permitido.');
        err.statusCode = 400;
        throw err;
      }
      obj.estado = resolved;
    }

    if (patch.fecha_inicio !== undefined) {
      const fIni = formatDateOnly(patch.fecha_inicio);
      if (fIni) {
        obj.fecha_inicio = fIni;
        const dt = new Date(`${fIni}T00:00:00`);
        obj.anio = dt.getFullYear();
        obj.mes = dt.getMonth() + 1;
      }
    }
    if (patch.fecha_fin !== undefined) {
      obj.fecha_fin = patch.fecha_fin ? formatDateOnly(patch.fecha_fin) : null;
    }

    for (const key of ['titulo', 'descripcion', 'peso_porcentaje', 'progreso_porcentaje']) {
      if (patch[key] !== undefined) obj[key] = patch[key];
    }

    if (Array.isArray(patch.propietarios_ids) && patch.propietarios_ids.length > 0) {
      const owners = Array.from(new Set(patch.propietarios_ids.map(Number).filter((n) => n > 0)));
      if (owners.length > 0) {
        this.objetivo_propietarios = this.objetivo_propietarios.filter((op) => op.objetivo_id !== obj.id);
        for (const uid of owners) {
          this.objetivo_propietarios.push({ objetivo_id: obj.id, usuario_id: uid });
        }
        obj.usuario_id = owners[0];
      }
    } else if (patch.usuario_id !== undefined && patch.usuario_id !== null) {
      obj.usuario_id = Number(patch.usuario_id);
      if (!this.objetivo_propietarios.some((op) => op.objetivo_id === obj.id && op.usuario_id === obj.usuario_id)) {
        this.objetivo_propietarios.push({ objetivo_id: obj.id, usuario_id: obj.usuario_id });
      }
    }

    this._audit('objetivos', id, 'UPDATE', currentUser.email, before, obj);
    return this._hydrateObjetivo(obj);
  }

  async deleteObjetivo(id, currentUser) {
    const idx = this.objetivos.findIndex((o) => o.id === Number(id));
    if (idx === -1) return false;
    const [removed] = this.objetivos.splice(idx, 1);
    this.objetivo_solicitudes = this.objetivo_solicitudes.filter((os) => os.objetivo_id !== Number(id));
    this.objetivo_propietarios = this.objetivo_propietarios.filter((op) => op.objetivo_id !== Number(id));
    this.objetivo_novedades = this.objetivo_novedades.filter((on) => on.objetivo_id !== Number(id));
    this._audit('objetivos', id, 'DELETE', currentUser.email, removed, null);
    return true;
  }

  async addObjetivoNovedad(objetivoId, data, currentUser) {
    const obj = this.objetivos.find((o) => o.id === Number(objetivoId));
    if (!obj) return null;

    let resolvedEstado = null;
    if (data.estado_objetivo) {
      resolvedEstado = normalizeLegacyEstado(data.estado_objetivo, getObjetivoEstados());
      if (!resolvedEstado) {
        const err = new Error('Estado de objetivo no permitido.');
        err.statusCode = 400;
        throw err;
      }
    }

    const nov = {
      id: ++this.seq.objetivo_novedades,
      objetivo_id: obj.id,
      autor_id: currentUser.id,
      contenido: data.contenido,
      progreso_porcentaje: data.progreso_porcentaje ?? null,
      estado_objetivo: resolvedEstado,
      creado_en: nowIso()
    };
    this.objetivo_novedades.push(nov);

    const beforeObj = clone(obj);
    let objUpdated = false;
    if (data.progreso_porcentaje !== undefined && data.progreso_porcentaje !== null) {
      obj.progreso_porcentaje = Number(data.progreso_porcentaje);
      objUpdated = true;
    }
    if (resolvedEstado) {
      obj.estado = resolvedEstado;
      objUpdated = true;
    }
    if (objUpdated) {
      this._audit('objetivos', obj.id, 'UPDATE', currentUser.email, beforeObj, obj);
    }

    this._audit('objetivo_novedades', nov.id, 'INSERT', currentUser.email, null, nov);
    return {
      novedad: { ...clone(nov), autor_nombre: currentUser.nombre || currentUser.email },
      objetivo: this._hydrateObjetivo(obj)
    };
  }

  async linkSolicitudToObjetivo(objetivoId, solicitudId) {
    const obj = this.objetivos.find((o) => o.id === Number(objetivoId));
    const sol = this.solicitudes.find((s) => s.id === Number(solicitudId));
    if (!obj || !sol) return false;
    if (!this.objetivo_solicitudes.some((os) => os.objetivo_id === obj.id && os.solicitud_id === sol.id)) {
      this.objetivo_solicitudes.push({ objetivo_id: obj.id, solicitud_id: sol.id });
    }
    if (!sol.objetivo_id) sol.objetivo_id = obj.id;
    return true;
  }

  async unlinkSolicitudFromObjetivo(objetivoId, solicitudId) {
    this.objetivo_solicitudes = this.objetivo_solicitudes.filter(
      (os) => !(os.objetivo_id === Number(objetivoId) && os.solicitud_id === Number(solicitudId))
    );
    const sol = this.solicitudes.find((s) => s.id === Number(solicitudId));
    if (sol && sol.objetivo_id === Number(objetivoId)) sol.objetivo_id = null;
    return true;
  }

  async getDashboardData(currentUser, filters = {}) {
    const team = resolveEffectiveTeam(currentUser, filters?.equipo_sistemas);
    const defaults = defaultDashboardRange();
    const desde = filters?.desde || defaults.desde;
    const hasta = filters?.hasta || defaults.hasta;
    const visible = await this.listSolicitudes(
      {
        ...(team ? { equipo_sistemas: team, solo_mi_equipo: true } : {}),
        desde,
        hasta,
        incluir_novedades: false
      },
      currentUser
    );
    const activas = visible.filter((s) => !s.estado_es_final);
    const resueltas = visible.filter((s) => s.estado_tipo === 'completado');
    const bloqueadas = visible.filter((s) => s.estado_tipo === 'bloqueado' || s.esta_bloqueada);
    const pendAprob = visible.filter((s) => s.estado_aprobacion === 'pendiente');
    const criticas = activas.filter((s) => (s.prioridad_sistemas || s.prioridad_usuario) === 'critica');

    const porEstadoMap = new Map();
    const porCategoriaMap = new Map();
    const cargaTecnicosMap = new Map();

    for (const s of visible) {
      porEstadoMap.set(s.estado_nombre, { nombre: s.estado_nombre, color: s.estado_color, cantidad: (porEstadoMap.get(s.estado_nombre)?.cantidad || 0) + 1 });
      const cat = s.tipo_categoria || 'soporte';
      porCategoriaMap.set(cat, (porCategoriaMap.get(cat) || 0) + 1);
      if (s.asignado_nombre && !s.estado_es_final) {
        cargaTecnicosMap.set(s.asignado_nombre, (cargaTecnicosMap.get(s.asignado_nombre) || 0) + 1);
      }
    }

    const scopedSprints = await this.listSprints({ equipo_sistemas: team }, currentUser);
    const activeSprint = scopedSprints.find((sp) => sp.estado === 'activo') || null;
    const visibleIds = new Set(visible.map((s) => s.id));
    const startStr = `${desde} 00:00:00`;
    const endStr = `${hasta} 23:59:59`;
    const recentNovs = this.novedades
      .filter((n) => {
        if (!visibleIds.has(n.solicitud_id)) return false;
        if (!currentUser.es_equipo_sistemas && n.visibilidad !== 'publica') return false;
        const ts = String(n.creado_en || '').slice(0, 19).replace('T', ' ');
        return ts >= startStr && ts <= endStr;
      })
      .slice(-8)
      .reverse()
      .map((n) => {
        const s = this.solicitudes.find((item) => item.id === n.solicitud_id);
        const autor = this.usuarios.find((u) => u.id === n.autor_id);
        return {
          ...clone(n),
          solicitud_codigo: s?.codigo || null,
          solicitud_titulo: s?.titulo || null,
          autor_nombre: autor?.nombre || 'Sistema'
        };
      });

    return {
      periodo: { desde, hasta },
      kpis: {
        total_visibles: visible.length,
        activas: activas.length,
        resueltas: resueltas.length,
        bloqueadas: bloqueadas.length,
        pendientes_aprobacion: pendAprob.length,
        criticas: criticas.length
      },
      sprint_activo: activeSprint,
      por_estado: Array.from(porEstadoMap.values()),
      por_categoria: Array.from(porCategoriaMap.entries()).map(([categoria, cantidad]) => ({ categoria, cantidad })),
      carga_tecnicos: Array.from(cargaTecnicosMap.entries()).map(([tecnico, activasCount]) => ({ tecnico, activas: activasCount })),
      pendientes_aprobacion_lista: pendAprob.slice(0, 5),
      recientes: visible.slice(0, 6),
      actividad_reciente: recentNovs
    };
  }

  async getAvancesReportData({ desde, hasta, solicitud_id = null, area_id = null, asignado_a_id = null, equipo_sistemas = null }) {
    const startStr = `${desde} 00:00:00`;
    const endStr = `${hasta} 23:59:59`;

    return this.novedades
      .filter((n) => n.creado_en >= startStr && n.creado_en <= endStr)
      .map((n) => {
        const s = this.solicitudes.find((item) => item.id === n.solicitud_id);
        if (!s) return null;
        if (equipo_sistemas && (s.equipo_sistemas || 'software') !== equipo_sistemas) return null;
        if (solicitud_id && s.id !== Number(solicitud_id)) return null;
        if (area_id && s.area_id !== Number(area_id)) return null;
        if (asignado_a_id && s.asignado_a_id !== Number(asignado_a_id)) return null;
        const autor = this.usuarios.find((u) => u.id === n.autor_id);
        const area = this.areas.find((a) => a.id === s.area_id);
        const asignado = this.usuarios.find((u) => u.id === s.asignado_a_id);
        const estado = this.workflow_estados.find((e) => e.id === s.estado_id);
        return {
          novedad_id: n.id,
          fecha: n.creado_en,
          tipo_novedad: n.tipo_novedad,
          visibilidad: n.visibilidad,
          contenido: n.contenido,
          horas_hombre: Number(n.horas_hombre || 0),
          autor_nombre: autor?.nombre || 'Sistema',
          solicitud_id: s.id,
          solicitud_codigo: s.codigo,
          solicitud_titulo: s.titulo,
          equipo_sistemas: s.equipo_sistemas || 'software',
          nivel_jerarquia: s.nivel_jerarquia,
          estado_nombre: estado?.nombre || '',
          area_nombre: area?.nombre || 'Sin área',
          asignado_nombre: asignado?.nombre || 'Sin asignar'
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.fecha.localeCompare(b.fecha));
  }

  async getGerencialReportData({ desde, hasta, equipo_sistemas = null }) {
    const startStr = `${desde} 00:00:00`;
    const endStr = `${hasta} 23:59:59`;
    const scopedSols = equipo_sistemas
      ? this.solicitudes.filter((s) => (s.equipo_sistemas || 'software') === equipo_sistemas)
      : this.solicitudes;
    const scopedIds = new Set(scopedSols.map((s) => s.id));
    const enPeriodo = scopedSols.filter((s) => s.creado_en >= startStr && s.creado_en <= endStr);
    const novsPeriodo = this.novedades.filter((n) => scopedIds.has(n.solicitud_id) && n.creado_en >= startStr && n.creado_en <= endStr);
    const hydrated = scopedSols.map((s) => this._hydrateSolicitud(s));
    const scopedObjetivos = await this.listObjetivos({ equipo_sistemas });

    const resueltas = enPeriodo.filter((s) => {
      const est = this.workflow_estados.find((e) => e.id === s.estado_id);
      return est?.tipo_estado === 'completado';
    });
    const activas = hydrated.filter((s) => !s.estado_es_final);
    const slaVencidas = activas.filter((s) => s.fecha_limite_sla && s.fecha_limite_sla < nowIso());
    const horasPeriodo = novsPeriodo.reduce((acc, n) => acc + Number(n.horas_hombre || 0), 0);
    const promObj = scopedObjetivos.length > 0
      ? Math.round(scopedObjetivos.reduce((acc, o) => acc + Number(o.progreso_porcentaje || 0), 0) / scopedObjetivos.length)
      : 0;

    const soporteCount = enPeriodo.filter((s) => {
      const t = this.tipos_solicitud.find((item) => item.id === s.tipo_solicitud_id);
      return t && t.categoria !== 'proyecto';
    }).length;
    const proyectoCount = enPeriodo.length - soporteCount;

    const porArea = this.areas.map((a) => ({
      area: a.nombre,
      total: enPeriodo.filter((s) => s.area_id === a.id).length,
      activas: activas.filter((s) => s.area_id === a.id).length
    }));

    return {
      kpis: {
        ingresadas: enPeriodo.length,
        resueltas: resueltas.length,
        activas: activas.length,
        sla_vencidas: slaVencidas.length,
        horas_periodo: Number(horasPeriodo.toFixed(1)),
        promedio_objetivos: promObj,
        soporte_count: soporteCount,
        proyecto_count: proyectoCount
      },
      por_area: porArea,
      objetivos_equipo: scopedObjetivos,
      criticas_activas: activas.filter((s) => (s.prioridad_sistemas || s.prioridad_usuario) === 'critica')
    };
  }

  async addNotificationLog(entry) {
    const item = {
      id: ++this.seq.notificaciones_log,
      ...entry,
      creado_en: nowIso()
    };
    this.notificaciones_log.unshift(item);
    return item;
  }

  async listNotificationLogs() {
    return clone(this.notificaciones_log.slice(0, 100));
  }

  async savePushSubscription(email, subscription) {
    const cleanEmail = String(email).toLowerCase();
    const existing = this.push_subscriptions.find(
      (p) => p.email === cleanEmail && p.subscription?.endpoint === subscription?.endpoint
    );
    if (existing) return clone(existing);
    const created = {
      id: ++this.seq.push,
      email: cleanEmail,
      subscription: clone(subscription),
      creado_en: nowIso()
    };
    this.push_subscriptions.push(created);
    return clone(created);
  }

  async getPushSubscriptionsByEmails(emails = []) {
    const clean = new Set((emails || []).map((e) => String(e || '').trim().toLowerCase()).filter(Boolean));
    return clone(this.push_subscriptions.filter((p) => clean.has(p.email.toLowerCase())));
  }

  async deletePushSubscriptionById(id) {
    this.push_subscriptions = this.push_subscriptions.filter((p) => p.id !== Number(id));
  }

  async deletePushSubscriptionByEndpoint(email, endpoint) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanEndpoint = String(endpoint || '').trim();
    if (!cleanEmail || !cleanEndpoint) return { deleted: 0 };
    const before = this.push_subscriptions.length;
    this.push_subscriptions = this.push_subscriptions.filter(
      (p) => !(p.email.toLowerCase() === cleanEmail && p.subscription?.endpoint === cleanEndpoint)
    );
    return { deleted: before - this.push_subscriptions.length };
  }

  async listAuditoria(filters = {}, currentUser = null) {
    let items = [...this.auditoria];
    const isSysadmin = Boolean(!currentUser || currentUser.es_sysadmin || currentUser.roles?.includes('sysadmin'));
    const teamFilter = isSysadmin
      ? (filters.equipo_sistemas === 'hardware' || filters.equipo_sistemas === 'software' ? filters.equipo_sistemas : null)
      : (currentUser?.equipo_sistemas || resolveUserTeam(currentUser?.roles) || 'software');

    if (!isSysadmin || teamFilter) {
      const allowedTables = new Set(['solicitudes', 'novedades', 'sprints', 'objetivos']);
      const solIdsByTeam = new Set(
        this.solicitudes.filter((s) => !teamFilter || (s.equipo_sistemas || 'software') === teamFilter).map((s) => String(s.id))
      );
      const spIdsByTeam = new Set(
        this.sprints.filter((sp) => !teamFilter || (sp.equipo_sistemas || 'software') === teamFilter).map((sp) => String(sp.id))
      );
      const objIdsByTeam = new Set(
        this.objetivos.filter((o) => !teamFilter || (o.equipo_sistemas || 'software') === teamFilter).map((o) => String(o.id))
      );

      items = items.filter((a) => {
        if (!isSysadmin && !allowedTables.has(a.tabla_nombre)) return false;
        if (!teamFilter) return true;
        if (a.tabla_nombre === 'solicitudes') {
          const recTeam = a.datos_nuevos_json?.equipo_sistemas || a.datos_anteriores_json?.equipo_sistemas;
          return recTeam ? recTeam === teamFilter : solIdsByTeam.has(String(a.registro_id));
        }
        if (a.tabla_nombre === 'novedades') {
          const solId = a.datos_nuevos_json?.solicitud_id || a.datos_anteriores_json?.solicitud_id;
          return solId ? solIdsByTeam.has(String(solId)) : false;
        }
        if (a.tabla_nombre === 'sprints') {
          const recTeam = a.datos_nuevos_json?.equipo_sistemas || a.datos_anteriores_json?.equipo_sistemas;
          return recTeam ? recTeam === teamFilter : spIdsByTeam.has(String(a.registro_id));
        }
        if (a.tabla_nombre === 'objetivos') {
          const recTeam = a.datos_nuevos_json?.equipo_sistemas || a.datos_anteriores_json?.equipo_sistemas;
          return recTeam ? recTeam === teamFilter : objIdsByTeam.has(String(a.registro_id));
        }
        return isSysadmin;
      });
    }

    if (filters.tabla_nombre) items = items.filter((a) => a.tabla_nombre === filters.tabla_nombre);
    if (filters.operacion) items = items.filter((a) => a.operacion === filters.operacion);
    if (filters.usuario_actor) {
      const q = String(filters.usuario_actor).toLowerCase();
      items = items.filter((a) => String(a.usuario_actor || '').toLowerCase().includes(q));
    }
    return clone(items.slice(0, 200));
  }

  async getOperationalResetSummary() {
    const solicitudes = this.solicitudes.filter((s) => s.nivel_jerarquia === 'solicitud').length;
    const items_agiles = this.solicitudes.filter((s) => ['epica', 'tarea', 'subtarea'].includes(s.nivel_jerarquia)).length;
    return {
      solicitudes,
      items_agiles,
      sprints: this.sprints.length,
      objetivos: this.objetivos.length,
      notificaciones_log: this.notificaciones_log.length,
      auditoria: this.auditoria.length
    };
  }

  async resetOperationalData(options = {}, currentUser = null) {
    const isSysadmin = Boolean(currentUser?.es_sysadmin || currentUser?.roles?.includes('sysadmin'));
    if (!isSysadmin) {
      const err = new Error('Solo usuarios Sysadmin pueden reiniciar los datos operativos.');
      err.statusCode = 403;
      throw err;
    }
    if (String(options.confirmacion || '').trim().toLowerCase() !== 'vaciar') {
      const err = new Error('Debés escribir exactamente "vaciar" para confirmar el reinicio.');
      err.statusCode = 400;
      throw err;
    }

    const incSol = Boolean(options.incluir_solicitudes);
    const incAgiles = Boolean(options.incluir_items_agiles);
    const incSprints = Boolean(options.incluir_sprints);
    const incObjetivos = Boolean(options.incluir_objetivos);
    const incNotifLog = Boolean(options.incluir_notificaciones_log);

    if (!incSol && !incAgiles && !incSprints && !incObjetivos && !incNotifLog) {
      const err = new Error('Seleccioná al menos un bloque de datos para vaciar.');
      err.statusCode = 400;
      throw err;
    }
    if ((incObjetivos || incNotifLog) && !incAgiles) {
      const err = new Error('Para eliminar objetivos o el historial de informes/notificaciones debés seleccionar también Tareas, Épicas y Subtareas.');
      err.statusCode = 400;
      throw err;
    }

    const eliminados = {
      solicitudes: 0,
      items_agiles: 0,
      novedades: 0,
      adjuntos: 0,
      sprints: 0,
      objetivos: 0,
      notificaciones_log: 0
    };

    const nivelesABorrar = new Set();
    if (incSol) nivelesABorrar.add('solicitud');
    if (incAgiles) {
      nivelesABorrar.add('subtarea');
      nivelesABorrar.add('tarea');
      nivelesABorrar.add('epica');
    }

    if (nivelesABorrar.size > 0) {
      const idsToDelete = new Set();
      for (const s of this.solicitudes) {
        if (nivelesABorrar.has(s.nivel_jerarquia)) {
          idsToDelete.add(s.id);
          if (s.nivel_jerarquia === 'solicitud') eliminados.solicitudes += 1;
          else eliminados.items_agiles += 1;
        }
      }

      if (idsToDelete.size > 0) {
        for (const s of this.solicitudes) {
          if (idsToDelete.has(s.padre_id)) s.padre_id = null;
          if (idsToDelete.has(s.epica_id)) s.epica_id = null;
          if (idsToDelete.has(s.clonada_desde_id)) s.clonada_desde_id = null;
        }
        const beforeAdj = this.adjuntos.length;
        this.adjuntos = this.adjuntos.filter((a) => !idsToDelete.has(a.solicitud_id));
        eliminados.adjuntos = beforeAdj - this.adjuntos.length;

        const beforeNov = this.novedades.length;
        this.novedades = this.novedades.filter((n) => !idsToDelete.has(n.solicitud_id));
        eliminados.novedades = beforeNov - this.novedades.length;

        this.solicitud_autorizadores = this.solicitud_autorizadores.filter((sa) => !idsToDelete.has(sa.solicitud_id));
        this.solicitud_checklist = this.solicitud_checklist.filter((chk) => !idsToDelete.has(chk.solicitud_id));
        this.solicitud_seguidores = this.solicitud_seguidores.filter((ss) => !idsToDelete.has(ss.solicitud_id));
        this.solicitud_relaciones = this.solicitud_relaciones.filter(
          (sr) => !idsToDelete.has(sr.solicitud_origen_id) && !idsToDelete.has(sr.solicitud_destino_id)
        );
        this.objetivo_solicitudes = this.objetivo_solicitudes.filter((os) => !idsToDelete.has(os.solicitud_id));
        this.solicitudes = this.solicitudes.filter((s) => !idsToDelete.has(s.id));
      }
    }

    if (incSprints) {
      eliminados.sprints = this.sprints.length;
      for (const s of this.solicitudes) {
        if (s.sprint_id !== null) s.sprint_id = null;
      }
      this.sprints = [];
    }

    if (incObjetivos) {
      eliminados.objetivos = this.objetivos.length;
      for (const s of this.solicitudes) {
        if (s.objetivo_id !== null) s.objetivo_id = null;
      }
      this.objetivo_solicitudes = [];
      this.objetivo_novedades = [];
      this.objetivo_propietarios = [];
      this.objetivos = [];
    }

    if (incNotifLog) {
      eliminados.notificaciones_log = this.notificaciones_log.length;
      this.notificaciones_log = [];
    }

    // La tabla auditoria NUNCA se vacía y registra explícitamente el reinicio
    this._audit(
      'sistema_mantenimiento',
      'reset_operativo',
      'DELETE',
      currentUser.email,
      {
        opciones: {
          incluir_solicitudes: incSol,
          incluir_items_agiles: incAgiles,
          incluir_sprints: incSprints,
          incluir_objetivos: incObjetivos,
          incluir_notificaciones_log: incNotifLog
        },
        eliminados
      },
      {
        accion: 'reinicio_operativo_selectivo',
        auditoria_preservada: true,
        maestros_preservados: true
      }
    );

    const resumen_actual = await this.getOperationalResetSummary();
    return { ok: true, eliminados, resumen_actual };
  }

  async saveUploadChunk({ upload_id, solicitud_id, usuario_id, chunk_index, total_chunks, buffer }) {
    const cutoff = Date.now() - 60 * 60 * 1000;
    this.upload_chunks = this.upload_chunks.filter((c) => new Date(c.creado_en).getTime() >= cutoff);
    this.upload_chunks = this.upload_chunks.filter(
      (c) => !(c.upload_id === upload_id && c.chunk_index === Number(chunk_index))
    );
    this.upload_chunks.push({
      upload_id: String(upload_id),
      solicitud_id: Number(solicitud_id),
      usuario_id: Number(usuario_id),
      chunk_index: Number(chunk_index),
      total_chunks: Number(total_chunks),
      contenido: Buffer.from(buffer),
      creado_en: nowIso()
    });
  }

  async getUploadChunks({ upload_id, solicitud_id, usuario_id }) {
    return this.upload_chunks
      .filter(
        (c) =>
          c.upload_id === String(upload_id) &&
          c.solicitud_id === Number(solicitud_id) &&
          c.usuario_id === Number(usuario_id)
      )
      .sort((a, b) => a.chunk_index - b.chunk_index)
      .map((c) => ({ ...c, contenido: Buffer.from(c.contenido) }));
  }

  async deleteUploadChunks(upload_id) {
    const target = String(upload_id);
    this.upload_chunks = this.upload_chunks.filter((c) => c.upload_id !== target);
  }
}

module.exports = { MemoryRepository };
