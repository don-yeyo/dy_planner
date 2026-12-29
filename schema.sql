-- ============================================================================
-- DY PLANNER — Esquema de Base de Datos MySQL 8.0+ (Don Yeyo S.A.)
-- Prefijo por defecto: `pl_` (configurable vía env var DB_TABLE_PREFIX en runtime)
-- Nota: ejecutar sobre la base de datos destino ya seleccionada.
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS `pl_auditoria`;
DROP TABLE IF EXISTS `pl_push_subscriptions`;
DROP TABLE IF EXISTS `pl_notificaciones_log`;
DROP TABLE IF EXISTS `pl_configuraciones`;
DROP TABLE IF EXISTS `pl_adjuntos`;
DROP TABLE IF EXISTS `pl_novedades`;
DROP TABLE IF EXISTS `pl_solicitud_seguidores`;
DROP TABLE IF EXISTS `pl_solicitud_relaciones`;
DROP TABLE IF EXISTS `pl_objetivo_solicitudes`;
DROP TABLE IF EXISTS `pl_solicitudes`;
DROP TABLE IF EXISTS `pl_objetivos`;
DROP TABLE IF EXISTS `pl_sprints`;
DROP TABLE IF EXISTS `pl_tipos_solicitud`;
DROP TABLE IF EXISTS `pl_categorias_solicitud`;
DROP TABLE IF EXISTS `pl_workflow_transiciones`;
DROP TABLE IF EXISTS `pl_workflow_estados`;
DROP TABLE IF EXISTS `pl_workflows`;
DROP TABLE IF EXISTS `pl_reglas_aprobacion`;
DROP TABLE IF EXISTS `pl_usuario_notificadores`;
DROP TABLE IF EXISTS `pl_usuario_roles`;
DROP TABLE IF EXISTS `pl_roles`;
DROP TABLE IF EXISTS `pl_usuarios`;
DROP TABLE IF EXISTS `pl_areas`;

CREATE TABLE `pl_areas` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `codigo` VARCHAR(40) NOT NULL,
  `nombre` VARCHAR(120) NOT NULL,
  `descripcion` VARCHAR(255) DEFAULT NULL,
  `requiere_aprobacion_default` TINYINT(1) NOT NULL DEFAULT 0,
  `activo` TINYINT(1) NOT NULL DEFAULT 1,
  `creado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `actualizado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pl_areas_codigo` (`codigo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pl_usuarios` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `email` VARCHAR(160) NOT NULL,
  `nombre` VARCHAR(160) NOT NULL,
  `area_id` INT DEFAULT NULL,
  `cargo` VARCHAR(120) DEFAULT NULL,
  `teams_user_id` VARCHAR(160) DEFAULT NULL,
  `es_externo` TINYINT(1) NOT NULL DEFAULT 0,
  `activo` TINYINT(1) NOT NULL DEFAULT 1,
  `creado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `actualizado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pl_usuarios_email` (`email`),
  KEY `idx_pl_usuarios_area` (`area_id`),
  CONSTRAINT `fk_pl_usuarios_area` FOREIGN KEY (`area_id`) REFERENCES `pl_areas` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pl_roles` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `codigo` VARCHAR(40) NOT NULL,
  `nombre` VARCHAR(100) NOT NULL,
  `descripcion` VARCHAR(255) DEFAULT NULL,
  `es_equipo_sistemas` TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pl_roles_codigo` (`codigo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pl_usuario_roles` (
  `usuario_id` INT NOT NULL,
  `rol_id` INT NOT NULL,
  `creado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`usuario_id`, `rol_id`),
  KEY `idx_pl_ur_rol` (`rol_id`),
  CONSTRAINT `fk_pl_ur_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `pl_usuarios` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_ur_rol` FOREIGN KEY (`rol_id`) REFERENCES `pl_roles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pl_usuario_notificadores` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `usuario_id` INT NOT NULL,
  `notificado_usuario_id` INT NOT NULL,
  `area_id` INT DEFAULT NULL,
  `requiere_aprobacion` TINYINT(1) NOT NULL DEFAULT 0,
  `notificar_creacion` TINYINT(1) NOT NULL DEFAULT 1,
  `notificar_respuestas` TINYINT(1) NOT NULL DEFAULT 1,
  `activo` TINYINT(1) NOT NULL DEFAULT 1,
  `creado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pl_usuario_notificador` (`usuario_id`, `notificado_usuario_id`),
  KEY `idx_pl_un_notificado` (`notificado_usuario_id`),
  KEY `idx_pl_un_area` (`area_id`),
  CONSTRAINT `fk_pl_un_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `pl_usuarios` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_un_notificado` FOREIGN KEY (`notificado_usuario_id`) REFERENCES `pl_usuarios` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_un_area` FOREIGN KEY (`area_id`) REFERENCES `pl_areas` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pl_reglas_aprobacion` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `area_id` INT DEFAULT NULL,
  `usuario_id` INT DEFAULT NULL,
  `tipo_solicitud_id` INT DEFAULT NULL,
  `aprobador_usuario_id` INT NOT NULL,
  `requiere_aprobacion` TINYINT(1) NOT NULL DEFAULT 1,
  `orden_aprobacion` INT NOT NULL DEFAULT 1,
  `activo` TINYINT(1) NOT NULL DEFAULT 1,
  `creado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `actualizado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_pl_ra_area` (`area_id`),
  KEY `idx_pl_ra_usuario` (`usuario_id`),
  KEY `idx_pl_ra_aprobador` (`aprobador_usuario_id`),
  CONSTRAINT `fk_pl_ra_area` FOREIGN KEY (`area_id`) REFERENCES `pl_areas` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_ra_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `pl_usuarios` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_ra_aprobador` FOREIGN KEY (`aprobador_usuario_id`) REFERENCES `pl_usuarios` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pl_workflows` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `codigo` VARCHAR(40) NOT NULL,
  `nombre` VARCHAR(120) NOT NULL,
  `descripcion` VARCHAR(255) DEFAULT NULL,
  `es_default` TINYINT(1) NOT NULL DEFAULT 0,
  `activo` TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pl_workflows_codigo` (`codigo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pl_workflow_estados` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `workflow_id` INT NOT NULL,
  `codigo` VARCHAR(40) NOT NULL,
  `nombre` VARCHAR(80) NOT NULL,
  `tipo_estado` ENUM('pendiente','en_curso','bloqueado','revision','completado','cancelado') NOT NULL DEFAULT 'pendiente',
  `color_hex` VARCHAR(16) NOT NULL DEFAULT '#64748b',
  `orden` INT NOT NULL DEFAULT 1,
  `es_inicial` TINYINT(1) NOT NULL DEFAULT 0,
  `es_final` TINYINT(1) NOT NULL DEFAULT 0,
  `visible_en_kanban` TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pl_we_wf_codigo` (`workflow_id`, `codigo`),
  KEY `idx_pl_we_orden` (`workflow_id`, `orden`),
  CONSTRAINT `fk_pl_we_workflow` FOREIGN KEY (`workflow_id`) REFERENCES `pl_workflows` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pl_workflow_transiciones` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `workflow_id` INT NOT NULL,
  `estado_origen_id` INT NOT NULL,
  `estado_destino_id` INT NOT NULL,
  `roles_permitidos_json` JSON DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pl_wt_origen_destino` (`workflow_id`, `estado_origen_id`, `estado_destino_id`),
  CONSTRAINT `fk_pl_wt_workflow` FOREIGN KEY (`workflow_id`) REFERENCES `pl_workflows` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_wt_origen` FOREIGN KEY (`estado_origen_id`) REFERENCES `pl_workflow_estados` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_wt_destino` FOREIGN KEY (`estado_destino_id`) REFERENCES `pl_workflow_estados` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pl_categorias_solicitud` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `codigo` VARCHAR(40) NOT NULL,
  `nombre` VARCHAR(100) NOT NULL,
  `grupo` ENUM('soporte','proyecto','infraestructura','hardware','software') NOT NULL DEFAULT 'soporte',
  `activo` TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pl_cat_codigo` (`codigo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pl_tipos_solicitud` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `codigo` VARCHAR(40) NOT NULL,
  `nombre` VARCHAR(120) NOT NULL,
  `categoria` ENUM('soporte','proyecto','infraestructura','hardware','software') NOT NULL DEFAULT 'soporte',
  `descripcion` VARCHAR(255) DEFAULT NULL,
  `esquema_campos_json` JSON NOT NULL,
  `workflow_id` INT NOT NULL,
  `sla_horas_objetivo` INT NOT NULL DEFAULT 24,
  `requiere_aprobacion_default` TINYINT(1) NOT NULL DEFAULT 0,
  `activo` TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pl_ts_codigo` (`codigo`),
  KEY `idx_pl_ts_workflow` (`workflow_id`),
  CONSTRAINT `fk_pl_ts_workflow` FOREIGN KEY (`workflow_id`) REFERENCES `pl_workflows` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pl_sprints` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `codigo` VARCHAR(40) NOT NULL,
  `nombre` VARCHAR(120) NOT NULL,
  `equipo_sistemas` ENUM('software','hardware') NOT NULL DEFAULT 'software',
  `objetivo_sprint` TEXT DEFAULT NULL,
  `fecha_inicio` DATE NOT NULL,
  `fecha_fin` DATE NOT NULL,
  `estado` ENUM('planificado','activo','cerrado') NOT NULL DEFAULT 'planificado',
  `creado_por_id` INT DEFAULT NULL,
  `creado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `actualizado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pl_sprints_codigo` (`codigo`),
  KEY `idx_pl_sprints_estado` (`estado`),
  KEY `idx_pl_sprints_equipo` (`equipo_sistemas`),
  CONSTRAINT `fk_pl_sprints_creador` FOREIGN KEY (`creado_por_id`) REFERENCES `pl_usuarios` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pl_objetivos` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `usuario_id` INT DEFAULT NULL,
  `equipo_sistemas` ENUM('software','hardware') NOT NULL DEFAULT 'software',
  `anio` SMALLINT DEFAULT NULL,
  `mes` TINYINT DEFAULT NULL,
  `fecha_inicio` DATE NOT NULL,
  `fecha_fin` DATE DEFAULT NULL,
  `titulo` VARCHAR(180) NOT NULL,
  `descripcion` TEXT DEFAULT NULL,
  `peso_porcentaje` TINYINT UNSIGNED NOT NULL DEFAULT 25,
  `estado` VARCHAR(60) NOT NULL DEFAULT 'Pendiente',
  `progreso_porcentaje` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `creado_por_id` INT DEFAULT NULL,
  `creado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `actualizado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_pl_obj_usuario_periodo` (`usuario_id`, `anio`, `mes`),
  KEY `idx_pl_obj_fechas` (`fecha_inicio`, `fecha_fin`),
  KEY `idx_pl_obj_equipo` (`equipo_sistemas`),
  CONSTRAINT `chk_pl_obj_progreso` CHECK (`progreso_porcentaje` BETWEEN 0 AND 100),
  CONSTRAINT `fk_pl_obj_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `pl_usuarios` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_obj_creador` FOREIGN KEY (`creado_por_id`) REFERENCES `pl_usuarios` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pl_objetivo_propietarios` (
  `objetivo_id` INT NOT NULL,
  `usuario_id` INT NOT NULL,
  `creado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`objetivo_id`, `usuario_id`),
  CONSTRAINT `fk_pl_op_objetivo` FOREIGN KEY (`objetivo_id`) REFERENCES `pl_objetivos` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_op_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `pl_usuarios` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pl_objetivo_novedades` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `objetivo_id` INT NOT NULL,
  `autor_id` INT NOT NULL,
  `contenido` MEDIUMTEXT NOT NULL,
  `progreso_porcentaje` TINYINT UNSIGNED DEFAULT NULL,
  `estado_objetivo` VARCHAR(60) DEFAULT NULL,
  `creado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_pl_objnov_obj_fecha` (`objetivo_id`, `creado_en`),
  CONSTRAINT `fk_pl_objnov_objetivo` FOREIGN KEY (`objetivo_id`) REFERENCES `pl_objetivos` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_objnov_autor` FOREIGN KEY (`autor_id`) REFERENCES `pl_usuarios` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pl_solicitudes` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `codigo` VARCHAR(32) NOT NULL,
  `equipo_sistemas` ENUM('sin_clasificar','software','hardware') NOT NULL DEFAULT 'sin_clasificar',
  `modalidad` ENUM('soporte','proyecto') DEFAULT NULL,
  `nivel_jerarquia` ENUM('solicitud','epica','tarea','subtarea') NOT NULL DEFAULT 'solicitud',
  `padre_id` INT DEFAULT NULL,
  `epica_id` INT DEFAULT NULL,
  `tipo_solicitud_id` INT NOT NULL,
  `categoria_id` INT DEFAULT NULL,
  `area_id` INT DEFAULT NULL,
  `solicitante_id` INT NOT NULL,
  `asignado_a_id` INT DEFAULT NULL,
  `creado_por_id` INT NOT NULL,
  `sprint_id` INT DEFAULT NULL,
  `objetivo_id` INT DEFAULT NULL,
  `workflow_id` INT NOT NULL,
  `estado_id` INT NOT NULL,
  `orden_kanban` INT NOT NULL DEFAULT 0,
  `orden_backlog` INT NOT NULL DEFAULT 0,
  `titulo` VARCHAR(255) NOT NULL,
  `descripcion` MEDIUMTEXT NOT NULL,
  `datos_dinamicos_json` JSON DEFAULT NULL,
  `prioridad_usuario` ENUM('baja','media','alta','critica') NOT NULL DEFAULT 'media',
  `prioridad_sistemas` ENUM('baja','media','alta','critica') DEFAULT NULL,
  `justificacion_prioridad` TEXT DEFAULT NULL,
  `requiere_aprobacion` TINYINT(1) NOT NULL DEFAULT 0,
  `estado_aprobacion` ENUM('no_requerida','pendiente','aprobada','rechazada') NOT NULL DEFAULT 'no_requerida',
  `modo_aprobacion` ENUM('cualquiera','todos') NOT NULL DEFAULT 'cualquiera',
  `aprobado_por_id` INT DEFAULT NULL,
  `fecha_aprobacion` DATETIME DEFAULT NULL,
  `comentario_aprobacion` VARCHAR(500) DEFAULT NULL,
  `fecha_necesidad` DATE DEFAULT NULL,
  `fecha_limite_sla` DATETIME DEFAULT NULL,
  `estimacion_horas` DECIMAL(6,1) DEFAULT NULL,
  `horas_registradas` DECIMAL(6,1) NOT NULL DEFAULT 0.0,
  `solucion_propuesta` MEDIUMTEXT DEFAULT NULL,
  `resumen_estado` TEXT DEFAULT NULL,
  `clonada_desde_id` INT DEFAULT NULL,
  `creado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `actualizado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `cerrado_en` DATETIME DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pl_solicitudes_codigo` (`codigo`),
  KEY `idx_pl_sol_nivel` (`nivel_jerarquia`),
  KEY `idx_pl_sol_padre` (`padre_id`),
  KEY `idx_pl_sol_epica` (`epica_id`),
  KEY `idx_pl_sol_solicitante` (`solicitante_id`),
  KEY `idx_pl_sol_asignado` (`asignado_a_id`),
  KEY `idx_pl_sol_sprint` (`sprint_id`),
  KEY `idx_pl_sol_estado` (`estado_id`),
  KEY `idx_pl_sol_area` (`area_id`),
  KEY `idx_pl_sol_equipo` (`equipo_sistemas`),
  KEY `idx_pl_sol_creado` (`creado_en`),
  CONSTRAINT `fk_pl_sol_padre` FOREIGN KEY (`padre_id`) REFERENCES `pl_solicitudes` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_sol_epica` FOREIGN KEY (`epica_id`) REFERENCES `pl_solicitudes` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_sol_clonada` FOREIGN KEY (`clonada_desde_id`) REFERENCES `pl_solicitudes` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_sol_tipo` FOREIGN KEY (`tipo_solicitud_id`) REFERENCES `pl_tipos_solicitud` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_sol_categoria` FOREIGN KEY (`categoria_id`) REFERENCES `pl_categorias_solicitud` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_sol_area` FOREIGN KEY (`area_id`) REFERENCES `pl_areas` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_sol_solicitante` FOREIGN KEY (`solicitante_id`) REFERENCES `pl_usuarios` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_sol_asignado` FOREIGN KEY (`asignado_a_id`) REFERENCES `pl_usuarios` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_sol_creador` FOREIGN KEY (`creado_por_id`) REFERENCES `pl_usuarios` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_sol_aprobador` FOREIGN KEY (`aprobado_por_id`) REFERENCES `pl_usuarios` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_sol_sprint` FOREIGN KEY (`sprint_id`) REFERENCES `pl_sprints` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_sol_objetivo` FOREIGN KEY (`objetivo_id`) REFERENCES `pl_objetivos` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_sol_workflow` FOREIGN KEY (`workflow_id`) REFERENCES `pl_workflows` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_sol_estado` FOREIGN KEY (`estado_id`) REFERENCES `pl_workflow_estados` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pl_solicitud_autorizadores` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `solicitud_id` INT NOT NULL,
  `usuario_id` INT NOT NULL,
  `estado` ENUM('pendiente','aprobada','rechazada') NOT NULL DEFAULT 'pendiente',
  `comentario` TEXT DEFAULT NULL,
  `token_hash` VARCHAR(128) DEFAULT NULL,
  `token_expira_en` DATETIME DEFAULT NULL,
  `token_usado_en` DATETIME DEFAULT NULL,
  `respondido_en` DATETIME DEFAULT NULL,
  `asignado_por_id` INT DEFAULT NULL,
  `creado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pl_sol_aut` (`solicitud_id`, `usuario_id`),
  KEY `idx_pl_sol_aut_token` (`token_hash`),
  KEY `idx_pl_sol_aut_usuario` (`usuario_id`),
  CONSTRAINT `fk_pl_sa_solicitud` FOREIGN KEY (`solicitud_id`) REFERENCES `pl_solicitudes` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_sa_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `pl_usuarios` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pl_objetivo_solicitudes` (
  `objetivo_id` INT NOT NULL,
  `solicitud_id` INT NOT NULL,
  `creado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`objetivo_id`, `solicitud_id`),
  CONSTRAINT `fk_pl_os_objetivo` FOREIGN KEY (`objetivo_id`) REFERENCES `pl_objetivos` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_os_solicitud` FOREIGN KEY (`solicitud_id`) REFERENCES `pl_solicitudes` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pl_solicitud_relaciones` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `solicitud_origen_id` INT NOT NULL,
  `solicitud_destino_id` INT NOT NULL,
  `tipo_relacion` ENUM('bloquea','es_bloqueada_por','depende_de','relacionada_con','duplica','clonada_de') NOT NULL,
  `creado_por_id` INT DEFAULT NULL,
  `creado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pl_sr_unica` (`solicitud_origen_id`, `solicitud_destino_id`, `tipo_relacion`),
  KEY `idx_pl_sr_destino` (`solicitud_destino_id`),
  CONSTRAINT `fk_pl_sr_origen` FOREIGN KEY (`solicitud_origen_id`) REFERENCES `pl_solicitudes` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_sr_destino` FOREIGN KEY (`solicitud_destino_id`) REFERENCES `pl_solicitudes` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_sr_creador` FOREIGN KEY (`creado_por_id`) REFERENCES `pl_usuarios` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pl_solicitud_seguidores` (
  `solicitud_id` INT NOT NULL,
  `usuario_id` INT NOT NULL,
  `motivo` ENUM('notificador_automatico','aprobador','manual','creador') NOT NULL DEFAULT 'manual',
  `creado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`solicitud_id`, `usuario_id`),
  CONSTRAINT `fk_pl_ss_solicitud` FOREIGN KEY (`solicitud_id`) REFERENCES `pl_solicitudes` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_ss_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `pl_usuarios` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pl_novedades` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `solicitud_id` INT NOT NULL,
  `tipo_novedad` ENUM('mensaje_usuario','respuesta_sistemas','nota_interna','avance','cambio_estado','aprobacion','sistema') NOT NULL,
  `visibilidad` ENUM('publica','interna') NOT NULL DEFAULT 'publica',
  `autor_id` INT NOT NULL,
  `contenido` MEDIUMTEXT NOT NULL,
  `horas_hombre` DECIMAL(5,1) NOT NULL DEFAULT 0.0,
  `url_referencia` VARCHAR(1024) DEFAULT NULL,
  `notificar_email` TINYINT(1) NOT NULL DEFAULT 0,
  `email_enviado_en` DATETIME DEFAULT NULL,
  `teams_enviado_en` DATETIME DEFAULT NULL,
  `creado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `actualizado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_pl_nov_solicitud_fecha` (`solicitud_id`, `creado_en`),
  KEY `idx_pl_nov_tipo` (`tipo_novedad`),
  CONSTRAINT `fk_pl_nov_solicitud` FOREIGN KEY (`solicitud_id`) REFERENCES `pl_solicitudes` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_nov_autor` FOREIGN KEY (`autor_id`) REFERENCES `pl_usuarios` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pl_adjuntos` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `solicitud_id` INT NOT NULL,
  `novedad_id` INT DEFAULT NULL,
  `nombre_original` VARCHAR(255) NOT NULL,
  `nombre_almacenado` VARCHAR(255) NOT NULL,
  `mime_type` VARCHAR(120) NOT NULL,
  `extension` VARCHAR(20) NOT NULL,
  `tamano_bytes` INT UNSIGNED NOT NULL,
  `sha256_hash` CHAR(64) NOT NULL,
  `storage_driver` ENUM('sharepoint','local','db') NOT NULL DEFAULT 'sharepoint',
  `storage_path` VARCHAR(512) DEFAULT NULL,
  `remote_url` VARCHAR(1024) DEFAULT NULL,
  `remote_path` VARCHAR(512) DEFAULT NULL,
  `contenido_blob` LONGBLOB DEFAULT NULL,
  `subido_por_id` INT NOT NULL,
  `creado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_pl_adj_solicitud` (`solicitud_id`),
  KEY `idx_pl_adj_novedad` (`novedad_id`),
  CONSTRAINT `fk_pl_adj_solicitud` FOREIGN KEY (`solicitud_id`) REFERENCES `pl_solicitudes` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_adj_novedad` FOREIGN KEY (`novedad_id`) REFERENCES `pl_novedades` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_pl_adj_subidor` FOREIGN KEY (`subido_por_id`) REFERENCES `pl_usuarios` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pl_upload_chunks` (
  `upload_id` VARCHAR(64) NOT NULL,
  `solicitud_id` INT NOT NULL,
  `usuario_id` INT NOT NULL,
  `chunk_index` INT NOT NULL,
  `total_chunks` INT NOT NULL,
  `contenido` MEDIUMBLOB NOT NULL,
  `creado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`upload_id`, `chunk_index`),
  KEY `idx_pl_uc_solicitud` (`solicitud_id`),
  KEY `idx_pl_uc_creado` (`creado_en`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pl_configuraciones` (
  `clave` VARCHAR(80) NOT NULL,
  `categoria` ENUM('general','sla','adjuntos','notificaciones','informes','teams','seguridad') NOT NULL DEFAULT 'general',
  `valor_json` JSON NOT NULL,
  `descripcion` VARCHAR(255) DEFAULT NULL,
  `es_sensible` TINYINT(1) NOT NULL DEFAULT 0,
  `actualizado_por_id` INT DEFAULT NULL,
  `actualizado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`clave`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pl_notificaciones_log` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `canal` ENUM('email','teams','push') NOT NULL,
  `destinatarios` TEXT NOT NULL,
  `asunto` VARCHAR(255) NOT NULL,
  `solicitud_id` INT DEFAULT NULL,
  `novedad_id` INT DEFAULT NULL,
  `estado` ENUM('enviado','omitido','error') NOT NULL DEFAULT 'enviado',
  `detalle_error` TEXT DEFAULT NULL,
  `creado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_pl_nl_solicitud` (`solicitud_id`),
  KEY `idx_pl_nl_fecha` (`creado_en`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pl_push_subscriptions` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `email` VARCHAR(160) NOT NULL,
  `subscription` JSON NOT NULL,
  `creado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_pl_ps_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pl_epica_cierre_pendiente` (
  `epica_id` INT NOT NULL,
  `workflow_id` INT NOT NULL,
  `actualizado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`epica_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pl_auditoria` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `tabla_nombre` VARCHAR(64) NOT NULL,
  `registro_id` VARCHAR(64) NOT NULL,
  `operacion` ENUM('INSERT','UPDATE','DELETE') NOT NULL,
  `usuario_actor` VARCHAR(160) DEFAULT NULL,
  `datos_anteriores_json` JSON DEFAULT NULL,
  `datos_nuevos_json` JSON DEFAULT NULL,
  `creado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_pl_aud_tabla_fecha` (`tabla_nombre`, `creado_en`),
  KEY `idx_pl_aud_actor` (`usuario_actor`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DELIMITER $$

DROP TRIGGER IF EXISTS `trg_pl_solicitudes_after_insert`$$
CREATE TRIGGER `trg_pl_solicitudes_after_insert`
AFTER INSERT ON `pl_solicitudes`
FOR EACH ROW
BEGIN
  INSERT INTO `pl_auditoria` (`tabla_nombre`, `registro_id`, `operacion`, `usuario_actor`, `datos_nuevos_json`)
  VALUES (
    'pl_solicitudes',
    CAST(NEW.id AS CHAR),
    'INSERT',
    COALESCE(@app_current_user, CURRENT_USER()),
    JSON_OBJECT('codigo', NEW.codigo, 'nivel_jerarquia', NEW.nivel_jerarquia, 'titulo', NEW.titulo, 'estado_id', NEW.estado_id, 'prioridad_usuario', NEW.prioridad_usuario, 'prioridad_sistemas', NEW.prioridad_sistemas, 'estado_aprobacion', NEW.estado_aprobacion)
  );
END$$

DROP TRIGGER IF EXISTS `trg_pl_solicitudes_after_update`$$
CREATE TRIGGER `trg_pl_solicitudes_after_update`
AFTER UPDATE ON `pl_solicitudes`
FOR EACH ROW
BEGIN
  INSERT INTO `pl_auditoria` (`tabla_nombre`, `registro_id`, `operacion`, `usuario_actor`, `datos_anteriores_json`, `datos_nuevos_json`)
  VALUES (
    'pl_solicitudes',
    CAST(NEW.id AS CHAR),
    'UPDATE',
    COALESCE(@app_current_user, CURRENT_USER()),
    JSON_OBJECT('estado_id', OLD.estado_id, 'prioridad_sistemas', OLD.prioridad_sistemas, 'estado_aprobacion', OLD.estado_aprobacion, 'asignado_a_id', OLD.asignado_a_id, 'sprint_id', OLD.sprint_id, 'horas_registradas', OLD.horas_registradas),
    JSON_OBJECT('estado_id', NEW.estado_id, 'prioridad_sistemas', NEW.prioridad_sistemas, 'estado_aprobacion', NEW.estado_aprobacion, 'asignado_a_id', NEW.asignado_a_id, 'sprint_id', NEW.sprint_id, 'horas_registradas', NEW.horas_registradas)
  );
END$$

DROP TRIGGER IF EXISTS `trg_pl_solicitudes_after_delete`$$
CREATE TRIGGER `trg_pl_solicitudes_after_delete`
AFTER DELETE ON `pl_solicitudes`
FOR EACH ROW
BEGIN
  INSERT INTO `pl_auditoria` (`tabla_nombre`, `registro_id`, `operacion`, `usuario_actor`, `datos_anteriores_json`)
  VALUES (
    'pl_solicitudes',
    CAST(OLD.id AS CHAR),
    'DELETE',
    COALESCE(@app_current_user, CURRENT_USER()),
    JSON_OBJECT(
      'codigo', OLD.codigo,
      'nivel_jerarquia', OLD.nivel_jerarquia,
      'titulo', OLD.titulo,
      'padre_id', OLD.padre_id,
      'epica_id', OLD.epica_id,
      'equipo_sistemas', OLD.equipo_sistemas
    )
  );
END$$

DROP TRIGGER IF EXISTS `trg_pl_solicitudes_epica_autoclose_upd`$$
CREATE TRIGGER `trg_pl_solicitudes_epica_autoclose_upd`
AFTER UPDATE ON `pl_solicitudes`
FOR EACH ROW
BEGIN
  DECLARE v_total INT DEFAULT 0;
  DECLARE v_abiertas INT DEFAULT 0;
  DECLARE v_old_total INT DEFAULT 0;
  DECLARE v_old_abiertas INT DEFAULT 0;

  IF NEW.nivel_jerarquia = 'tarea' AND NEW.epica_id IS NOT NULL THEN
    SELECT COUNT(*),
           SUM(CASE WHEN we.es_final = 0 THEN 1 ELSE 0 END)
      INTO v_total, v_abiertas
      FROM `pl_solicitudes` s
      INNER JOIN `pl_workflow_estados` we ON we.id = s.estado_id
     WHERE s.nivel_jerarquia = 'tarea' AND s.epica_id = NEW.epica_id;

    IF v_total > 0 AND COALESCE(v_abiertas, 0) = 0 THEN
      INSERT INTO `pl_epica_cierre_pendiente` (`epica_id`, `workflow_id`)
      VALUES (NEW.epica_id, NEW.workflow_id)
      ON DUPLICATE KEY UPDATE `actualizado_en` = CURRENT_TIMESTAMP;
    ELSE
      DELETE FROM `pl_epica_cierre_pendiente` WHERE `epica_id` = NEW.epica_id;
    END IF;
  END IF;

  IF OLD.nivel_jerarquia = 'tarea' AND OLD.epica_id IS NOT NULL AND (NEW.epica_id IS NULL OR OLD.epica_id <> NEW.epica_id) THEN
    SELECT COUNT(*),
           SUM(CASE WHEN we.es_final = 0 THEN 1 ELSE 0 END)
      INTO v_old_total, v_old_abiertas
      FROM `pl_solicitudes` s
      INNER JOIN `pl_workflow_estados` we ON we.id = s.estado_id
     WHERE s.nivel_jerarquia = 'tarea' AND s.epica_id = OLD.epica_id;

    IF v_old_total > 0 AND COALESCE(v_old_abiertas, 0) = 0 THEN
      INSERT INTO `pl_epica_cierre_pendiente` (`epica_id`, `workflow_id`)
      VALUES (OLD.epica_id, OLD.workflow_id)
      ON DUPLICATE KEY UPDATE `actualizado_en` = CURRENT_TIMESTAMP;
    END IF;
  END IF;
END$$

DROP TRIGGER IF EXISTS `trg_pl_solicitudes_epica_autoclose_del`$$
CREATE TRIGGER `trg_pl_solicitudes_epica_autoclose_del`
AFTER DELETE ON `pl_solicitudes`
FOR EACH ROW
BEGIN
  DECLARE v_total INT DEFAULT 0;
  DECLARE v_abiertas INT DEFAULT 0;

  IF OLD.nivel_jerarquia = 'tarea' AND OLD.epica_id IS NOT NULL THEN
    SELECT COUNT(*),
           SUM(CASE WHEN we.es_final = 0 THEN 1 ELSE 0 END)
      INTO v_total, v_abiertas
      FROM `pl_solicitudes` s
      INNER JOIN `pl_workflow_estados` we ON we.id = s.estado_id
     WHERE s.nivel_jerarquia = 'tarea' AND s.epica_id = OLD.epica_id;

    IF v_total > 0 AND COALESCE(v_abiertas, 0) = 0 THEN
      INSERT INTO `pl_epica_cierre_pendiente` (`epica_id`, `workflow_id`)
      VALUES (OLD.epica_id, OLD.workflow_id)
      ON DUPLICATE KEY UPDATE `actualizado_en` = CURRENT_TIMESTAMP;
    END IF;
  END IF;
END$$

DROP TRIGGER IF EXISTS `trg_pl_novedades_after_insert`$$
CREATE TRIGGER `trg_pl_novedades_after_insert`
AFTER INSERT ON `pl_novedades`
FOR EACH ROW
BEGIN
  INSERT INTO `pl_auditoria` (`tabla_nombre`, `registro_id`, `operacion`, `usuario_actor`, `datos_nuevos_json`)
  VALUES ('pl_novedades', CAST(NEW.id AS CHAR), 'INSERT', COALESCE(@app_current_user, CURRENT_USER()), JSON_OBJECT('solicitud_id', NEW.solicitud_id, 'tipo_novedad', NEW.tipo_novedad, 'visibilidad', NEW.visibilidad, 'horas_hombre', NEW.horas_hombre));
END$$

DROP TRIGGER IF EXISTS `trg_pl_novedades_after_update`$$
CREATE TRIGGER `trg_pl_novedades_after_update`
AFTER UPDATE ON `pl_novedades`
FOR EACH ROW
BEGIN
  IF OLD.contenido <> NEW.contenido THEN
    INSERT INTO `pl_auditoria` (`tabla_nombre`, `registro_id`, `operacion`, `usuario_actor`, `datos_anteriores_json`, `datos_nuevos_json`)
    VALUES (
      'pl_novedades',
      CAST(NEW.id AS CHAR),
      'UPDATE',
      COALESCE(@app_current_user, CURRENT_USER()),
      JSON_OBJECT('solicitud_id', OLD.solicitud_id, 'contenido', OLD.contenido),
      JSON_OBJECT('solicitud_id', NEW.solicitud_id, 'contenido', NEW.contenido)
    );
  END IF;
END$$

DROP TRIGGER IF EXISTS `trg_pl_objetivos_after_insert`$$
CREATE TRIGGER `trg_pl_objetivos_after_insert`
AFTER INSERT ON `pl_objetivos`
FOR EACH ROW
BEGIN
  INSERT INTO `pl_auditoria` (`tabla_nombre`, `registro_id`, `operacion`, `usuario_actor`, `datos_nuevos_json`)
  VALUES ('pl_objetivos', CAST(NEW.id AS CHAR), 'INSERT', COALESCE(@app_current_user, CURRENT_USER()), JSON_OBJECT('usuario_id', NEW.usuario_id, 'fecha_inicio', NEW.fecha_inicio, 'fecha_fin', NEW.fecha_fin, 'estado', NEW.estado, 'titulo', NEW.titulo));
END$$

DROP TRIGGER IF EXISTS `trg_pl_objetivos_after_update`$$
CREATE TRIGGER `trg_pl_objetivos_after_update`
AFTER UPDATE ON `pl_objetivos`
FOR EACH ROW
BEGIN
  INSERT INTO `pl_auditoria` (`tabla_nombre`, `registro_id`, `operacion`, `usuario_actor`, `datos_anteriores_json`, `datos_nuevos_json`)
  VALUES ('pl_objetivos', CAST(NEW.id AS CHAR), 'UPDATE', COALESCE(@app_current_user, CURRENT_USER()), JSON_OBJECT('estado', OLD.estado, 'progreso_porcentaje', OLD.progreso_porcentaje), JSON_OBJECT('estado', NEW.estado, 'progreso_porcentaje', NEW.progreso_porcentaje));
END$$

DROP TRIGGER IF EXISTS `trg_pl_usuario_roles_after_insert`$$
CREATE TRIGGER `trg_pl_usuario_roles_after_insert`
AFTER INSERT ON `pl_usuario_roles`
FOR EACH ROW
BEGIN
  INSERT INTO `pl_auditoria` (`tabla_nombre`, `registro_id`, `operacion`, `usuario_actor`, `datos_nuevos_json`)
  VALUES ('pl_usuario_roles', CONCAT(NEW.usuario_id, ':', NEW.rol_id), 'INSERT', COALESCE(@app_current_user, CURRENT_USER()), JSON_OBJECT('usuario_id', NEW.usuario_id, 'rol_id', NEW.rol_id));
END$$

DROP TRIGGER IF EXISTS `trg_pl_usuario_roles_after_delete`$$
CREATE TRIGGER `trg_pl_usuario_roles_after_delete`
AFTER DELETE ON `pl_usuario_roles`
FOR EACH ROW
BEGIN
  INSERT INTO `pl_auditoria` (`tabla_nombre`, `registro_id`, `operacion`, `usuario_actor`, `datos_anteriores_json`)
  VALUES ('pl_usuario_roles', CONCAT(OLD.usuario_id, ':', OLD.rol_id), 'DELETE', COALESCE(@app_current_user, CURRENT_USER()), JSON_OBJECT('usuario_id', OLD.usuario_id, 'rol_id', OLD.rol_id));
END$$

DROP TRIGGER IF EXISTS `trg_pl_configuraciones_after_update`$$
CREATE TRIGGER `trg_pl_configuraciones_after_update`
AFTER UPDATE ON `pl_configuraciones`
FOR EACH ROW
BEGIN
  INSERT INTO `pl_auditoria` (`tabla_nombre`, `registro_id`, `operacion`, `usuario_actor`, `datos_anteriores_json`, `datos_nuevos_json`)
  VALUES ('pl_configuraciones', OLD.clave, 'UPDATE', COALESCE(@app_current_user, CURRENT_USER()), JSON_OBJECT('valor_json', OLD.valor_json), JSON_OBJECT('valor_json', NEW.valor_json));
END$$

DELIMITER ;

SET FOREIGN_KEY_CHECKS = 1;
