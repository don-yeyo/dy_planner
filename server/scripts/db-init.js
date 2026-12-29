'use strict';

const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

const { getPool } = require('../config/db');
const { getTablePrefix, tbl } = require('../config/tables');

function buildCreateTablesDdl(p) {
  return [
    `CREATE TABLE IF NOT EXISTS \`${p}areas\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`codigo\` VARCHAR(40) NOT NULL,
      \`nombre\` VARCHAR(120) NOT NULL,
      \`descripcion\` VARCHAR(255) DEFAULT NULL,
      \`requiere_aprobacion_default\` TINYINT(1) NOT NULL DEFAULT 0,
      \`activo\` TINYINT(1) NOT NULL DEFAULT 1,
      \`creado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`actualizado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_${p}areas_codigo\` (\`codigo\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${p}usuarios\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`email\` VARCHAR(160) NOT NULL,
      \`nombre\` VARCHAR(160) NOT NULL,
      \`area_id\` INT DEFAULT NULL,
      \`cargo\` VARCHAR(120) DEFAULT NULL,
      \`teams_user_id\` VARCHAR(160) DEFAULT NULL,
      \`activo\` TINYINT(1) NOT NULL DEFAULT 1,
      \`creado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`actualizado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_${p}usuarios_email\` (\`email\`),
      KEY \`idx_${p}usuarios_area\` (\`area_id\`),
      CONSTRAINT \`fk_${p}usuarios_area\` FOREIGN KEY (\`area_id\`) REFERENCES \`${p}areas\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${p}roles\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`codigo\` VARCHAR(40) NOT NULL,
      \`nombre\` VARCHAR(100) NOT NULL,
      \`descripcion\` VARCHAR(255) DEFAULT NULL,
      \`es_equipo_sistemas\` TINYINT(1) NOT NULL DEFAULT 0,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_${p}roles_codigo\` (\`codigo\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${p}usuario_roles\` (
      \`usuario_id\` INT NOT NULL,
      \`rol_id\` INT NOT NULL,
      \`creado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`usuario_id\`, \`rol_id\`),
      KEY \`idx_${p}ur_rol\` (\`rol_id\`),
      CONSTRAINT \`fk_${p}ur_usuario\` FOREIGN KEY (\`usuario_id\`) REFERENCES \`${p}usuarios\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}ur_rol\` FOREIGN KEY (\`rol_id\`) REFERENCES \`${p}roles\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${p}usuario_notificadores\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`usuario_id\` INT NOT NULL,
      \`notificado_usuario_id\` INT NOT NULL,
      \`area_id\` INT DEFAULT NULL,
      \`requiere_aprobacion\` TINYINT(1) NOT NULL DEFAULT 0,
      \`notificar_creacion\` TINYINT(1) NOT NULL DEFAULT 1,
      \`notificar_respuestas\` TINYINT(1) NOT NULL DEFAULT 1,
      \`activo\` TINYINT(1) NOT NULL DEFAULT 1,
      \`creado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_${p}usuario_notificador\` (\`usuario_id\`, \`notificado_usuario_id\`),
      CONSTRAINT \`fk_${p}un_usuario\` FOREIGN KEY (\`usuario_id\`) REFERENCES \`${p}usuarios\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}un_notificado\` FOREIGN KEY (\`notificado_usuario_id\`) REFERENCES \`${p}usuarios\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}un_area\` FOREIGN KEY (\`area_id\`) REFERENCES \`${p}areas\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${p}reglas_aprobacion\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`area_id\` INT DEFAULT NULL,
      \`usuario_id\` INT DEFAULT NULL,
      \`tipo_solicitud_id\` INT DEFAULT NULL,
      \`aprobador_usuario_id\` INT NOT NULL,
      \`requiere_aprobacion\` TINYINT(1) NOT NULL DEFAULT 1,
      \`orden_aprobacion\` INT NOT NULL DEFAULT 1,
      \`activo\` TINYINT(1) NOT NULL DEFAULT 1,
      \`creado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`actualizado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      CONSTRAINT \`fk_${p}ra_area\` FOREIGN KEY (\`area_id\`) REFERENCES \`${p}areas\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}ra_usuario\` FOREIGN KEY (\`usuario_id\`) REFERENCES \`${p}usuarios\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}ra_aprobador\` FOREIGN KEY (\`aprobador_usuario_id\`) REFERENCES \`${p}usuarios\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${p}workflows\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`codigo\` VARCHAR(40) NOT NULL,
      \`nombre\` VARCHAR(120) NOT NULL,
      \`descripcion\` VARCHAR(255) DEFAULT NULL,
      \`es_default\` TINYINT(1) NOT NULL DEFAULT 0,
      \`activo\` TINYINT(1) NOT NULL DEFAULT 1,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_${p}workflows_codigo\` (\`codigo\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${p}workflow_estados\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`workflow_id\` INT NOT NULL,
      \`codigo\` VARCHAR(40) NOT NULL,
      \`nombre\` VARCHAR(80) NOT NULL,
      \`tipo_estado\` ENUM('pendiente','en_curso','bloqueado','revision','completado','cancelado') NOT NULL DEFAULT 'pendiente',
      \`color_hex\` VARCHAR(16) NOT NULL DEFAULT '#64748b',
      \`orden\` INT NOT NULL DEFAULT 1,
      \`es_inicial\` TINYINT(1) NOT NULL DEFAULT 0,
      \`es_final\` TINYINT(1) NOT NULL DEFAULT 0,
      \`visible_en_kanban\` TINYINT(1) NOT NULL DEFAULT 1,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_${p}we_wf_codigo\` (\`workflow_id\`, \`codigo\`),
      CONSTRAINT \`fk_${p}we_workflow\` FOREIGN KEY (\`workflow_id\`) REFERENCES \`${p}workflows\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${p}workflow_transiciones\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`workflow_id\` INT NOT NULL,
      \`estado_origen_id\` INT NOT NULL,
      \`estado_destino_id\` INT NOT NULL,
      \`roles_permitidos_json\` JSON DEFAULT NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_${p}wt_origen_destino\` (\`workflow_id\`, \`estado_origen_id\`, \`estado_destino_id\`),
      CONSTRAINT \`fk_${p}wt_workflow\` FOREIGN KEY (\`workflow_id\`) REFERENCES \`${p}workflows\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}wt_origen\` FOREIGN KEY (\`estado_origen_id\`) REFERENCES \`${p}workflow_estados\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}wt_destino\` FOREIGN KEY (\`estado_destino_id\`) REFERENCES \`${p}workflow_estados\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${p}categorias_solicitud\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`codigo\` VARCHAR(40) NOT NULL,
      \`nombre\` VARCHAR(100) NOT NULL,
      \`grupo\` ENUM('soporte','proyecto','infraestructura','hardware','software') NOT NULL DEFAULT 'soporte',
      \`activo\` TINYINT(1) NOT NULL DEFAULT 1,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_${p}cat_codigo\` (\`codigo\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${p}tipos_solicitud\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`codigo\` VARCHAR(40) NOT NULL,
      \`nombre\` VARCHAR(120) NOT NULL,
      \`categoria\` ENUM('soporte','proyecto','infraestructura','hardware','software') NOT NULL DEFAULT 'soporte',
      \`descripcion\` VARCHAR(255) DEFAULT NULL,
      \`esquema_campos_json\` JSON NOT NULL,
      \`workflow_id\` INT NOT NULL,
      \`sla_horas_objetivo\` INT NOT NULL DEFAULT 24,
      \`requiere_aprobacion_default\` TINYINT(1) NOT NULL DEFAULT 0,
      \`activo\` TINYINT(1) NOT NULL DEFAULT 1,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_${p}ts_codigo\` (\`codigo\`),
      CONSTRAINT \`fk_${p}ts_workflow\` FOREIGN KEY (\`workflow_id\`) REFERENCES \`${p}workflows\` (\`id\`) ON DELETE RESTRICT ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${p}sprints\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`codigo\` VARCHAR(40) NOT NULL,
      \`nombre\` VARCHAR(120) NOT NULL,
      \`equipo_sistemas\` ENUM('software','hardware') NOT NULL DEFAULT 'software',
      \`objetivo_sprint\` TEXT DEFAULT NULL,
      \`fecha_inicio\` DATE NOT NULL,
      \`fecha_fin\` DATE NOT NULL,
      \`estado\` ENUM('planificado','activo','cerrado') NOT NULL DEFAULT 'planificado',
      \`creado_por_id\` INT DEFAULT NULL,
      \`creado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`actualizado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_${p}sprints_codigo\` (\`codigo\`),
      CONSTRAINT \`fk_${p}sprints_creador\` FOREIGN KEY (\`creado_por_id\`) REFERENCES \`${p}usuarios\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${p}objetivos\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`usuario_id\` INT DEFAULT NULL,
      \`equipo_sistemas\` ENUM('software','hardware') NOT NULL DEFAULT 'software',
      \`anio\` SMALLINT DEFAULT NULL,
      \`mes\` TINYINT DEFAULT NULL,
      \`fecha_inicio\` DATE NOT NULL,
      \`fecha_fin\` DATE DEFAULT NULL,
      \`titulo\` VARCHAR(180) NOT NULL,
      \`descripcion\` TEXT DEFAULT NULL,
      \`peso_porcentaje\` TINYINT UNSIGNED NOT NULL DEFAULT 25,
      \`estado\` VARCHAR(60) NOT NULL DEFAULT 'Pendiente',
      \`progreso_porcentaje\` TINYINT UNSIGNED NOT NULL DEFAULT 0,
      \`creado_por_id\` INT DEFAULT NULL,
      \`creado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`actualizado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_${p}obj_usuario_periodo\` (\`usuario_id\`, \`anio\`, \`mes\`),
      KEY \`idx_${p}obj_fechas\` (\`fecha_inicio\`, \`fecha_fin\`),
      CONSTRAINT \`chk_${p}obj_progreso\` CHECK (\`progreso_porcentaje\` BETWEEN 0 AND 100),
      CONSTRAINT \`fk_${p}obj_usuario\` FOREIGN KEY (\`usuario_id\`) REFERENCES \`${p}usuarios\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}obj_creador\` FOREIGN KEY (\`creado_por_id\`) REFERENCES \`${p}usuarios\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${p}objetivo_propietarios\` (
      \`objetivo_id\` INT NOT NULL,
      \`usuario_id\` INT NOT NULL,
      \`creado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`objetivo_id\`, \`usuario_id\`),
      CONSTRAINT \`fk_${p}op_objetivo\` FOREIGN KEY (\`objetivo_id\`) REFERENCES \`${p}objetivos\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}op_usuario\` FOREIGN KEY (\`usuario_id\`) REFERENCES \`${p}usuarios\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${p}objetivo_novedades\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`objetivo_id\` INT NOT NULL,
      \`autor_id\` INT NOT NULL,
      \`contenido\` MEDIUMTEXT NOT NULL,
      \`progreso_porcentaje\` TINYINT UNSIGNED DEFAULT NULL,
      \`estado_objetivo\` VARCHAR(60) DEFAULT NULL,
      \`creado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_${p}objnov_obj_fecha\` (\`objetivo_id\`, \`creado_en\`),
      CONSTRAINT \`fk_${p}objnov_objetivo\` FOREIGN KEY (\`objetivo_id\`) REFERENCES \`${p}objetivos\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}objnov_autor\` FOREIGN KEY (\`autor_id\`) REFERENCES \`${p}usuarios\` (\`id\`) ON DELETE RESTRICT ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${p}solicitudes\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`codigo\` VARCHAR(32) NOT NULL,
      \`equipo_sistemas\` ENUM('software','hardware') NOT NULL DEFAULT 'software',
      \`nivel_jerarquia\` ENUM('solicitud','epica','tarea','subtarea') NOT NULL DEFAULT 'solicitud',
      \`padre_id\` INT DEFAULT NULL,
      \`epica_id\` INT DEFAULT NULL,
      \`tipo_solicitud_id\` INT NOT NULL,
      \`categoria_id\` INT DEFAULT NULL,
      \`area_id\` INT DEFAULT NULL,
      \`solicitante_id\` INT NOT NULL,
      \`asignado_a_id\` INT DEFAULT NULL,
      \`creado_por_id\` INT NOT NULL,
      \`sprint_id\` INT DEFAULT NULL,
      \`objetivo_id\` INT DEFAULT NULL,
      \`workflow_id\` INT NOT NULL,
      \`estado_id\` INT NOT NULL,
      \`orden_kanban\` INT NOT NULL DEFAULT 0,
      \`orden_backlog\` INT NOT NULL DEFAULT 0,
      \`titulo\` VARCHAR(255) NOT NULL,
      \`descripcion\` MEDIUMTEXT NOT NULL,
      \`datos_dinamicos_json\` JSON DEFAULT NULL,
      \`prioridad_usuario\` ENUM('baja','media','alta','critica') NOT NULL DEFAULT 'media',
      \`prioridad_sistemas\` ENUM('baja','media','alta','critica') DEFAULT NULL,
      \`justificacion_prioridad\` TEXT DEFAULT NULL,
      \`requiere_aprobacion\` TINYINT(1) NOT NULL DEFAULT 0,
      \`estado_aprobacion\` ENUM('no_requerida','pendiente','aprobada','rechazada') NOT NULL DEFAULT 'no_requerida',
      \`aprobado_por_id\` INT DEFAULT NULL,
      \`fecha_aprobacion\` DATETIME DEFAULT NULL,
      \`comentario_aprobacion\` VARCHAR(500) DEFAULT NULL,
      \`fecha_necesidad\` DATE DEFAULT NULL,
      \`fecha_limite_sla\` DATETIME DEFAULT NULL,
      \`estimacion_horas\` DECIMAL(6,1) DEFAULT NULL,
      \`horas_registradas\` DECIMAL(6,1) NOT NULL DEFAULT 0.0,
      \`solucion_propuesta\` MEDIUMTEXT DEFAULT NULL,
      \`resumen_estado\` TEXT DEFAULT NULL,
      \`clonada_desde_id\` INT DEFAULT NULL,
      \`creado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`actualizado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      \`cerrado_en\` DATETIME DEFAULT NULL,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_${p}solicitudes_codigo\` (\`codigo\`),
      KEY \`idx_${p}sol_estado\` (\`estado_id\`),
      KEY \`idx_${p}sol_sprint\` (\`sprint_id\`),
      KEY \`idx_${p}sol_area\` (\`area_id\`),
      CONSTRAINT \`fk_${p}sol_padre\` FOREIGN KEY (\`padre_id\`) REFERENCES \`${p}solicitudes\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}sol_epica\` FOREIGN KEY (\`epica_id\`) REFERENCES \`${p}solicitudes\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}sol_clonada\` FOREIGN KEY (\`clonada_desde_id\`) REFERENCES \`${p}solicitudes\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}sol_tipo\` FOREIGN KEY (\`tipo_solicitud_id\`) REFERENCES \`${p}tipos_solicitud\` (\`id\`) ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}sol_categoria\` FOREIGN KEY (\`categoria_id\`) REFERENCES \`${p}categorias_solicitud\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}sol_area\` FOREIGN KEY (\`area_id\`) REFERENCES \`${p}areas\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}sol_solicitante\` FOREIGN KEY (\`solicitante_id\`) REFERENCES \`${p}usuarios\` (\`id\`) ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}sol_asignado\` FOREIGN KEY (\`asignado_a_id\`) REFERENCES \`${p}usuarios\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}sol_creador\` FOREIGN KEY (\`creado_por_id\`) REFERENCES \`${p}usuarios\` (\`id\`) ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}sol_aprobador\` FOREIGN KEY (\`aprobado_por_id\`) REFERENCES \`${p}usuarios\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}sol_sprint\` FOREIGN KEY (\`sprint_id\`) REFERENCES \`${p}sprints\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}sol_objetivo\` FOREIGN KEY (\`objetivo_id\`) REFERENCES \`${p}objetivos\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}sol_workflow\` FOREIGN KEY (\`workflow_id\`) REFERENCES \`${p}workflows\` (\`id\`) ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}sol_estado\` FOREIGN KEY (\`estado_id\`) REFERENCES \`${p}workflow_estados\` (\`id\`) ON DELETE RESTRICT ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${p}objetivo_solicitudes\` (
      \`objetivo_id\` INT NOT NULL,
      \`solicitud_id\` INT NOT NULL,
      \`creado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`objetivo_id\`, \`solicitud_id\`),
      CONSTRAINT \`fk_${p}os_objetivo\` FOREIGN KEY (\`objetivo_id\`) REFERENCES \`${p}objetivos\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}os_solicitud\` FOREIGN KEY (\`solicitud_id\`) REFERENCES \`${p}solicitudes\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${p}solicitud_relaciones\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`solicitud_origen_id\` INT NOT NULL,
      \`solicitud_destino_id\` INT NOT NULL,
      \`tipo_relacion\` ENUM('bloquea','es_bloqueada_por','depende_de','relacionada_con','duplica','clonada_de') NOT NULL,
      \`creado_por_id\` INT DEFAULT NULL,
      \`creado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_${p}sr_unica\` (\`solicitud_origen_id\`, \`solicitud_destino_id\`, \`tipo_relacion\`),
      CONSTRAINT \`fk_${p}sr_origen\` FOREIGN KEY (\`solicitud_origen_id\`) REFERENCES \`${p}solicitudes\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}sr_destino\` FOREIGN KEY (\`solicitud_destino_id\`) REFERENCES \`${p}solicitudes\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}sr_creador\` FOREIGN KEY (\`creado_por_id\`) REFERENCES \`${p}usuarios\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${p}solicitud_seguidores\` (
      \`solicitud_id\` INT NOT NULL,
      \`usuario_id\` INT NOT NULL,
      \`motivo\` ENUM('notificador_automatico','aprobador','manual','creador') NOT NULL DEFAULT 'manual',
      \`creado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`solicitud_id\`, \`usuario_id\`),
      CONSTRAINT \`fk_${p}ss_solicitud\` FOREIGN KEY (\`solicitud_id\`) REFERENCES \`${p}solicitudes\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}ss_usuario\` FOREIGN KEY (\`usuario_id\`) REFERENCES \`${p}usuarios\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${p}novedades\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`solicitud_id\` INT NOT NULL,
      \`tipo_novedad\` ENUM('mensaje_usuario','respuesta_sistemas','nota_interna','avance','cambio_estado','aprobacion','sistema') NOT NULL,
      \`visibilidad\` ENUM('publica','interna') NOT NULL DEFAULT 'publica',
      \`autor_id\` INT NOT NULL,
      \`contenido\` MEDIUMTEXT NOT NULL,
      \`horas_hombre\` DECIMAL(5,1) NOT NULL DEFAULT 0.0,
      \`url_referencia\` VARCHAR(1024) DEFAULT NULL,
      \`notificar_email\` TINYINT(1) NOT NULL DEFAULT 0,
      \`email_enviado_en\` DATETIME DEFAULT NULL,
      \`teams_enviado_en\` DATETIME DEFAULT NULL,
      \`creado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`actualizado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_${p}nov_solicitud_fecha\` (\`solicitud_id\`, \`creado_en\`),
      CONSTRAINT \`fk_${p}nov_solicitud\` FOREIGN KEY (\`solicitud_id\`) REFERENCES \`${p}solicitudes\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}nov_autor\` FOREIGN KEY (\`autor_id\`) REFERENCES \`${p}usuarios\` (\`id\`) ON DELETE RESTRICT ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${p}adjuntos\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`solicitud_id\` INT NOT NULL,
      \`novedad_id\` INT DEFAULT NULL,
      \`es_inline\` TINYINT(1) NOT NULL DEFAULT 0,
      \`nombre_original\` VARCHAR(255) NOT NULL,
      \`nombre_almacenado\` VARCHAR(255) NOT NULL,
      \`mime_type\` VARCHAR(120) NOT NULL,
      \`extension\` VARCHAR(20) NOT NULL,
      \`tamano_bytes\` INT UNSIGNED NOT NULL,
      \`sha256_hash\` CHAR(64) NOT NULL,
      \`storage_driver\` ENUM('sharepoint','local','db') NOT NULL DEFAULT 'sharepoint',
      \`storage_path\` VARCHAR(512) DEFAULT NULL,
      \`remote_url\` VARCHAR(1024) DEFAULT NULL,
      \`remote_path\` VARCHAR(512) DEFAULT NULL,
      \`contenido_blob\` LONGBLOB DEFAULT NULL,
      \`subido_por_id\` INT NOT NULL,
      \`creado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_${p}adj_solicitud\` (\`solicitud_id\`),
      CONSTRAINT \`fk_${p}adj_solicitud\` FOREIGN KEY (\`solicitud_id\`) REFERENCES \`${p}solicitudes\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}adj_novedad\` FOREIGN KEY (\`novedad_id\`) REFERENCES \`${p}novedades\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}adj_subidor\` FOREIGN KEY (\`subido_por_id\`) REFERENCES \`${p}usuarios\` (\`id\`) ON DELETE RESTRICT ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${p}upload_chunks\` (
      \`upload_id\` VARCHAR(64) NOT NULL,
      \`solicitud_id\` INT NOT NULL,
      \`usuario_id\` INT NOT NULL,
      \`chunk_index\` INT NOT NULL,
      \`total_chunks\` INT NOT NULL,
      \`contenido\` MEDIUMBLOB NOT NULL,
      \`creado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`upload_id\`, \`chunk_index\`),
      KEY \`idx_${p}uc_solicitud\` (\`solicitud_id\`),
      KEY \`idx_${p}uc_creado\` (\`creado_en\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${p}configuraciones\` (
      \`clave\` VARCHAR(80) NOT NULL,
      \`categoria\` ENUM('general','sla','adjuntos','notificaciones','informes','teams','seguridad') NOT NULL DEFAULT 'general',
      \`valor_json\` JSON NOT NULL,
      \`descripcion\` VARCHAR(255) DEFAULT NULL,
      \`es_sensible\` TINYINT(1) NOT NULL DEFAULT 0,
      \`actualizado_por_id\` INT DEFAULT NULL,
      \`actualizado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`clave\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${p}notificaciones_log\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`canal\` ENUM('email','teams','push') NOT NULL,
      \`destinatarios\` TEXT NOT NULL,
      \`asunto\` VARCHAR(255) NOT NULL,
      \`solicitud_id\` INT DEFAULT NULL,
      \`novedad_id\` INT DEFAULT NULL,
      \`estado\` ENUM('enviado','omitido','error') NOT NULL DEFAULT 'enviado',
      \`detalle_error\` TEXT DEFAULT NULL,
      \`creado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_${p}nl_fecha\` (\`creado_en\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${p}push_subscriptions\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`email\` VARCHAR(160) NOT NULL,
      \`subscription\` JSON NOT NULL,
      \`creado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_${p}ps_email\` (\`email\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${p}epica_cierre_pendiente\` (
      \`epica_id\` INT NOT NULL,
      \`workflow_id\` INT NOT NULL,
      \`actualizado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`epica_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`${p}auditoria\` (
      \`id\` BIGINT NOT NULL AUTO_INCREMENT,
      \`tabla_nombre\` VARCHAR(64) NOT NULL,
      \`registro_id\` VARCHAR(64) NOT NULL,
      \`operacion\` ENUM('INSERT','UPDATE','DELETE') NOT NULL,
      \`usuario_actor\` VARCHAR(160) DEFAULT NULL,
      \`datos_anteriores_json\` JSON DEFAULT NULL,
      \`datos_nuevos_json\` JSON DEFAULT NULL,
      \`creado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_${p}aud_tabla_fecha\` (\`tabla_nombre\`, \`creado_en\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
  ];
}

function buildTriggers(p) {
  return [
    {
      drop: `DROP TRIGGER IF EXISTS \`trg_${p}solicitudes_after_insert\``,
      create: `CREATE TRIGGER \`trg_${p}solicitudes_after_insert\` AFTER INSERT ON \`${p}solicitudes\` FOR EACH ROW BEGIN
        INSERT INTO \`${p}auditoria\` (tabla_nombre, registro_id, operacion, usuario_actor, datos_nuevos_json)
        VALUES ('${p}solicitudes', CAST(NEW.id AS CHAR), 'INSERT', COALESCE(@app_current_user, CURRENT_USER()),
          JSON_OBJECT('codigo', NEW.codigo, 'nivel_jerarquia', NEW.nivel_jerarquia, 'titulo', NEW.titulo, 'estado_id', NEW.estado_id, 'prioridad_usuario', NEW.prioridad_usuario, 'prioridad_sistemas', NEW.prioridad_sistemas));
      END`
    },
    {
      drop: `DROP TRIGGER IF EXISTS \`trg_${p}solicitudes_after_update\``,
      create: `CREATE TRIGGER \`trg_${p}solicitudes_after_update\` AFTER UPDATE ON \`${p}solicitudes\` FOR EACH ROW BEGIN
        INSERT INTO \`${p}auditoria\` (tabla_nombre, registro_id, operacion, usuario_actor, datos_anteriores_json, datos_nuevos_json)
        VALUES ('${p}solicitudes', CAST(NEW.id AS CHAR), 'UPDATE', COALESCE(@app_current_user, CURRENT_USER()),
          JSON_OBJECT('estado_id', OLD.estado_id, 'prioridad_sistemas', OLD.prioridad_sistemas, 'estado_aprobacion', OLD.estado_aprobacion, 'asignado_a_id', OLD.asignado_a_id, 'sprint_id', OLD.sprint_id),
          JSON_OBJECT('estado_id', NEW.estado_id, 'prioridad_sistemas', NEW.prioridad_sistemas, 'estado_aprobacion', NEW.estado_aprobacion, 'asignado_a_id', NEW.asignado_a_id, 'sprint_id', NEW.sprint_id));
      END`
    },
    {
      drop: `DROP TRIGGER IF EXISTS \`trg_${p}solicitudes_after_delete\``,
      create: `CREATE TRIGGER \`trg_${p}solicitudes_after_delete\` AFTER DELETE ON \`${p}solicitudes\` FOR EACH ROW BEGIN
        INSERT INTO \`${p}auditoria\` (tabla_nombre, registro_id, operacion, usuario_actor, datos_anteriores_json)
        VALUES ('${p}solicitudes', CAST(OLD.id AS CHAR), 'DELETE', COALESCE(@app_current_user, CURRENT_USER()),
          JSON_OBJECT('codigo', OLD.codigo, 'nivel_jerarquia', OLD.nivel_jerarquia, 'titulo', OLD.titulo, 'padre_id', OLD.padre_id, 'epica_id', OLD.epica_id, 'equipo_sistemas', OLD.equipo_sistemas));
      END`
    },
    {
      drop: `DROP TRIGGER IF EXISTS \`trg_${p}solicitudes_epica_autoclose_upd\``,
      create: `CREATE TRIGGER \`trg_${p}solicitudes_epica_autoclose_upd\` AFTER UPDATE ON \`${p}solicitudes\` FOR EACH ROW BEGIN
        DECLARE v_total INT DEFAULT 0;
        DECLARE v_abiertas INT DEFAULT 0;
        DECLARE v_old_total INT DEFAULT 0;
        DECLARE v_old_abiertas INT DEFAULT 0;

        IF NEW.nivel_jerarquia = 'tarea' AND NEW.epica_id IS NOT NULL THEN
          SELECT COUNT(*), SUM(CASE WHEN we.es_final = 0 THEN 1 ELSE 0 END)
            INTO v_total, v_abiertas
            FROM \`${p}solicitudes\` s
            INNER JOIN \`${p}workflow_estados\` we ON we.id = s.estado_id
           WHERE s.nivel_jerarquia = 'tarea' AND s.epica_id = NEW.epica_id;

          IF v_total > 0 AND COALESCE(v_abiertas, 0) = 0 THEN
            INSERT INTO \`${p}epica_cierre_pendiente\` (epica_id, workflow_id)
            VALUES (NEW.epica_id, NEW.workflow_id)
            ON DUPLICATE KEY UPDATE actualizado_en = CURRENT_TIMESTAMP;
          ELSE
            DELETE FROM \`${p}epica_cierre_pendiente\` WHERE epica_id = NEW.epica_id;
          END IF;
        END IF;

        IF OLD.nivel_jerarquia = 'tarea' AND OLD.epica_id IS NOT NULL AND (NEW.epica_id IS NULL OR OLD.epica_id <> NEW.epica_id) THEN
          SELECT COUNT(*), SUM(CASE WHEN we.es_final = 0 THEN 1 ELSE 0 END)
            INTO v_old_total, v_old_abiertas
            FROM \`${p}solicitudes\` s
            INNER JOIN \`${p}workflow_estados\` we ON we.id = s.estado_id
           WHERE s.nivel_jerarquia = 'tarea' AND s.epica_id = OLD.epica_id;

          IF v_old_total > 0 AND COALESCE(v_old_abiertas, 0) = 0 THEN
            INSERT INTO \`${p}epica_cierre_pendiente\` (epica_id, workflow_id)
            VALUES (OLD.epica_id, OLD.workflow_id)
            ON DUPLICATE KEY UPDATE actualizado_en = CURRENT_TIMESTAMP;
          END IF;
        END IF;
      END`
    },
    {
      drop: `DROP TRIGGER IF EXISTS \`trg_${p}solicitudes_epica_autoclose_del\``,
      create: `CREATE TRIGGER \`trg_${p}solicitudes_epica_autoclose_del\` AFTER DELETE ON \`${p}solicitudes\` FOR EACH ROW BEGIN
        DECLARE v_total INT DEFAULT 0;
        DECLARE v_abiertas INT DEFAULT 0;

        IF OLD.nivel_jerarquia = 'tarea' AND OLD.epica_id IS NOT NULL THEN
          SELECT COUNT(*), SUM(CASE WHEN we.es_final = 0 THEN 1 ELSE 0 END)
            INTO v_total, v_abiertas
            FROM \`${p}solicitudes\` s
            INNER JOIN \`${p}workflow_estados\` we ON we.id = s.estado_id
           WHERE s.nivel_jerarquia = 'tarea' AND s.epica_id = OLD.epica_id;

          IF v_total > 0 AND COALESCE(v_abiertas, 0) = 0 THEN
            INSERT INTO \`${p}epica_cierre_pendiente\` (epica_id, workflow_id)
            VALUES (OLD.epica_id, OLD.workflow_id)
            ON DUPLICATE KEY UPDATE actualizado_en = CURRENT_TIMESTAMP;
          END IF;
        END IF;
      END`
    },
    {
      drop: `DROP TRIGGER IF EXISTS \`trg_${p}novedades_after_insert\``,
      create: `CREATE TRIGGER \`trg_${p}novedades_after_insert\` AFTER INSERT ON \`${p}novedades\` FOR EACH ROW BEGIN
        INSERT INTO \`${p}auditoria\` (tabla_nombre, registro_id, operacion, usuario_actor, datos_nuevos_json)
        VALUES ('${p}novedades', CAST(NEW.id AS CHAR), 'INSERT', COALESCE(@app_current_user, CURRENT_USER()),
          JSON_OBJECT('solicitud_id', NEW.solicitud_id, 'tipo_novedad', NEW.tipo_novedad, 'visibilidad', NEW.visibilidad, 'horas_hombre', NEW.horas_hombre));
      END`
    },
    {
      drop: `DROP TRIGGER IF EXISTS \`trg_${p}novedades_after_update\``,
      create: `CREATE TRIGGER \`trg_${p}novedades_after_update\` AFTER UPDATE ON \`${p}novedades\` FOR EACH ROW BEGIN
        IF OLD.contenido <> NEW.contenido THEN
          INSERT INTO \`${p}auditoria\` (tabla_nombre, registro_id, operacion, usuario_actor, datos_anteriores_json, datos_nuevos_json)
          VALUES ('${p}novedades', CAST(NEW.id AS CHAR), 'UPDATE', COALESCE(@app_current_user, CURRENT_USER()),
            JSON_OBJECT('solicitud_id', OLD.solicitud_id, 'contenido', OLD.contenido),
            JSON_OBJECT('solicitud_id', NEW.solicitud_id, 'contenido', NEW.contenido));
        END IF;
      END`
    },
    {
      drop: `DROP TRIGGER IF EXISTS \`trg_${p}objetivos_after_insert\``,
      create: `CREATE TRIGGER \`trg_${p}objetivos_after_insert\` AFTER INSERT ON \`${p}objetivos\` FOR EACH ROW BEGIN
        INSERT INTO \`${p}auditoria\` (tabla_nombre, registro_id, operacion, usuario_actor, datos_nuevos_json)
        VALUES ('${p}objetivos', CAST(NEW.id AS CHAR), 'INSERT', COALESCE(@app_current_user, CURRENT_USER()),
          JSON_OBJECT('usuario_id', NEW.usuario_id, 'fecha_inicio', NEW.fecha_inicio, 'fecha_fin', NEW.fecha_fin, 'estado', NEW.estado, 'titulo', NEW.titulo));
      END`
    },
    {
      drop: `DROP TRIGGER IF EXISTS \`trg_${p}objetivos_after_update\``,
      create: `CREATE TRIGGER \`trg_${p}objetivos_after_update\` AFTER UPDATE ON \`${p}objetivos\` FOR EACH ROW BEGIN
        INSERT INTO \`${p}auditoria\` (tabla_nombre, registro_id, operacion, usuario_actor, datos_anteriores_json, datos_nuevos_json)
        VALUES ('${p}objetivos', CAST(NEW.id AS CHAR), 'UPDATE', COALESCE(@app_current_user, CURRENT_USER()),
          JSON_OBJECT('estado', OLD.estado, 'progreso_porcentaje', OLD.progreso_porcentaje),
          JSON_OBJECT('estado', NEW.estado, 'progreso_porcentaje', NEW.progreso_porcentaje));
      END`
    },
    {
      drop: `DROP TRIGGER IF EXISTS \`trg_${p}configuraciones_after_update\``,
      create: `CREATE TRIGGER \`trg_${p}configuraciones_after_update\` AFTER UPDATE ON \`${p}configuraciones\` FOR EACH ROW BEGIN
        INSERT INTO \`${p}auditoria\` (tabla_nombre, registro_id, operacion, usuario_actor, datos_anteriores_json, datos_nuevos_json)
        VALUES ('${p}configuraciones', OLD.clave, 'UPDATE', COALESCE(@app_current_user, CURRENT_USER()),
          JSON_OBJECT('valor_json', OLD.valor_json), JSON_OBJECT('valor_json', NEW.valor_json));
      END`
    }
  ];
}

async function seedMasters(conn) {
  const areas = [
    ['SISTEMAS', 'Sistemas y Tecnología', 'Desarrollo, soporte, infraestructura y proyectos IT', 0],
    ['PRODUCCION', 'Producción y Planta', 'Operaciones industriales y líneas de elaboración', 1],
    ['ADMINISTRACION', 'Administración y Finanzas', 'Contabilidad, pagos, tesorería y facturación', 1],
    ['COMERCIAL', 'Comercial y Ventas', 'Preventa, facturación comercial y distribución', 0],
    ['LOGISTICA', 'Logística y Depósito', 'Control de stock, despachos y transporte', 1]
  ];
  for (const [cod, nom, desc, req] of areas) {
    await conn.query(
      `INSERT IGNORE INTO ${tbl('areas')} (codigo, nombre, descripcion, requiere_aprobacion_default) VALUES (?, ?, ?, ?)`,
      [cod, nom, desc, req]
    );
  }

  const roles = [
    ['solicitante', 'Solicitante', 'Usuario externo a Sistemas: crea y sigue sus solicitudes', 0],
    ['responsable', 'Responsable', 'Superior externo a Sistemas: aprueba y sigue solicitudes de su área/equipo', 0],
    ['hardware', 'Hardware, Redes e Infraestructura', 'Equipo Técnico de Sistemas: infraestructura, redes, equipamiento y soporte', 1],
    ['software', 'Software y Consultoría', 'Equipo de Desarrollo de Sistemas: desarrollos, ERP, automatizaciones y consultoría', 1],
    ['gerencia', 'Gerencia', 'Externo a Sistemas: lectura integral de equipos, informes y aprobación global', 0],
    ['sysadmin', 'Sysadmin', 'Control total del sistema (exclusivo de Software y Consultoría)', 1]
  ];
  for (const [cod, nom, desc, sis] of roles) {
    await conn.query(
      `INSERT INTO ${tbl('roles')} (codigo, nombre, descripcion, es_equipo_sistemas) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE nombre = VALUES(nombre), descripcion = VALUES(descripcion), es_equipo_sistemas = VALUES(es_equipo_sistemas)`,
      [cod, nom, desc, sis]
    );
  }

  await conn.query(
    `INSERT IGNORE INTO ${tbl('workflows')} (id, codigo, nombre, descripcion, es_default) VALUES (1, 'WF_ESTANDAR', 'Workflow Estándar Sistemas', 'Flujo ágil para soporte, requerimientos y tareas de proyecto', 1)`
  );

  const estados = [
    [1, 1, 'NUEVA', 'Nueva', 'pendiente', '#64748b', 1, 1, 0, 1],
    [2, 1, 'PEND_APROBACION', 'Pend. Aprobación', 'pendiente', '#f59e0b', 2, 0, 0, 1],
    [3, 1, 'ANALISIS', 'En Análisis', 'en_curso', '#0284c7', 3, 0, 0, 1],
    [4, 1, 'EN_PROGRESO', 'En Progreso', 'en_curso', '#2563eb', 4, 0, 0, 1],
    [5, 1, 'BLOQUEADA', 'Bloqueada', 'bloqueado', '#e40521', 5, 0, 0, 1],
    [6, 1, 'REVISION', 'En Revisión / UAT', 'revision', '#7c3aed', 6, 0, 0, 1],
    [7, 1, 'RESUELTA', 'Resuelta / Cerrada', 'completado', '#10b981', 7, 0, 1, 1],
    [8, 1, 'RECHAZADA', 'Rechazada / Cancelada', 'cancelado', '#ef4444', 8, 0, 1, 0]
  ];
  for (const row of estados) {
    await conn.query(
      `INSERT IGNORE INTO ${tbl('workflow_estados')} (id, workflow_id, codigo, nombre, tipo_estado, color_hex, orden, es_inicial, es_final, visible_en_kanban) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      row
    );
  }

  const transiciones = [
    [1, 1, 2], [1, 1, 3], [1, 1, 4], [1, 1, 8],
    [1, 2, 3], [1, 2, 8],
    [1, 3, 4], [1, 3, 5], [1, 3, 8],
    [1, 4, 5], [1, 4, 6], [1, 4, 7],
    [1, 5, 3], [1, 5, 4],
    [1, 6, 4], [1, 6, 7],
    [1, 7, 4]
  ];
  for (const [wf, org, dst] of transiciones) {
    await conn.query(
      `INSERT IGNORE INTO ${tbl('workflow_transiciones')} (workflow_id, estado_origen_id, estado_destino_id) VALUES (?, ?, ?)`,
      [wf, org, dst]
    );
  }

  const categorias = [
    [1, 'SOPORTE_SW', 'Soporte sobre Sistemas Existentes', 'software'],
    [2, 'SOPORTE_HW', 'Mantenimiento y Reparación de Hardware', 'hardware'],
    [3, 'INFRA_RED', 'Infraestructura, Redes y Accesos', 'infraestructura'],
    [4, 'PROYECTO_NUEVO', 'Nuevos Proyectos y Mejoras Evolutivas', 'proyecto']
  ];
  for (const row of categorias) {
    await conn.query(
      `INSERT IGNORE INTO ${tbl('categorias_solicitud')} (id, codigo, nombre, grupo) VALUES (?, ?, ?, ?)`,
      row
    );
  }

  const tipos = [
    [1, 'SOPORTE_SOFTWARE', 'Soporte de Software / ERP', 'software', 'Incidencias o consultas sobre sistemas existentes', JSON.stringify([
      { key: 'sistema_afectado', label: 'Sistema / Aplicación afectada', type: 'select', required: true, options: ['ERP Finnegans', 'DY Shigma', 'DY Comex', 'Control Ingresos/Egresos', 'Office 365 / Email', 'Otro'] },
      { key: 'modulo_pantalla', label: 'Módulo o pantalla', type: 'text', required: false, placeholder: 'Ej: Facturación / Remitos' },
      { key: 'usuarios_impactados', label: 'Cantidad de usuarios impactados', type: 'select', required: true, options: ['Solo yo', 'Mi sector', 'Toda la empresa'] },
      { key: 'pasos_reproducir', label: 'Pasos para reproducir el problema', type: 'textarea', required: false, placeholder: 'Describí qué estabas haciendo cuando ocurrió' }
    ]), 1, 16, 0],
    [2, 'SOPORTE_HARDWARE', 'Soporte y Mantenimiento de Hardware', 'hardware', 'Fallas, mantenimiento o reemplazo de equipamiento físico', JSON.stringify([
      { key: 'tipo_equipo', label: 'Tipo de equipo', type: 'select', required: true, options: ['Notebook / PC', 'Impresora / Etiquetadora', 'Colector / Lector código barras', 'Teléfono IP / Celular', 'Balanza / Periférico planta'] },
      { key: 'codigo_inventario', label: 'Nro. de inventario / serie', type: 'text', required: false, placeholder: 'Ej: DY-PC-042' },
      { key: 'ubicacion_fisica', label: 'Ubicación física', type: 'text', required: true, placeholder: 'Ej: Planta - Sector Empaque' },
      { key: 'equipo_operativo', label: '¿El equipo sigue operativo?', type: 'select', required: true, options: ['No, totalmente detenido', 'Funciona con fallas', 'Sí, preventivo'] }
    ]), 1, 24, 0],
    [3, 'INFRAESTRUCTURA', 'Infraestructura, Redes y Accesos', 'infraestructura', 'Alta/baja de usuarios, VPN, permisos, Wi-Fi o servidores', JSON.stringify([
      { key: 'tipo_requerimiento', label: 'Tipo de gestión', type: 'select', required: true, options: ['Nuevo acceso / usuario', 'Permiso carpeta / SharePoint', 'VPN / Acceso remoto', 'Wi-Fi / Conectividad', 'Otro infraestructura'] },
      { key: 'usuario_beneficiario', label: 'Usuario o puesto beneficiario', type: 'text', required: true, placeholder: 'Nombre completo o email' },
      { key: 'alcance_temporal', label: '¿Es acceso permanente o temporal?', type: 'select', required: true, options: ['Permanente', 'Temporal'] }
    ]), 1, 24, 1],
    [4, 'NUEVO_PROYECTO', 'Nuevo Proyecto o Mejora Evolutiva', 'proyecto', 'Requerimiento de nuevo desarrollo, automatización o integración', JSON.stringify([
      { key: 'objetivo_negocio', label: 'Objetivo de negocio esperado', type: 'textarea', required: true, placeholder: '¿Qué problema resuelve o qué ahorro genera?' },
      { key: 'impacto_estimado', label: 'Impacto en el negocio', type: 'select', required: true, options: ['Alto - Estratégico / Regulatorio', 'Medio - Eficiencia operativa', 'Bajo - Mejora visual / menor'] },
      { key: 'frecuencia_uso', label: 'Frecuencia de uso esperada', type: 'select', required: false, options: ['Diaria', 'Semanal', 'Mensual', 'Eventual'] }
    ]), 1, 120, 1],
    [5, 'EPICA', 'Épica de Proyecto', 'proyecto', 'Iniciativa mayor que agrupa múltiples tareas', JSON.stringify([
      { key: 'sponsor_area', label: 'Sponsor / Líder de negocio', type: 'text', required: false, placeholder: 'Responsable del área' },
      { key: 'hito_clave', label: 'Hito clave / Entregable', type: 'text', required: false, placeholder: 'Ej: Salida a producción Fase 1' }
    ]), 1, 240, 0],
    [6, 'TAREA', 'Tarea Técnica / Operativa', 'proyecto', 'Unidad de trabajo ejecutable en Sprint o Kanban', JSON.stringify([
      { key: 'componente', label: 'Componente / Repositorio', type: 'text', required: false, placeholder: 'Ej: Backend API / Frontend React' }
    ]), 1, 48, 0],
    [7, 'SUBTAREA', 'Subtarea', 'proyecto', 'Desglose puntual dentro de una tarea o solicitud', JSON.stringify([]), 1, 24, 0]
  ];
  for (const row of tipos) {
    await conn.query(
      `INSERT IGNORE INTO ${tbl('tipos_solicitud')} (id, codigo, nombre, categoria, descripcion, esquema_campos_json, workflow_id, sla_horas_objetivo, requiere_aprobacion_default) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      row
    );
  }

  const configs = [
    ['general.nombre_sistema', 'general', JSON.stringify({ valor: 'DY Planner' }), 'Nombre visible del portal'],
    ['general.auto_asignar_codigo_prefijo', 'general', JSON.stringify({ valor: 'DY' }), 'Prefijo para códigos de solicitud'],
    ['sla.horas_por_prioridad', 'sla', JSON.stringify({ critica: 4, alta: 16, media: 48, baja: 96 }), 'Horas SLA por prioridad Sistemas'],
    ['adjuntos.extensiones_permitidas', 'adjuntos', JSON.stringify(['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.txt', '.csv', '.xlsx', '.xls', '.docx', '.doc', '.pptx', '.zip', '.log']), 'Extensiones permitidas'],
    ['adjuntos.extensiones_bloqueadas', 'adjuntos', JSON.stringify(['.exe', '.bat', '.cmd', '.msi', '.ps1', '.vbs', '.js', '.mjs', '.cjs', '.sh', '.dll', '.scr', '.jar', '.hta', '.com', '.pif', '.reg']), 'Extensiones bloqueadas por seguridad'],
    ['adjuntos.tamano_max_mb', 'adjuntos', JSON.stringify({ valor: 10 }), 'Tamaño máximo por archivo en MB'],
    ['notificaciones.email_al_responder', 'notificaciones', JSON.stringify({ habilitado: true, copiar_lideres: true }), 'Enviar email al responder solicitud'],
    ['notificaciones.teams_al_crear', 'teams', JSON.stringify({ habilitado: true }), 'Enviar tarjeta Teams al crear solicitudes críticas o aprobaciones'],
    ['notificaciones.teams_al_responder', 'teams', JSON.stringify({ habilitado: true }), 'Enviar tarjeta Teams ante respuestas de Sistemas'],
    ['informes.emails_destinatarios_periodicos', 'informes', JSON.stringify(['gabrielt@donyeyo.com.ar', 'sistemas@donyeyo.com.ar']), 'Destinatarios de informes periódicos'],
    ['informes.frecuencia_envio', 'informes', JSON.stringify({ frecuencia: 'semanal', dia: 'lunes', hora: '08:30' }), 'Cadencia de informes']
  ];
  for (const [clave, cat, val, desc] of configs) {
    await conn.query(
      `INSERT IGNORE INTO ${tbl('configuraciones')} (clave, categoria, valor_json, descripcion, es_sensible) VALUES (?, ?, ?, ?, 0)`,
      [clave, cat, val, desc]
    );
  }

  // Usuario SysAdmin principal (Gabriel Tonelli)
  const [[areaSis]] = await conn.query(`SELECT id FROM ${tbl('areas')} WHERE codigo = 'SISTEMAS' LIMIT 1`);
  await conn.query(
    `INSERT IGNORE INTO ${tbl('usuarios')} (email, nombre, area_id, cargo, activo) VALUES (?, ?, ?, ?, 1)`,
    ['gabrielt@donyeyo.com.ar', 'Gabriel Tonelli', areaSis?.id || 1, 'Gerente de Sistemas']
  );
  const [[gab]] = await conn.query(`SELECT id FROM ${tbl('usuarios')} WHERE email = 'gabrielt@donyeyo.com.ar' LIMIT 1`);
  if (gab) {
    const [rRows] = await conn.query(`SELECT id FROM ${tbl('roles')} WHERE codigo IN ('software', 'sysadmin')`);
    for (const r of rRows) {
      await conn.query(`INSERT IGNORE INTO ${tbl('usuario_roles')} (usuario_id, rol_id) VALUES (?, ?)`, [gab.id, r.id]);
    }
  }
}

async function migrateObjetivosSchema(conn, p) {
  const tableName = `${p}objetivos`;
  const [cols] = await conn.query(
    `SELECT COLUMN_NAME, DATA_TYPE
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
    [tableName]
  );
  const colMap = new Map(cols.map((c) => [c.COLUMN_NAME, c]));

  if (!colMap.has('fecha_inicio')) {
    await conn.query(`ALTER TABLE \`${tableName}\` ADD COLUMN \`fecha_inicio\` DATE NULL AFTER \`mes\``);
    await conn.query(
      `UPDATE \`${tableName}\`
       SET \`fecha_inicio\` = STR_TO_DATE(CONCAT(COALESCE(\`anio\`, YEAR(CURDATE())), '-', LPAD(COALESCE(\`mes\`, MONTH(CURDATE())), 2, '0'), '-01'), '%Y-%m-%d')
       WHERE \`fecha_inicio\` IS NULL`
    );
    await conn.query(`ALTER TABLE \`${tableName}\` MODIFY COLUMN \`fecha_inicio\` DATE NOT NULL`);
  }

  if (!colMap.has('fecha_fin')) {
    await conn.query(`ALTER TABLE \`${tableName}\` ADD COLUMN \`fecha_fin\` DATE DEFAULT NULL AFTER \`fecha_inicio\``);
  }

  await conn.query(`ALTER TABLE \`${tableName}\` MODIFY COLUMN \`usuario_id\` INT DEFAULT NULL`);
  await conn.query(`ALTER TABLE \`${tableName}\` MODIFY COLUMN \`anio\` SMALLINT DEFAULT NULL`);
  await conn.query(`ALTER TABLE \`${tableName}\` MODIFY COLUMN \`mes\` TINYINT DEFAULT NULL`);

  const estadoCol = colMap.get('estado');
  if (!estadoCol || estadoCol.DATA_TYPE !== 'varchar') {
    await conn.query(`ALTER TABLE \`${tableName}\` MODIFY COLUMN \`estado\` VARCHAR(60) NOT NULL DEFAULT 'Pendiente'`);
  }

  await conn.query(`UPDATE \`${tableName}\` SET \`estado\` = 'Pendiente' WHERE LOWER(\`estado\`) = 'pendiente'`);
  await conn.query(`UPDATE \`${tableName}\` SET \`estado\` = 'En Progreso' WHERE LOWER(\`estado\`) IN ('en_progreso', 'en progreso')`);
  await conn.query(`UPDATE \`${tableName}\` SET \`estado\` = 'Completado' WHERE LOWER(\`estado\`) IN ('cumplido', 'completado')`);
  await conn.query(`UPDATE \`${tableName}\` SET \`estado\` = 'Descartado' WHERE LOWER(\`estado\`) IN ('cancelado', 'descartado')`);

  const [idxRows] = await conn.query(
    `SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ? LIMIT 1`,
    [tableName, `idx_${p}obj_fechas`]
  );
  if (idxRows.length === 0) {
    await conn.query(`ALTER TABLE \`${tableName}\` ADD KEY \`idx_${p}obj_fechas\` (\`fecha_inicio\`, \`fecha_fin\`)`);
  }

  await conn.query(
    `INSERT IGNORE INTO \`${p}objetivo_propietarios\` (objetivo_id, usuario_id)
     SELECT id, usuario_id FROM \`${tableName}\` WHERE usuario_id IS NOT NULL`
  );
}

async function migrateSolicitudesOrderColumn(conn, p) {
  const tableName = `${p}solicitudes`;
  const [cols] = await conn.query(
    `SELECT COLUMN_NAME
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'orden_backlog'`,
    [tableName]
  );
  if (cols.length === 0) {
    await conn.query(`ALTER TABLE \`${tableName}\` ADD COLUMN \`orden_backlog\` INT NOT NULL DEFAULT 0 AFTER \`orden_kanban\``);
  }
}

async function migrateTeamsAndRolesSchema(conn, p) {
  // 1. Agregar equipo_sistemas a solicitudes, sprints y objetivos
  const targets = [
    { table: `${p}solicitudes`, after: 'codigo', index: `idx_${p}sol_equipo` },
    { table: `${p}sprints`, after: 'nombre', index: `idx_${p}sprints_equipo` },
    { table: `${p}objetivos`, after: 'usuario_id', index: `idx_${p}obj_equipo` }
  ];

  for (const t of targets) {
    const [cols] = await conn.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'equipo_sistemas'`,
      [t.table]
    );
    if (cols.length === 0) {
      await conn.query(
        `ALTER TABLE \`${t.table}\` ADD COLUMN \`equipo_sistemas\` ENUM('software','hardware') NOT NULL DEFAULT 'software' AFTER \`${t.after}\``
      );
      if (t.table === `${p}solicitudes`) {
        await conn.query(
          `UPDATE \`${p}solicitudes\` s
           INNER JOIN \`${p}tipos_solicitud\` ts ON ts.id = s.tipo_solicitud_id
           SET s.equipo_sistemas = 'hardware'
           WHERE ts.categoria IN ('hardware', 'infraestructura')`
        );
      }
    }
    const [idxRows] = await conn.query(
      `SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ? LIMIT 1`,
      [t.table, t.index]
    );
    if (idxRows.length === 0) {
      await conn.query(`ALTER TABLE \`${t.table}\` ADD KEY \`${t.index}\` (\`equipo_sistemas\`)`);
    }
  }

  // 2. Asegurar roles nuevos antes de migrar usuarios
  const roleDefs = [
    ['solicitante', 'Solicitante', 'Usuario externo a Sistemas: crea y sigue sus solicitudes', 0],
    ['responsable', 'Responsable', 'Superior externo a Sistemas: aprueba y sigue solicitudes de su área/equipo', 0],
    ['hardware', 'Hardware, Redes e Infraestructura', 'Equipo Técnico de Sistemas: infraestructura, redes, equipamiento y soporte', 1],
    ['software', 'Software y Consultoría', 'Equipo de Desarrollo de Sistemas: desarrollos, ERP, automatizaciones y consultoría', 1],
    ['gerencia', 'Gerencia', 'Externo a Sistemas: lectura integral de equipos, informes y aprobación global', 0],
    ['sysadmin', 'Sysadmin', 'Control total del sistema (exclusivo de Software y Consultoría)', 1]
  ];
  for (const [cod, nom, desc, sis] of roleDefs) {
    await conn.query(
      `INSERT INTO \`${p}roles\` (codigo, nombre, descripcion, es_equipo_sistemas) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE nombre = VALUES(nombre), descripcion = VALUES(descripcion), es_equipo_sistemas = VALUES(es_equipo_sistemas)`,
      [cod, nom, desc, sis]
    );
  }

  const [roleRows] = await conn.query(`SELECT id, codigo FROM \`${p}roles\``);
  const roleIdByCode = Object.fromEntries(roleRows.map((r) => [r.codigo, r.id]));

  // 3. Migrar asignaciones de usuarios (helpdesk -> hardware, proyectos -> software, exclusividad + sysadmin solo en software)
  const [users] = await conn.query(`SELECT id FROM \`${p}usuarios\``);
  const priority = ['software', 'hardware', 'gerencia', 'responsable', 'solicitante'];

  for (const u of users) {
    const [uRoleRows] = await conn.query(
      `SELECT r.codigo FROM \`${p}usuario_roles\` ur INNER JOIN \`${p}roles\` r ON r.id = ur.rol_id WHERE ur.usuario_id = ?`,
      [u.id]
    );
    const mapped = uRoleRows.map((r) => {
      if (r.codigo === 'helpdesk') return 'hardware';
      if (r.codigo === 'proyectos') return 'software';
      return r.codigo;
    });
    const hasSysadmin = mapped.includes('sysadmin');
    let baseRole = hasSysadmin ? 'software' : (priority.find((c) => mapped.includes(c)) || 'solicitante');
    const desiredCodes = hasSysadmin ? ['software', 'sysadmin'] : [baseRole];

    await conn.query(`DELETE FROM \`${p}usuario_roles\` WHERE usuario_id = ?`, [u.id]);
    for (const code of desiredCodes) {
      if (roleIdByCode[code]) {
        await conn.query(
          `INSERT IGNORE INTO \`${p}usuario_roles\` (usuario_id, rol_id) VALUES (?, ?)`,
          [u.id, roleIdByCode[code]]
        );
      }
    }
  }

  // 4. Eliminar roles obsoletos helpdesk y proyectos
  await conn.query(`DELETE FROM \`${p}roles\` WHERE codigo IN ('helpdesk', 'proyectos')`);
}

async function migrateSolicitudClassificationSchema(conn, p) {
  const tableName = `${p}solicitudes`;
  const [eqCols] = await conn.query(
    `SELECT COLUMN_TYPE FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'equipo_sistemas' LIMIT 1`,
    [tableName]
  );
  if (eqCols.length > 0 && !String(eqCols[0].COLUMN_TYPE || '').includes('sin_clasificar')) {
    await conn.query(
      `ALTER TABLE \`${tableName}\` MODIFY COLUMN \`equipo_sistemas\` ENUM('sin_clasificar','software','hardware') NOT NULL DEFAULT 'sin_clasificar'`
    );
  }

  const [modCols] = await conn.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'modalidad' LIMIT 1`,
    [tableName]
  );
  if (modCols.length === 0) {
    await conn.query(
      `ALTER TABLE \`${tableName}\` ADD COLUMN \`modalidad\` ENUM('soporte','proyecto') DEFAULT NULL AFTER \`equipo_sistemas\``
    );
  }
}

async function migrateTiposAndTriggers(conn, p) {
  // Desactivar SUBTAREA como tipo de solicitud (las subtareas se crean como checklist dentro de tareas o desde Backlog/Sprints)
  await conn.query(`UPDATE \`${p}tipos_solicitud\` SET activo = 0 WHERE codigo = 'SUBTAREA'`);
}

async function migrateUsersExternalColumn(conn, p) {
  const tableName = `${p}usuarios`;
  const [cols] = await conn.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'es_externo' LIMIT 1`,
    [tableName]
  );
  if (cols.length === 0) {
    await conn.query(
      `ALTER TABLE \`${tableName}\` ADD COLUMN \`es_externo\` TINYINT(1) NOT NULL DEFAULT 0 AFTER \`teams_user_id\``
    );
  }
}

async function migrateAutorizadoresSchema(conn, p) {
  const solTable = `${p}solicitudes`;
  const [cols] = await conn.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'modo_aprobacion' LIMIT 1`,
    [solTable]
  );
  if (cols.length === 0) {
    await conn.query(
      `ALTER TABLE \`${solTable}\` ADD COLUMN \`modo_aprobacion\` ENUM('cualquiera','todos') NOT NULL DEFAULT 'cualquiera' AFTER \`estado_aprobacion\``
    );
  }

  await conn.query(
    `CREATE TABLE IF NOT EXISTS \`${p}solicitud_autorizadores\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`solicitud_id\` INT NOT NULL,
      \`usuario_id\` INT NOT NULL,
      \`estado\` ENUM('pendiente','aprobada','rechazada') NOT NULL DEFAULT 'pendiente',
      \`comentario\` TEXT DEFAULT NULL,
      \`token_hash\` VARCHAR(128) DEFAULT NULL,
      \`token_expira_en\` DATETIME DEFAULT NULL,
      \`token_usado_en\` DATETIME DEFAULT NULL,
      \`respondido_en\` DATETIME DEFAULT NULL,
      \`asignado_por_id\` INT DEFAULT NULL,
      \`creado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_${p}sol_aut\` (\`solicitud_id\`, \`usuario_id\`),
      KEY \`idx_${p}sol_aut_token\` (\`token_hash\`),
      KEY \`idx_${p}sol_aut_usuario\` (\`usuario_id\`),
      CONSTRAINT \`fk_${p}sa_solicitud\` FOREIGN KEY (\`solicitud_id\`) REFERENCES \`${p}solicitudes\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}sa_usuario\` FOREIGN KEY (\`usuario_id\`) REFERENCES \`${p}usuarios\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
  );
}

async function ensureAdjuntosInlineColumn(conn, p) {
  const tableName = `${p}adjuntos`;
  const [cols] = await conn.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'es_inline' LIMIT 1`,
    [tableName]
  );
  if (cols.length === 0) {
    await conn.query(
      `ALTER TABLE \`${tableName}\` ADD COLUMN \`es_inline\` TINYINT(1) NOT NULL DEFAULT 0 AFTER \`novedad_id\``
    );
  }
}

async function migrateChecklistAndSubtareasSchema(conn, p) {
  await conn.query(
    `CREATE TABLE IF NOT EXISTS \`${p}solicitud_checklist\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`solicitud_id\` INT NOT NULL,
      \`texto\` VARCHAR(500) NOT NULL,
      \`completado\` TINYINT(1) NOT NULL DEFAULT 0,
      \`orden\` INT NOT NULL DEFAULT 0,
      \`creado_por_id\` INT DEFAULT NULL,
      \`creado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`actualizado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_${p}chk_sol\` (\`solicitud_id\`, \`orden\`),
      CONSTRAINT \`fk_${p}chk_sol\` FOREIGN KEY (\`solicitud_id\`) REFERENCES \`${p}solicitudes\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT \`fk_${p}chk_user\` FOREIGN KEY (\`creado_por_id\`) REFERENCES \`${p}usuarios\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
  );

  // En modo pruebas: poblar checklist en tareas demo si la tabla está vacía y enriquecer subtareas planas
  const [[chkCnt]] = await conn.query(`SELECT COUNT(*) AS cnt FROM \`${p}solicitud_checklist\``);
  if (Number(chkCnt?.cnt || 0) === 0) {
    const [subs] = await conn.query(
      `SELECT s.id, s.padre_id, s.titulo, s.descripcion, s.asignado_a_id, s.creado_por_id, we.es_final
       FROM \`${p}solicitudes\` s
       INNER JOIN \`${p}workflow_estados\` we ON we.id = s.estado_id
       WHERE s.nivel_jerarquia = 'subtarea' AND s.padre_id IS NOT NULL
       ORDER BY s.padre_id ASC, s.id ASC`
    );
    const ordenByParent = new Map();
    for (const sub of subs) {
      const nextOrd = (ordenByParent.get(sub.padre_id) || 0) + 1;
      ordenByParent.set(sub.padre_id, nextOrd);
      await conn.query(
        `INSERT INTO \`${p}solicitud_checklist\` (solicitud_id, texto, completado, orden, creado_por_id)
         VALUES (?, ?, ?, ?, ?)`,
        [sub.padre_id, sub.titulo, sub.es_final ? 1 : 0, nextOrd, sub.creado_por_id || null]
      );
      if (!sub.descripcion || String(sub.descripcion).trim() === String(sub.titulo).trim()) {
        await conn.query(
          `UPDATE \`${p}solicitudes\`
           SET descripcion = ?, asignado_a_id = COALESCE(asignado_a_id, creado_por_id)
           WHERE id = ?`,
          [
            `<p><strong>Subtarea de trabajo:</strong> ${sub.titulo}.</p><p>Incluir validaciones técnicas, evidencias de prueba y registro de novedades propias.</p>`,
            sub.id
          ]
        );
      }
    }
  }
}

async function runInit() {
  const prefix = getTablePrefix();
  const pool = getPool();
  const conn = await pool.getConnection();

  try {
    console.log(`[db:init] Inicializando esquema con prefijo "${prefix}"...`);
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const ddl of buildCreateTablesDdl(prefix)) {
      await conn.query(ddl);
    }
    await migrateObjetivosSchema(conn, prefix);
    await migrateSolicitudesOrderColumn(conn, prefix);
    await migrateTeamsAndRolesSchema(conn, prefix);
    await migrateSolicitudClassificationSchema(conn, prefix);
    await migrateUsersExternalColumn(conn, prefix);
    await migrateAutorizadoresSchema(conn, prefix);
    await ensureAdjuntosInlineColumn(conn, prefix);
    await migrateChecklistAndSubtareasSchema(conn, prefix);
    await conn.query(
      `CREATE TABLE IF NOT EXISTS \`${prefix}upload_chunks\` (
        \`upload_id\` VARCHAR(64) NOT NULL,
        \`solicitud_id\` INT NOT NULL,
        \`usuario_id\` INT NOT NULL,
        \`chunk_index\` INT NOT NULL,
        \`total_chunks\` INT NOT NULL,
        \`contenido\` MEDIUMBLOB NOT NULL,
        \`creado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`upload_id\`, \`chunk_index\`),
        KEY \`idx_${prefix}uc_solicitud\` (\`solicitud_id\`),
        KEY \`idx_${prefix}uc_creado\` (\`creado_en\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    );
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');

    for (const trg of buildTriggers(prefix)) {
      await conn.query(trg.drop);
      await conn.query(trg.create);
    }

    await seedMasters(conn);
    await migrateTiposAndTriggers(conn, prefix);
    console.log(`[db:init] OK — 26 tablas "${prefix}*", migración de roles/equipos, tipos, objetivos, triggers de auditoría/auto-cierre de épicas y maestros listos.`);
  } finally {
    conn.release();
    await pool.end();
  }
}

runInit().catch((err) => {
  console.error('[db:init] Error:', err.message);
  process.exit(1);
});
