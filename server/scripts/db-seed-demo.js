'use strict';

const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

const { getPool, withActorConnection } = require('../config/db');
const { tbl } = require('../config/tables');

async function seedDemo() {
  const pool = getPool();

  try {
    await withActorConnection('gabrielt@donyeyo.com.ar', async (conn) => {
      const [areas] = await conn.query(`SELECT id, codigo FROM ${tbl('areas')}`);
      const areaMap = Object.fromEntries(areas.map((a) => [a.codigo, a.id]));

      const [roles] = await conn.query(`SELECT id, codigo FROM ${tbl('roles')}`);
      const roleMap = Object.fromEntries(roles.map((r) => [r.codigo, r.id]));

      const [estados] = await conn.query(`SELECT id, codigo FROM ${tbl('workflow_estados')}`);
      const estMap = Object.fromEntries(estados.map((e) => [e.codigo, e.id]));

      const [tipos] = await conn.query(`SELECT id, codigo FROM ${tbl('tipos_solicitud')}`);
      const tipoMap = Object.fromEntries(tipos.map((t) => [t.codigo, t.id]));

      const demoUsers = [
        { email: 'gabrielt@donyeyo.com.ar', nombre: 'Gabriel Tonelli', area: 'SISTEMAS', cargo: 'Gerente de Sistemas', roles: ['software', 'sysadmin'] },
        { email: 'lucia.fernandez@donyeyo.com.ar', nombre: 'Lucía Fernández', area: 'SISTEMAS', cargo: 'Técnica Hardware, Redes e Infraestructura', roles: ['hardware'] },
        { email: 'martin.gomez@donyeyo.com.ar', nombre: 'Martín Gómez', area: 'SISTEMAS', cargo: 'Desarrollador Software y Consultoría', roles: ['software'] },
        { email: 'gerencia@donyeyo.com.ar', nombre: 'Laura Giménez', area: 'ADMINISTRACION', cargo: 'Gerencia General', roles: ['gerencia'] },
        { email: 'carlos.pereyra@donyeyo.com.ar', nombre: 'Carlos Pereyra', area: 'PRODUCCION', cargo: 'Jefe de Producción', roles: ['responsable'] },
        { email: 'ana.martinez@donyeyo.com.ar', nombre: 'Ana Martínez', area: 'PRODUCCION', cargo: 'Supervisora de Empaque', roles: ['solicitante'] },
        { email: 'sofia.ruiz@donyeyo.com.ar', nombre: 'Sofía Ruiz', area: 'ADMINISTRACION', cargo: 'Analista Contable', roles: ['solicitante'] },
        { email: 'roberto.diaz@donyeyo.com.ar', nombre: 'Roberto Díaz', area: 'ADMINISTRACION', cargo: 'Gerente Administrativo', roles: ['responsable'] },
        { email: 'diego.morales@donyeyo.com.ar', nombre: 'Diego Morales', area: 'LOGISTICA', cargo: 'Coordinador de Depósito', roles: ['responsable'] }
      ];

      const userIdMap = {};
      for (const u of demoUsers) {
        await conn.query(
          `INSERT INTO ${tbl('usuarios')} (email, nombre, area_id, cargo, activo)
           VALUES (?, ?, ?, ?, 1)
           ON DUPLICATE KEY UPDATE nombre = VALUES(nombre), area_id = VALUES(area_id), cargo = VALUES(cargo)`,
          [u.email, u.nombre, areaMap[u.area] || null, u.cargo]
        );
        const [[row]] = await conn.query(`SELECT id FROM ${tbl('usuarios')} WHERE email = ?`, [u.email]);
        userIdMap[u.email] = row.id;
        for (const rc of u.roles) {
          if (roleMap[rc]) {
            await conn.query(`INSERT IGNORE INTO ${tbl('usuario_roles')} (usuario_id, rol_id) VALUES (?, ?)`, [row.id, roleMap[rc]]);
          }
        }
      }

      // Asociaciones colaborador -> líder notificado
      await conn.query(
        `INSERT IGNORE INTO ${tbl('usuario_notificadores')} (usuario_id, notificado_usuario_id, area_id, requiere_aprobacion, notificar_creacion, notificar_respuestas)
         VALUES (?, ?, ?, 1, 1, 1), (?, ?, ?, 1, 1, 1)`,
        [
          userIdMap['ana.martinez@donyeyo.com.ar'], userIdMap['carlos.pereyra@donyeyo.com.ar'], areaMap.PRODUCCION,
          userIdMap['sofia.ruiz@donyeyo.com.ar'], userIdMap['roberto.diaz@donyeyo.com.ar'], areaMap.ADMINISTRACION
        ]
      );

      // Reglas de aprobación
      await conn.query(
        `INSERT IGNORE INTO ${tbl('reglas_aprobacion')} (id, area_id, usuario_id, tipo_solicitud_id, aprobador_usuario_id, requiere_aprobacion, orden_aprobacion, activo)
         VALUES (1, ?, NULL, ?, ?, 1, 1, 1), (2, ?, ?, NULL, ?, 1, 1, 1)`,
        [
          areaMap.PRODUCCION, tipoMap.NUEVO_PROYECTO, userIdMap['carlos.pereyra@donyeyo.com.ar'],
          areaMap.ADMINISTRACION, userIdMap['sofia.ruiz@donyeyo.com.ar'], userIdMap['roberto.diaz@donyeyo.com.ar']
        ]
      );

      // Limpiar transaccionales previos si hubiera antes de re-sembrar demo
      const [[existingCount]] = await conn.query(`SELECT COUNT(*) AS cnt FROM ${tbl('solicitudes')}`);
      if (existingCount.cnt > 0) {
        console.log(`[db:seed-demo] Ya existen ${existingCount.cnt} solicitudes. Omitiendo duplicación (usá npm run db:reset-demo primero si querés reiniciar).`);
        return;
      }

      // Sprints por equipo de Sistemas
      const sprints = [
        ['SPR-SW-2026-11', 'Sprint 11 · Noviembre (Desarrollo)', 'software', 'Cierre automatización de remitos', '2026-11-16', '2026-11-29', 'cerrado'],
        ['SPR-SW-2026-12', 'Sprint 12 · Diciembre (Desarrollo)', 'software', 'Lanzamiento portal DY Planner y API SharePoint', '2026-12-07', '2026-12-20', 'activo'],
        ['SPR-SW-2027-01', 'Sprint 13 · Enero 2027 (Desarrollo)', 'software', 'Integración ERP Finnegans y tablero gerencial', '2027-01-04', '2027-01-17', 'planificado'],
        ['SPR-HW-2026-12', 'Sprint 12 · Diciembre (Técnico)', 'hardware', 'Estabilización Wi-Fi planta e impresoras Zebra', '2026-12-07', '2026-12-20', 'activo']
      ];
      const sprintIdMap = {};
      for (const [cod, nom, eq, obj, ini, fin, est] of sprints) {
        const [res] = await conn.query(
          `INSERT INTO ${tbl('sprints')} (codigo, nombre, equipo_sistemas, objetivo_sprint, fecha_inicio, fecha_fin, estado, creado_por_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [cod, nom, eq, obj, ini, fin, est, userIdMap['gabrielt@donyeyo.com.ar']]
        );
        sprintIdMap[cod] = res.insertId;
      }

      // Objetivos con fechas de inicio, múltiples propietarios y log de novedades
      const nowDate = new Date();
      const anioActual = nowDate.getFullYear();
      const mesActual = nowDate.getMonth() + 1;
      const inicioMesActual = `${anioActual}-${String(mesActual).padStart(2, '0')}-01`;
      const prevMonthDate = new Date(anioActual, mesActual - 2, 1);
      const inicioMesPrev = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, '0')}-01`;

      const objetivos = [
        [
          [userIdMap['gabrielt@donyeyo.com.ar'], userIdMap['martin.gomez@donyeyo.com.ar']],
          inicioMesPrev, null,
          'Lanzamiento integral DY Planner en Don Yeyo',
          'Unificar mesa de ayuda y gestión de proyectos con trazabilidad completa',
          40, 'En Progreso', 70,
          'Plataforma desplegada en Netlify y RDS. Restan ajustes de UX solicitados por gerencia.'
        ],
        [
          [userIdMap['gabrielt@donyeyo.com.ar'], userIdMap['lucia.fernandez@donyeyo.com.ar']],
          inicioMesActual, null,
          'Modernización infraestructura y etiquetado Planta',
          'Eliminar paradas de línea por fallas de etiquetadoras y red Wi-Fi',
          35, 'En Progreso', 45,
          'Relevamiento en Empaque Línea 2 y medición Wi-Fi en Portón 3 completados.'
        ],
        [
          [userIdMap['gabrielt@donyeyo.com.ar']],
          inicioMesActual, null,
          'Integración automática de conciliación Finnegans',
          'Automatizar reportes semanales de tesorería y facturación',
          25, 'Pendiente', 15,
          'Pendiente de aprobación del requerimiento DY-0006 por Administración.'
        ],
        [
          [userIdMap['martin.gomez@donyeyo.com.ar'], userIdMap['gabrielt@donyeyo.com.ar']],
          inicioMesPrev, null,
          'Módulo API e integraciones SharePoint / Teams',
          'Consolidar conectores Power Automate sin storage local',
          50, 'En Pruebas', 85,
          'Flows de subida y descarga probados con éxito.'
        ],
        [
          [userIdMap['lucia.fernandez@donyeyo.com.ar']],
          inicioMesActual, null,
          'Cumplimiento SLA > 95% en Mesa de Ayuda & Hardware',
          'Reducir tiempo de primera respuesta a menos de 2 horas',
          50, 'En Progreso', 80,
          'Promedio de primera respuesta en 1h 20m durante las últimas 2 semanas.'
        ]
      ];
      const objIds = [];
        for (const [owners, fInicio, fFin, tit, desc, peso, est, prog, novInicial] of objetivos) {
          const dt = new Date(`${fInicio}T00:00:00`);
          const eqObj = owners.includes(userIdMap['lucia.fernandez@donyeyo.com.ar']) && !owners.includes(userIdMap['martin.gomez@donyeyo.com.ar'])
            ? 'hardware'
            : 'software';
          const [res] = await conn.query(
            `INSERT INTO ${tbl('objetivos')} (usuario_id, equipo_sistemas, anio, mes, fecha_inicio, fecha_fin, titulo, descripcion, peso_porcentaje, estado, progreso_porcentaje, creado_por_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [owners[0], eqObj, dt.getFullYear(), dt.getMonth() + 1, fInicio, fFin, tit, desc, peso, est, prog, userIdMap['gabrielt@donyeyo.com.ar']]
          );
        const objId = res.insertId;
        objIds.push(objId);
        for (const uid of owners) {
          await conn.query(`INSERT IGNORE INTO ${tbl('objetivo_propietarios')} (objetivo_id, usuario_id) VALUES (?, ?)`, [objId, uid]);
        }
        if (novInicial) {
          await conn.query(
            `INSERT INTO ${tbl('objetivo_novedades')} (objetivo_id, autor_id, contenido, progreso_porcentaje, estado_objetivo) VALUES (?, ?, ?, ?, ?)`,
            [objId, owners[0], novInicial, prog, est]
          );
        }
      }

      // Solicitudes, Épicas, Tareas y Subtareas realistas
      const items = [
        {
          codigo: 'DY-0001', nivel: 'epica', tipo: 'EPICA', cat: 4, area: 'SISTEMAS',
          sol: 'gabrielt@donyeyo.com.ar', asig: 'gabrielt@donyeyo.com.ar', sprint: 'SPR-2026-12', obj: objIds[0], estado: 'EN_PROGRESO',
          titulo: 'Implementación Portal Unificado DY Planner',
          desc: 'Centralizar solicitudes de soporte, aprobaciones de líderes, backlog, Kanban y reportes ejecutivos.',
          dyn: { sponsor_area: 'Dirección / Sistemas', hito_clave: 'Go-live Enero 2027' },
          pu: 'alta', ps: 'critica', just: 'Objetivo estratégico principal de Sistemas Q1 2027.', est_aprob: 'no_requerida', est_h: 80, reg_h: 24
        },
        {
          codigo: 'DY-0002', nivel: 'tarea', tipo: 'TAREA', cat: 4, area: 'SISTEMAS', epicaIdx: 0, padreIdx: 0,
          sol: 'gabrielt@donyeyo.com.ar', asig: 'martin.gomez@donyeyo.com.ar', sprint: 'SPR-2026-12', obj: objIds[0], estado: 'EN_PROGRESO',
          titulo: 'Integración adjuntos SharePoint vía Power Automate',
          desc: 'Subir y recuperar fotos y documentos directamente desde SharePoint sin guardar archivos en el servidor.',
          dyn: { componente: 'Backend sharepointService + attachmentService' },
          pu: 'alta', ps: 'alta', just: 'Indispensable para deploy serverless en Netlify.', est_aprob: 'no_requerida', est_h: 16, reg_h: 6.5
        },
        {
          codigo: 'DY-0003', nivel: 'subtarea', tipo: 'SUBTAREA', cat: 4, area: 'SISTEMAS', epicaIdx: 0, padreIdx: 1,
          sol: 'martin.gomez@donyeyo.com.ar', asig: 'martin.gomez@donyeyo.com.ar', sprint: 'SPR-2026-12', obj: objIds[3], estado: 'RESUELTA',
          titulo: 'Validación anti-ejecutables (.exe y magic bytes MZ)',
          desc: 'Bloquear ejecutables y dobles extensiones antes de enviar al flujo de Power Automate.',
          dyn: {},
          pu: 'alta', ps: 'alta', just: 'Requisito de ciberseguridad corporativa.', est_aprob: 'no_requerida', est_h: 4, reg_h: 4
        },
        {
          codigo: 'DY-0004', nivel: 'solicitud', tipo: 'SOPORTE_HARDWARE', cat: 2, area: 'PRODUCCION',
          sol: 'ana.martinez@donyeyo.com.ar', asig: 'lucia.fernandez@donyeyo.com.ar', sprint: 'SPR-2026-12', obj: objIds[1], estado: 'EN_PROGRESO',
          titulo: 'Impresora Zebra Línea 2 desalinea etiquetas de despacho',
          desc: 'Al imprimir lotes de productos en línea 2 el código de barras queda cortado en el margen derecho.',
          dyn: { tipo_equipo: 'Impresora / Etiquetadora', codigo_inventario: 'DY-ZEB-008', ubicacion_fisica: 'Planta - Empaque Línea 2', equipo_operativo: 'Funciona con fallas' },
          pu: 'critica', ps: 'critica', just: 'Impacta despacho diario y objetivo de continuidad en Planta.', est_aprob: 'aprobada', aprob: 'carlos.pereyra@donyeyo.com.ar', est_h: 4, reg_h: 1.5
        },
        {
          codigo: 'DY-0005', nivel: 'solicitud', tipo: 'SOPORTE_SOFTWARE', cat: 1, area: 'ADMINISTRACION',
          sol: 'sofia.ruiz@donyeyo.com.ar', asig: 'martin.gomez@donyeyo.com.ar', sprint: 'SPR-2026-12', obj: objIds[2], estado: 'REVISION',
          titulo: 'Error al exportar retenciones IIBB desde Finnegans',
          desc: 'El aplicativo arroja timeout cuando el rango supera los 500 comprobantes mensuales.',
          dyn: { sistema_afectado: 'ERP Finnegans', modulo_pantalla: 'Impuestos / Retenciones', usuarios_impactados: 'Mi sector', pasos_reproducir: 'Seleccionar mes completo y presionar Exportar TXT' },
          pu: 'alta', ps: 'alta', just: 'Vencimiento impositivo próximo.', est_aprob: 'aprobada', aprob: 'roberto.diaz@donyeyo.com.ar', est_h: 8, reg_h: 5.5
        },
        {
          codigo: 'DY-0006', nivel: 'solicitud', tipo: 'NUEVO_PROYECTO', cat: 4, area: 'ADMINISTRACION',
          sol: 'sofia.ruiz@donyeyo.com.ar', asig: null, sprint: null, obj: objIds[2], estado: 'PEND_APROBACION',
          titulo: 'Conciliación bancaria automática semanal',
          desc: 'Automatizar el cruce de extractos bancarios contra cobranzas y órdenes de pago.',
          dyn: { objetivo_negocio: 'Ahorrar 6 hs semanales de control manual', impacto_estimado: 'Alto - Estratégico / Regulatorio', frecuencia_uso: 'Semanal' },
          pu: 'alta', ps: null, just: null, est_aprob: 'pendiente', est_h: 24, reg_h: 0
        },
        {
          codigo: 'DY-0007', nivel: 'solicitud', tipo: 'INFRAESTRUCTURA', cat: 3, area: 'LOGISTICA',
          sol: 'diego.morales@donyeyo.com.ar', asig: 'lucia.fernandez@donyeyo.com.ar', sprint: 'SPR-2026-12', obj: objIds[1], estado: 'ANALISIS',
          titulo: 'Ampliación cobertura Wi-Fi en Playa de Carga Norte',
          desc: 'Los colectores de código de barras pierden señal al escanear pallets en el portón 3.',
          dyn: { tipo_requerimiento: 'Wi-Fi / Conectividad', usuario_beneficiario: 'Equipo Expedición Depósito', alcance_temporal: 'Permanente' },
          pu: 'alta', ps: 'alta', just: 'Causa demoras en confirmación de hojas de ruta.', est_aprob: 'no_requerida', est_h: 12, reg_h: 2
        },
        {
          codigo: 'DY-0008', nivel: 'solicitud', tipo: 'SOPORTE_HARDWARE', cat: 2, area: 'COMERCIAL',
          sol: 'roberto.diaz@donyeyo.com.ar', asig: 'lucia.fernandez@donyeyo.com.ar', sprint: 'SPR-2026-11', obj: null, estado: 'RESUELTA',
          titulo: 'Reemplazo batería notebook gerencia comercial',
          desc: 'La batería actual no retiene carga más de 15 minutos durante reuniones.',
          dyn: { tipo_equipo: 'Notebook / PC', codigo_inventario: 'DY-NB-019', ubicacion_fisica: 'Oficinas Centrales - Piso 1', equipo_operativo: 'Sí, preventivo' },
          pu: 'media', ps: 'baja', just: 'Mantenimiento programado.', est_aprob: 'no_requerida', est_h: 2, reg_h: 2
        },
        {
          codigo: 'DY-0009', nivel: 'epica', tipo: 'EPICA', cat: 4, area: 'PRODUCCION',
          sol: 'carlos.pereyra@donyeyo.com.ar', asig: 'gabrielt@donyeyo.com.ar', sprint: 'SPR-2027-01', obj: objIds[1], estado: 'ANALISIS',
          titulo: 'Trazabilidad digital de pesajes en líneas de producción',
          desc: 'Integrar balanzas industriales con el sistema de planta para registro automático de lotes.',
          dyn: { sponsor_area: 'Carlos Pereyra', hito_clave: 'Piloto Línea 1 en Febrero 2027' },
          pu: 'alta', ps: 'alta', just: 'Reduce merma y errores de tipeo.', est_aprob: 'aprobada', aprob: 'carlos.pereyra@donyeyo.com.ar', est_h: 60, reg_h: 3
        },
        {
          codigo: 'DY-0010', nivel: 'tarea', tipo: 'TAREA', cat: 4, area: 'PRODUCCION', epicaIdx: 8, padreIdx: 8,
          sol: 'gabrielt@donyeyo.com.ar', asig: 'martin.gomez@donyeyo.com.ar', sprint: 'SPR-2027-01', obj: objIds[1], estado: 'BLOQUEADA',
          titulo: 'Relevar protocolo serie RS-232 de balanza principal',
          desc: 'Documentar tramas enviadas por el indicador de peso para el servicio colector.',
          dyn: { componente: 'Daemon Balanzas Python' },
          pu: 'media', ps: 'media', just: 'Bloqueada hasta recibir adaptador USB-Serial industrial.', est_aprob: 'no_requerida', est_h: 8, reg_h: 1
        },
        {
          codigo: 'DY-0011', nivel: 'solicitud', tipo: 'SOPORTE_SOFTWARE', cat: 1, area: 'LOGISTICA',
          sol: 'diego.morales@donyeyo.com.ar', asig: 'lucia.fernandez@donyeyo.com.ar', sprint: null, obj: objIds[4], estado: 'NUEVA',
          titulo: 'Alta de usuario en App Logística para nuevo chofer',
          desc: 'Se incorpora chofer turno mañana a partir del lunes, requiere acceso con cuenta @donyeyo.com.ar.',
          dyn: { sistema_afectado: 'Otro', modulo_pantalla: 'DY Logística Mobile', usuarios_impactados: 'Solo yo', pasos_reproducir: 'Alta de legajo 34120' },
          pu: 'media', ps: null, just: null, est_aprob: 'no_requerida', est_h: 1, reg_h: 0
        },
        {
          codigo: 'DY-0012', nivel: 'solicitud', tipo: 'INFRAESTRUCTURA', cat: 3, area: 'ADMINISTRACION',
          sol: 'sofia.ruiz@donyeyo.com.ar', asig: null, sprint: null, obj: null, estado: 'PEND_APROBACION',
          titulo: 'Acceso VPN para cierre contable remoto',
          desc: 'Solicito habilitación de cliente VPN corporativo para guardias de cierre mensual.',
          dyn: { tipo_requerimiento: 'VPN / Acceso remoto', usuario_beneficiario: 'sofia.ruiz@donyeyo.com.ar', alcance_temporal: 'Permanente' },
          pu: 'media', ps: null, just: null, est_aprob: 'pendiente', est_h: 2, reg_h: 0
        }
      ];

      const createdIds = [];
      for (const it of items) {
        const padreId = it.padreIdx !== undefined ? createdIds[it.padreIdx] : null;
        const epicaId = it.epicaIdx !== undefined ? createdIds[it.epicaIdx] : null;
        const equipo = it.tipo === 'SOPORTE_HARDWARE' || it.tipo === 'INFRAESTRUCTURA' ? 'hardware' : 'software';
        const resolvedSprintCode = it.sprint
          ? (it.sprint === 'SPR-2026-12'
              ? (equipo === 'hardware' ? 'SPR-HW-2026-12' : 'SPR-SW-2026-12')
              : it.sprint === 'SPR-2026-11'
                ? 'SPR-SW-2026-11'
                : 'SPR-SW-2027-01')
          : null;
        const [res] = await conn.query(
          `INSERT INTO ${tbl('solicitudes')}
             (codigo, equipo_sistemas, nivel_jerarquia, padre_id, epica_id, tipo_solicitud_id, categoria_id, area_id,
              solicitante_id, asignado_a_id, creado_por_id, sprint_id, objetivo_id, workflow_id, estado_id,
              titulo, descripcion, datos_dinamicos_json, prioridad_usuario, prioridad_sistemas, justificacion_prioridad,
              requiere_aprobacion, estado_aprobacion, aprobado_por_id, estimacion_horas, horas_registradas, fecha_limite_sla)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 48 HOUR))`,
          [
            it.codigo, equipo, it.nivel, padreId, epicaId, tipoMap[it.tipo], it.cat, areaMap[it.area],
            userIdMap[it.sol], it.asig ? userIdMap[it.asig] : null, userIdMap[it.sol],
            resolvedSprintCode ? sprintIdMap[resolvedSprintCode] : null, it.obj || null, estMap[it.estado],
            it.titulo, it.desc, JSON.stringify(it.dyn), it.pu, it.ps, it.just,
            it.est_aprob !== 'no_requerida' ? 1 : 0, it.est_aprob,
            it.aprob ? userIdMap[it.aprob] : null, it.est_h, it.reg_h
          ]
        );
        createdIds.push(res.insertId);
        if (it.obj) {
          await conn.query(`INSERT IGNORE INTO ${tbl('objetivo_solicitudes')} (objetivo_id, solicitud_id) VALUES (?, ?)`, [it.obj, res.insertId]);
        }
      }

      // Relaciones entre tareas (bloqueos)
      await conn.query(
        `INSERT IGNORE INTO ${tbl('solicitud_relaciones')} (solicitud_origen_id, solicitud_destino_id, tipo_relacion, creado_por_id)
         VALUES (?, ?, 'bloquea', ?), (?, ?, 'es_bloqueada_por', ?), (?, ?, 'depende_de', ?)`,
        [
          createdIds[2], createdIds[1], userIdMap['gabrielt@donyeyo.com.ar'],
          createdIds[1], createdIds[2], userIdMap['gabrielt@donyeyo.com.ar'],
          createdIds[9], createdIds[8], userIdMap['gabrielt@donyeyo.com.ar']
        ]
      );

      // Novedades realistas con horas hombre y notas privadas
      const novs = [
        [createdIds[0], 'avance', 'publica', 'gabrielt@donyeyo.com.ar', 'Definida arquitectura base React + Express + MySQL con prefijo pl_ y seguridad centralizada.', 8.0],
        [createdIds[0], 'avance', 'publica', 'martin.gomez@donyeyo.com.ar', 'Implementados tableros Kanban, Backlog, Objetivos mensuales y Reportes gerenciales.', 16.0],
        [createdIds[1], 'avance', 'publica', 'martin.gomez@donyeyo.com.ar', 'Servicio Power Automate SharePoint listo para recibir URLs de flujos.', 6.5],
        [createdIds[3], 'respuesta_sistemas', 'publica', 'lucia.fernandez@donyeyo.com.ar', 'Hola Ana, ya pasamos por Empaque Línea 2. Recalibramos el sensor de gap de la Zebra y estamos monitoreando los próximos 20 pallets.', 1.0],
        [createdIds[3], 'nota_interna', 'interna', 'lucia.fernandez@donyeyo.com.ar', 'Nota interna IT: pedir rodillo de repuesto ZT230 para tener en stock preventivo.', 0.5],
        [createdIds[4], 'respuesta_sistemas', 'publica', 'martin.gomez@donyeyo.com.ar', 'Sofía, optimizamos la consulta de retenciones paginando de a 200 registros. Podés validarlo en entorno de prueba.', 5.5],
        [createdIds[6], 'avance', 'publica', 'lucia.fernandez@donyeyo.com.ar', 'Medición de señal realizada en Portón 3 (-78 dBm). Se presupuestó nuevo Access Point exterior.', 2.0],
        [createdIds[9], 'nota_interna', 'interna', 'martin.gomez@donyeyo.com.ar', 'Esperando entrega de conversor industrial MOXA USB-RS232 comprado por pañol.', 1.0]
      ];
      for (const [sid, tipoNov, vis, autorEmail, contenido, hh] of novs) {
        await conn.query(
          `INSERT INTO ${tbl('novedades')} (solicitud_id, tipo_novedad, visibilidad, autor_id, contenido, horas_hombre) VALUES (?, ?, ?, ?, ?, ?)`,
          [sid, tipoNov, vis, userIdMap[autorEmail], contenido, hh]
        );
      }

      console.log(`[db:seed-demo] OK — ${demoUsers.length} usuarios, ${sprints.length} sprints, ${objetivos.length} objetivos, ${items.length} solicitudes y ${novs.length} novedades cargadas.`);
    }, { transactional: true });
  } finally {
    await pool.end();
  }
}

seedDemo().catch((err) => {
  console.error('[db:seed-demo] Error:', err.message);
  process.exit(1);
});
