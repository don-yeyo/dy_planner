export async function setupMockApi(page, { userRoleMode = 'systems' } = {}) {
  const usersMap = {
    solicitante: {
      id: 5,
      email: 'operario@donyeyo.com.ar',
      nombre: 'Ana Martínez',
      area_id: 2,
      area_nombre: 'Producción y Planta',
      roles: ['solicitante'],
      rol: 'solicitante',
      rol_base: 'solicitante',
      equipo_sistemas: null,
      es_equipo_sistemas: false,
      es_sysadmin: false,
      es_gerencia: false,
      es_lider: false,
      pendientes_aprobacion_count: 0,
      activo: true
    },
    responsable: {
      id: 4,
      email: 'jefe.produccion@donyeyo.com.ar',
      nombre: 'Carlos Pereyra',
      area_id: 2,
      area_nombre: 'Producción y Planta',
      roles: ['responsable'],
      rol: 'responsable',
      rol_base: 'responsable',
      equipo_sistemas: null,
      es_equipo_sistemas: false,
      es_sysadmin: false,
      es_gerencia: false,
      es_lider: true,
      pendientes_aprobacion_count: 1,
      activo: true
    },
    software: {
      id: 2,
      email: 'dev@donyeyo.com.ar',
      nombre: 'Martín Gómez',
      area_id: 1,
      area_nombre: 'Sistemas y Tecnología',
      roles: ['software'],
      rol: 'software',
      rol_base: 'software',
      equipo_sistemas: 'software',
      es_equipo_sistemas: true,
      es_sysadmin: false,
      es_gerencia: false,
      es_lider: false,
      pendientes_aprobacion_count: 1,
      activo: true
    },
    gerencia: {
      id: 8,
      email: 'gerencia@donyeyo.com.ar',
      nombre: 'Laura Giménez',
      area_id: 3,
      area_nombre: 'Administración y Finanzas',
      roles: ['gerencia'],
      rol: 'gerencia',
      rol_base: 'gerencia',
      equipo_sistemas: null,
      es_equipo_sistemas: false,
      es_sysadmin: false,
      es_gerencia: true,
      es_lider: false,
      pendientes_aprobacion_count: 1,
      activo: true
    },
    hardware: {
      id: 3,
      email: 'soporte@donyeyo.com.ar',
      nombre: 'Lucía Fernández',
      area_id: 1,
      area_nombre: 'Sistemas y Tecnología',
      roles: ['hardware'],
      rol: 'hardware',
      rol_base: 'hardware',
      equipo_sistemas: 'hardware',
      es_equipo_sistemas: true,
      es_sysadmin: false,
      es_gerencia: false,
      es_lider: false,
      pendientes_aprobacion_count: 0,
      activo: true
    },
    systems: {
      id: 1,
      email: 'gabriel@donyeyo.com.ar',
      nombre: 'Gabriel Tonelli',
      area_id: 1,
      area_nombre: 'Sistemas y Tecnología',
      roles: ['software', 'sysadmin'],
      rol: 'sysadmin',
      rol_base: 'software',
      equipo_sistemas: 'software',
      es_equipo_sistemas: true,
      es_sysadmin: true,
      es_gerencia: false,
      es_lider: true,
      pendientes_aprobacion_count: 2,
      activo: true
    }
  };

  const user = usersMap[userRoleMode] || usersMap.systems;

  const user2 = {
    id: 2,
    email: 'dev@donyeyo.com.ar',
    nombre: 'Martín Gómez',
    area_id: 1,
    area_nombre: 'Sistemas y Tecnología',
    roles: ['software'],
    rol: 'software',
    rol_base: 'software',
    equipo_sistemas: 'software',
    es_equipo_sistemas: true,
    es_sysadmin: false,
    es_gerencia: false,
    es_lider: false,
    activo: true
  };

  const userHw = usersMap.hardware;
  const mockUsuarios = [usersMap.systems, user2, userHw, usersMap.gerencia, usersMap.solicitante];

  const catalogos = {
    areas: [
      { id: 1, codigo: 'SISTEMAS', nombre: 'Sistemas y Tecnología', activo: true },
      { id: 2, codigo: 'PRODUCCION', nombre: 'Producción y Planta', activo: true },
      { id: 3, codigo: 'ADMINISTRACION', nombre: 'Administración y Finanzas', activo: true }
    ],
    roles: [
      { id: 1, codigo: 'solicitante', nombre: 'Solicitante' },
      { id: 2, codigo: 'responsable', nombre: 'Responsable' },
      { id: 3, codigo: 'hardware', nombre: 'Hardware, Redes e Infraestructura' },
      { id: 4, codigo: 'software', nombre: 'Software y Consultoría' },
      { id: 5, codigo: 'gerencia', nombre: 'Gerencia' },
      { id: 6, codigo: 'sysadmin', nombre: 'Sysadmin' }
    ],
    equipos_sistemas: [
      { code: 'software', label: 'Software y Consultoría', shortLabel: 'Desarrollo', pluralShort: 'Desarrolladores' },
      { code: 'hardware', label: 'Hardware, Redes e Infraestructura', shortLabel: 'Técnico', pluralShort: 'Técnicos' }
    ],
    tipos_solicitud: [
      {
        id: 1,
        codigo: 'SOPORTE_SOFTWARE',
        nombre: 'Soporte de Software / ERP',
        categoria: 'software',
        workflow_id: 1,
        sla_horas_objetivo: 16,
        requiere_aprobacion_default: false,
        esquema_campos_json: [
          { key: 'sistema_afectado', label: 'Sistema / Aplicación afectada', type: 'select', required: true, options: ['ERP Finnegans', 'DY Shigma'] },
          { key: 'usuarios_impactados', label: 'Cantidad de usuarios impactados', type: 'select', required: true, options: ['Solo yo', 'Mi sector', 'Toda la empresa'] },
          { key: 'modulo_pantalla', label: 'Módulo o pantalla', type: 'text', required: false, placeholder: 'Facturación' }
        ]
      },
      {
        id: 2,
        codigo: 'SOPORTE_HARDWARE',
        nombre: 'Soporte y Mantenimiento de Hardware',
        categoria: 'hardware',
        workflow_id: 1,
        sla_horas_objetivo: 24,
        requiere_aprobacion_default: false,
        esquema_campos_json: [
          { key: 'ubicacion_fisica', label: 'Ubicación física', type: 'text', required: true, placeholder: 'Planta Línea 2' }
        ]
      },
      {
        id: 6,
        codigo: 'TAREA',
        nombre: 'Tarea Técnica / Operativa',
        categoria: 'proyecto',
        workflow_id: 1,
        sla_horas_objetivo: 48,
        requiere_aprobacion_default: false,
        esquema_campos_json: []
      },
      {
        id: 7,
        codigo: 'SUBTAREA',
        nombre: 'Subtarea',
        categoria: 'proyecto',
        workflow_id: 1,
        sla_horas_objetivo: 24,
        requiere_aprobacion_default: false,
        esquema_campos_json: []
      }
    ],
    workflow_estados: [
      { id: 1, codigo: 'NUEVA', nombre: 'Nueva', tipo_estado: 'pendiente', color_hex: '#64748b', orden: 1, visible_en_kanban: true },
      { id: 3, codigo: 'ANALISIS', nombre: 'En Análisis', tipo_estado: 'en_curso', color_hex: '#0284c7', orden: 3, visible_en_kanban: true },
      { id: 4, codigo: 'EN_PROGRESO', nombre: 'En Progreso', tipo_estado: 'en_curso', color_hex: '#2563eb', orden: 4, visible_en_kanban: true },
      { id: 7, codigo: 'RESUELTA', nombre: 'Resuelta / Cerrada', tipo_estado: 'completado', color_hex: '#10b981', orden: 7, visible_en_kanban: true }
    ],
    sprints: [
      { id: 1, codigo: 'SPR-2026-12', nombre: 'Sprint 12 · Cierre Diciembre', equipo_sistemas: 'software', objetivo_sprint: 'Estabilizar portal', fecha_inicio: '2026-12-07', fecha_fin: '2026-12-20', estado: 'activo', total_items: 2, completadas: 0 }
    ],
    objetivo_estados: ['Pendiente', 'En Progreso', 'Standby', 'Bloqueado', 'En Pruebas', 'Completado', 'Descartado'],
    tecnicos: [usersMap.systems, user2, userHw],
    usuarios_basicos: [usersMap.systems, user2, userHw]
  };

  const solicitudes = [
    {
      id: 1,
      codigo: 'DY-0001',
      nivel_jerarquia: 'tarea',
      tipo_solicitud_id: 6,
      tipo_nombre: 'Tarea Técnica / Operativa',
      tipo_categoria: 'proyecto',
      equipo_sistemas: 'software',
      area_id: 1,
      area_nombre: 'Sistemas y Tecnología',
      estado_id: 4,
      estado_codigo: 'EN_PROGRESO',
      estado_nombre: 'En Progreso',
      estado_color: '#2563eb',
      estado_es_final: false,
      prioridad_usuario: 'alta',
      prioridad_sistemas: 'critica',
      estado_aprobacion: 'no_requerida',
      solicitante_id: 1,
      solicitante_nombre: 'Gabriel Tonelli',
      asignado_a_id: 1,
      asignado_nombre: 'Gabriel Tonelli',
      sprint_id: 1,
      epica_id: 10,
      epica_codigo: 'DY-0010',
      epica_titulo: 'Épica Transformación Digital',
      orden_kanban: 1,
      orden_backlog: 1,
      titulo: 'Implementación Portal DY Planner',
      descripcion: 'Portal unificado de soporte y proyectos.',
      horas_registradas: 12,
      creado_en: '2026-12-16 09:15:00',
      actualizado_en: '2026-12-17 18:30:00',
      cantidad_novedades: 3,
      subtareas_total: 2,
      subtareas_completadas: 1,
      checklist_total: 2,
      checklist_completados: 1,
      checklist: [
        { id: 1, solicitud_id: 1, texto: 'Configurar SSO', completado: true, orden: 1 },
        { id: 2, solicitud_id: 1, texto: 'Validar métricas', completado: false, orden: 2 }
      ],
      datos_dinamicos_json: { sistema_afectado: 'DY Shigma' },
      subtareas: [
        { id: 101, codigo: 'DY-0101', nivel_jerarquia: 'subtarea', padre_id: 1, titulo: 'Configurar SSO', estado_id: 7, estado_nombre: 'Resuelta / Cerrada', estado_color: '#10b981', estado_es_final: true, prioridad_usuario: 'media', asignado_nombre: 'Gabriel Tonelli', cantidad_novedades: 1 },
        { id: 102, codigo: 'DY-0102', nivel_jerarquia: 'subtarea', padre_id: 1, titulo: 'Validar métricas', estado_id: 4, estado_nombre: 'En Progreso', estado_color: '#2563eb', estado_es_final: false, prioridad_usuario: 'media', asignado_nombre: 'Martín Gómez', cantidad_novedades: 0 }
      ],
      relaciones: [
        {
          id: 1,
          solicitud_origen_id: 1,
          solicitud_destino_id: 2,
          tipo_relacion: 'relacionada_con',
          destino_codigo: 'DY-0002',
          destino_titulo: 'Consulta permisos carpeta compartida',
          destino_estado_nombre: 'Nueva',
          destino_estado_color: '#64748b',
          puede_ver_destino: true
        }
      ],
      novedades: [
        { id: 1, autor_id: 5, tipo_novedad: 'mensaje_usuario', visibilidad: 'publica', autor_nombre: 'Ana Martínez', contenido: 'Consulta inicial histórica', horas_hombre: 0, creado_en: '2026-12-16T12:15:00.000Z', actualizado_en: '2026-12-16T12:15:00.000Z', adjuntos: [] },
        { id: 2, autor_id: 1, tipo_novedad: 'avance', visibilidad: 'publica', autor_nombre: 'Gabriel Tonelli', contenido: 'Avance con **negrita** y __subrayado__', horas_hombre: 2, creado_en: new Date().toISOString(), actualizado_en: new Date().toISOString(), adjuntos: [] },
        { id: 3, autor_id: 1, tipo_novedad: 'respuesta_sistemas', visibilidad: 'publica', autor_nombre: 'Gabriel Tonelli', contenido: 'Avance inicial OK', horas_hombre: 1, creado_en: new Date().toISOString(), actualizado_en: new Date().toISOString(), adjuntos: [] }
      ],
      ultimas_novedades: [
        { id: 2, autor_id: 1, tipo_novedad: 'avance', visibilidad: 'publica', autor_nombre: 'Gabriel Tonelli', contenido: 'Avance con **negrita** y __subrayado__', horas_hombre: 2, creado_en: new Date().toISOString(), actualizado_en: new Date().toISOString(), adjuntos: [] },
        { id: 3, autor_id: 1, tipo_novedad: 'respuesta_sistemas', visibilidad: 'publica', autor_nombre: 'Gabriel Tonelli', contenido: 'Avance inicial OK', horas_hombre: 1, creado_en: new Date().toISOString(), actualizado_en: new Date().toISOString(), adjuntos: [] }
      ],
      adjuntos: [],
      transiciones_permitidas: [
        { id: 7, nombre: 'Resuelta / Cerrada' }
      ]
    },
    {
      id: 2,
      codigo: 'DY-0002',
      nivel_jerarquia: 'solicitud',
      tipo_solicitud_id: 1,
      tipo_nombre: 'Soporte de Software / ERP',
      tipo_categoria: 'software',
      equipo_sistemas: 'sin_clasificar',
      area_id: 2,
      area_nombre: 'Producción y Planta',
      estado_id: 1,
      estado_codigo: 'NUEVA',
      estado_nombre: 'Nueva',
      estado_color: '#64748b',
      estado_es_final: false,
      prioridad_usuario: 'media',
      prioridad_sistemas: null,
      estado_aprobacion: 'no_requerida',
      solicitante_id: 1,
      solicitante_nombre: 'Gabriel Tonelli',
      asignado_a_id: null,
      asignado_nombre: null,
      sprint_id: 1,
      orden_kanban: 1,
      orden_backlog: 2,
      titulo: 'Consulta permisos carpeta compartida',
      descripcion: 'Sin asignar todavía para probar filtro.',
      horas_registradas: 0,
      creado_en: '2026-12-17 11:00:00',
      actualizado_en: '2026-12-17 11:00:00',
      cantidad_novedades: 0,
      datos_dinamicos_json: {},
      subtareas: [],
      relaciones: [],
      novedades: [],
      ultimas_novedades: [],
      adjuntos: [],
      transiciones_permitidas: [{ id: 3, nombre: 'En Análisis' }]
    },
    {
      id: 10,
      codigo: 'DY-0010',
      nivel_jerarquia: 'epica',
      tipo_solicitud_id: 6,
      tipo_nombre: 'Épica de Proyecto',
      tipo_categoria: 'proyecto',
      equipo_sistemas: 'software',
      area_id: 1,
      area_nombre: 'Sistemas y Tecnología',
      estado_id: 4,
      estado_codigo: 'EN_PROGRESO',
      estado_nombre: 'En Progreso',
      estado_color: '#2563eb',
      estado_es_final: false,
      prioridad_usuario: 'alta',
      prioridad_sistemas: 'alta',
      estado_aprobacion: 'no_requerida',
      solicitante_id: 1,
      solicitante_nombre: 'Gabriel Tonelli',
      asignado_a_id: 1,
      asignado_nombre: 'Gabriel Tonelli',
      sprint_id: null,
      orden_kanban: 0,
      orden_backlog: 0,
      titulo: 'Épica Transformación Digital',
      descripcion: 'Iniciativa mayor que agrupa tareas del portal.',
      horas_registradas: 0,
      creado_en: '2026-12-15 09:00:00',
      actualizado_en: '2026-12-15 09:00:00',
      cantidad_novedades: 0,
      subtareas_total: 0,
      subtareas_completadas: 0,
      datos_dinamicos_json: {},
      subtareas: [],
      relaciones: [],
      novedades: [],
      ultimas_novedades: [],
      adjuntos: [],
      transiciones_permitidas: [{ id: 7, nombre: 'Resuelta / Cerrada' }]
    }
  ];

  const today = new Date();
  const inicioMes = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;
  const objetivos = [
    {
      id: 1,
      usuario_id: 1,
      usuario_nombre: 'Gabriel Tonelli, Martín Gómez',
      propietarios: [
        { id: 1, nombre: 'Gabriel Tonelli', email: 'gabriel@donyeyo.com.ar' },
        { id: 2, nombre: 'Martín Gómez', email: 'dev@donyeyo.com.ar' }
      ],
      anio: today.getFullYear(),
      mes: today.getMonth() + 1,
      equipo_sistemas: 'software',
      fecha_inicio: inicioMes,
      fecha_fin: null,
      titulo: 'Lanzamiento integral DY Planner',
      descripcion: 'Centralizar tickets y proyectos',
      peso_porcentaje: 40,
      estado: 'En Progreso',
      progreso_porcentaje: 65,
      vinculadas: [solicitudes[0]],
      novedades: [
        { id: 1, objetivo_id: 1, autor_nombre: 'Gabriel Tonelli', contenido: 'Primera iteración validada.', creado_en: '2026-12-17 11:00:00' }
      ]
    }
  ];

  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace(/^\/api/, '');
    const method = req.method();

    if (path === '/me') return route.fulfill({ json: { user } });
    if (path === '/dev/users') return route.fulfill({ status: 404, json: { error: 'Not found' } });
    if (path === '/catalogos') return route.fulfill({ json: catalogos });
    if (path === '/aprobaciones-email/verificar' && method === 'GET') {
      return route.fulfill({
        json: {
          valido: true,
          expirado: false,
          usado: false,
          estado_autorizador: 'pendiente',
          autorizador: { nombre: 'Carlos Pereyra', email: 'jefe.produccion@donyeyo.com.ar' },
          solicitud: {
            id: 1,
            codigo: 'DY-0001',
            titulo: 'Implementación Portal DY Planner',
            descripcion: '<p>Detalle <strong>enriquecido</strong></p>',
            solicitante_nombre: 'Ana Martínez',
            area_nombre: 'Producción y Planta',
            prioridad_usuario: 'alta',
            estado_aprobacion: 'pendiente',
            modo_aprobacion: 'cualquiera'
          }
        }
      });
    }
    if (path === '/aprobaciones-email/responder' && method === 'POST') {
      const body = req.postDataJSON() || {};
      if (body.accion === 'rechazar' && String(body.comentario || '').trim().length < 3) {
        return route.fulfill({ status: 400, json: { error: 'Debés indicar el motivo del rechazo.' } });
      }
      return route.fulfill({
        json: {
          ok: true,
          accion: body.accion,
          estado_autorizador: body.accion === 'aprobar' ? 'aprobada' : 'rechazada',
          estado_aprobacion_solicitud: body.accion === 'aprobar' ? 'aprobada' : 'rechazada',
          solicitud: { id: 1, codigo: 'DY-0001', titulo: 'Implementación Portal DY Planner', estado_aprobacion: body.accion === 'aprobar' ? 'aprobada' : 'rechazada' }
        }
      });
    }
    if (path === '/dashboard') {
      return route.fulfill({
        json: {
          kpis: { total_visibles: solicitudes.length, activas: solicitudes.length, resueltas: 0, bloqueadas: 0, pendientes_aprobacion: 0, criticas: 1 },
          sprint_activo: catalogos.sprints[0],
          por_estado: [{ nombre: 'En Progreso', color: '#2563eb', cantidad: solicitudes.length }],
          por_categoria: [{ categoria: 'software', cantidad: solicitudes.length }],
          carga_tecnicos: [{ tecnico: 'Gabriel Tonelli', activas: 1 }],
          pendientes_aprobacion_lista: [],
          recientes: solicitudes,
          actividad_reciente: []
        }
      });
    }

    if (path === '/solicitudes' && method === 'GET') {
      let filtered = [...solicitudes];
      const nivelParam = url.searchParams.get('nivel_jerarquia');
      const nivelesParam = url.searchParams.get('niveles');
      const asigParam = url.searchParams.get('asignado_a_id');
      const eqParam = url.searchParams.get('equipo_sistemas');
      const orderBy = url.searchParams.get('ordenar_por');
      if (nivelParam) filtered = filtered.filter((s) => s.nivel_jerarquia === nivelParam);
      if (nivelesParam) {
        const allow = nivelesParam.split(',').map((v) => v.trim()).filter(Boolean);
        filtered = filtered.filter((s) => allow.includes(s.nivel_jerarquia));
      }
      if (eqParam && (eqParam === 'software' || eqParam === 'hardware')) {
        filtered = filtered.filter((s) => (s.equipo_sistemas || 'software') === eqParam);
      }
      if (asigParam === 'none') filtered = filtered.filter((s) => !s.asignado_a_id);
      else if (asigParam) filtered = filtered.filter((s) => String(s.asignado_a_id) === String(asigParam));
      if (orderBy === 'backlog') {
        filtered.sort((a, b) => (a.orden_backlog || 0) - (b.orden_backlog || 0) || b.id - a.id);
      }
      return route.fulfill({ json: { items: filtered } });
    }

    if (path === '/solicitudes' && method === 'POST') {
      const body = req.postDataJSON();
      let resolvedAreaId = body.area_id || null;
      let resolvedAreaNombre = catalogos.areas.find((a) => a.id === resolvedAreaId)?.nombre || 'General';
      if (!resolvedAreaId && body.area_nombre) {
        const newArea = { id: catalogos.areas.length + 1, codigo: 'NUEVA', nombre: body.area_nombre, activo: true };
        catalogos.areas.push(newArea);
        resolvedAreaId = newArea.id;
        resolvedAreaNombre = newArea.nombre;
      }
      const nowStr = '2026-12-18 16:00:00';
      const created = {
        id: solicitudes.length + 1,
        codigo: `DY-000${solicitudes.length + 1}`,
        nivel_jerarquia: body.nivel_jerarquia || 'solicitud',
        tipo_solicitud_id: body.tipo_solicitud_id,
        tipo_nombre: catalogos.tipos_solicitud.find((t) => t.id === body.tipo_solicitud_id)?.nombre || 'Soporte',
        tipo_categoria: 'hardware',
        equipo_sistemas: body.equipo_sistemas || 'software',
        area_id: resolvedAreaId,
        area_nombre: resolvedAreaNombre,
        estado_id: 1,
        estado_nombre: 'Nueva',
        estado_color: '#64748b',
        prioridad_usuario: body.prioridad_usuario || 'media',
        prioridad_sistemas: null,
        estado_aprobacion: 'no_requerida',
        requiere_aprobacion: false,
        solicitante_nombre: user.nombre,
        asignado_a_id: null,
        asignado_nombre: null,
        titulo: body.titulo,
        descripcion: body.descripcion,
        horas_registradas: 0,
        creado_en: nowStr,
        actualizado_en: nowStr,
        cantidad_novedades: 0,
        datos_dinamicos_json: body.datos_dinamicos_json || {},
        subtareas: [],
        relaciones: [],
        novedades: [],
        ultimas_novedades: [],
        adjuntos: [],
        transiciones_permitidas: [{ id: 3, nombre: 'En Análisis' }]
      };
      solicitudes.unshift(created);
      return route.fulfill({ status: 201, json: { solicitud: created } });
    }

    const solNovEditMatch = path.match(/^\/solicitudes\/(\d+)\/novedades\/(\d+)$/);
    if (solNovEditMatch && method === 'PATCH') {
      const body = req.postDataJSON() || {};
      const found = solicitudes.find((s) => s.id === Number(solNovEditMatch[1]));
      const nov = found?.novedades?.find((n) => n.id === Number(solNovEditMatch[2]));
      if (nov) {
        nov.contenido = body.contenido || nov.contenido;
        nov.actualizado_en = new Date(Date.now() + 5000).toISOString();
        nov.editado = true;
        found.ultimas_novedades = found.novedades.slice(-2);
      }
      return route.fulfill({ json: { novedad: nov } });
    }

    const solNovMatch = path.match(/^\/solicitudes\/(\d+)\/novedades$/);
    if (solNovMatch && method === 'POST') {
      const body = req.postDataJSON() || {};
      const found = solicitudes.find((s) => s.id === Number(solNovMatch[1]));
      const nowIso = new Date().toISOString();
      const nov = {
        id: Date.now(),
        autor_id: user.id,
        tipo_novedad: body.tipo_novedad || 'mensaje_usuario',
        visibilidad: body.visibilidad || 'publica',
        autor_nombre: user.nombre,
        contenido: body.contenido || '',
        horas_hombre: body.horas_hombre || 0,
        creado_en: nowIso,
        actualizado_en: nowIso,
        adjuntos: []
      };
      if (found) {
        found.novedades = [...(found.novedades || []), nov];
        found.cantidad_novedades = found.novedades.length;
        found.ultimas_novedades = found.novedades.slice(-2);
      }
      return route.fulfill({ status: 201, json: { novedad: nov, notificaciones: { recipients: [] } } });
    }

    const deleteInfoMatch = path.match(/^\/solicitudes\/(\d+)\/delete-info$/);
    if (deleteInfoMatch && method === 'GET') {
      const target = solicitudes.find((s) => s.id === Number(deleteInfoMatch[1]));
      if (!target) return route.fulfill({ status: 404, json: { error: 'No encontrado' } });
      return route.fulfill({
        json: {
          id: target.id,
          codigo: target.codigo,
          titulo: target.titulo,
          nivel_jerarquia: target.nivel_jerarquia,
          subtareas_count: target.subtareas_total || 0,
          tareas_count: target.nivel_jerarquia === 'epica' ? solicitudes.filter((x) => x.epica_id === target.id && x.nivel_jerarquia === 'tarea').length : 0,
          objetivos: target.id === 1 ? [{ id: 1, titulo: 'Lanzamiento integral DY Planner' }] : []
        }
      });
    }

    const aprobarSisMatch = path.match(/^\/solicitudes\/(\d+)\/aprobar-sistemas$/);
    if (aprobarSisMatch && method === 'POST') {
      const body = req.postDataJSON() || {};
      const target = solicitudes.find((s) => s.id === Number(aprobarSisMatch[1]));
      if (target) {
        target.nivel_jerarquia = body.nivel_jerarquia || 'tarea';
        target.sprint_id = body.sprint_id || null;
        target.estado_id = 3;
        target.estado_codigo = 'ANALISIS';
        target.estado_nombre = 'En Análisis';
        target.estado_aprobacion = 'aprobada';
      }
      return route.fulfill({ json: { solicitud: target || solicitudes[0] } });
    }

    const solDetailMatch = path.match(/^\/solicitudes\/(\d+)$/);
    if (solDetailMatch && method === 'GET') {
      const found = solicitudes.find((s) => s.id === Number(solDetailMatch[1])) || solicitudes[0];
      return route.fulfill({ json: { solicitud: found } });
    }
    if (solDetailMatch && method === 'DELETE') {
      const idx = solicitudes.findIndex((s) => s.id === Number(solDetailMatch[1]));
      if (idx !== -1) solicitudes.splice(idx, 1);
      return route.fulfill({ json: { ok: true, deleted_id: Number(solDetailMatch[1]), deleted_subtareas: 0 } });
    }
    if (solDetailMatch && method === 'PATCH') {
      const body = req.postDataJSON();
      const found = solicitudes.find((s) => s.id === Number(solDetailMatch[1]));
      if (found) {
        if (body.titulo !== undefined) found.titulo = body.titulo;
        if (body.prioridad_sistemas !== undefined) found.prioridad_sistemas = body.prioridad_sistemas;
        if (body.epica_id !== undefined) {
          found.epica_id = body.epica_id;
          if (!body.epica_id) {
            found.epica_codigo = null;
            found.epica_titulo = null;
          } else {
            const ep = solicitudes.find((x) => x.id === Number(body.epica_id));
            found.epica_codigo = ep?.codigo || null;
            found.epica_titulo = ep?.titulo || null;
          }
        }
        if (body.equipo_sistemas !== undefined) {
          found.equipo_sistemas = body.equipo_sistemas;
          found.sprint_id = null;
        }
        if (body.asignado_a_id !== undefined) {
          found.asignado_a_id = body.asignado_a_id;
          found.asignado_nombre = catalogos.tecnicos.find((t) => t.id === body.asignado_a_id)?.nombre || null;
        }
        if (body.estado_id !== undefined) {
          const est = catalogos.workflow_estados.find((e) => e.id === Number(body.estado_id));
          if (est) {
            found.estado_id = est.id;
            found.estado_nombre = est.nombre;
            found.estado_color = est.color_hex;
          }
        }
      }
      return route.fulfill({ json: { solicitud: found || solicitudes[0] } });
    }

    if (path === '/sprints') {
      const eqParam = url.searchParams.get('equipo_sistemas');
      const list = eqParam && (eqParam === 'software' || eqParam === 'hardware')
        ? catalogos.sprints.filter((s) => (s.equipo_sistemas || 'software') === eqParam)
        : catalogos.sprints;
      return route.fulfill({ json: { items: list } });
    }
    if (path === '/kanban/reordenar' && method === 'PATCH') {
      const body = req.postDataJSON();
      if (body.moved_solicitud_id) {
        const moved = solicitudes.find((s) => s.id === Number(body.moved_solicitud_id));
        if (moved) moved.estado_id = Number(body.estado_id);
      }
      (body.ordered_ids || []).forEach((solId, idx) => {
        const found = solicitudes.find((s) => s.id === Number(solId));
        if (found) found.orden_kanban = idx + 1;
      });
      return route.fulfill({ json: { ok: true } });
    }
    if (path === '/backlog/reordenar' && method === 'PATCH') {
      const body = req.postDataJSON();
      const targetSprintId = body.sprint_id ? Number(body.sprint_id) : null;
      (body.ordered_ids || []).forEach((solId, idx) => {
        const found = solicitudes.find((s) => s.id === Number(solId));
        if (found) {
          found.sprint_id = targetSprintId;
          found.orden_backlog = idx + 1;
        }
      });
      return route.fulfill({ json: { ok: true } });
    }
    const chkCreateMatch = path.match(/^\/solicitudes\/(\d+)\/checklist$/);
    if (chkCreateMatch && method === 'POST') {
      const body = req.postDataJSON() || {};
      const found = solicitudes.find((s) => s.id === Number(chkCreateMatch[1]));
      const item = { id: Date.now(), solicitud_id: Number(chkCreateMatch[1]), texto: body.texto, completado: false, orden: (found?.checklist?.length || 0) + 1 };
      if (found) {
        found.checklist = [...(found.checklist || []), item];
        found.checklist_total = found.checklist.length;
      }
      return route.fulfill({ status: 201, json: { item } });
    }
    const chkItemMatch = path.match(/^\/solicitudes\/(\d+)\/checklist\/(\d+)$/);
    if (chkItemMatch && method === 'PATCH') {
      const body = req.postDataJSON() || {};
      const found = solicitudes.find((s) => s.id === Number(chkItemMatch[1]));
      const item = found?.checklist?.find((c) => c.id === Number(chkItemMatch[2]));
      if (item) {
        if (body.texto !== undefined) item.texto = body.texto;
        if (body.completado !== undefined) item.completado = Boolean(body.completado);
        found.checklist_completados = found.checklist.filter((c) => c.completado).length;
      }
      return route.fulfill({ json: { item } });
    }
    if (chkItemMatch && method === 'DELETE') {
      const found = solicitudes.find((s) => s.id === Number(chkItemMatch[1]));
      if (found?.checklist) {
        found.checklist = found.checklist.filter((c) => c.id !== Number(chkItemMatch[2]));
        found.checklist_total = found.checklist.length;
        found.checklist_completados = found.checklist.filter((c) => c.completado).length;
      }
      return route.fulfill({ json: { ok: true } });
    }

    if (path === '/kanban') {
      const incEpicas = url.searchParams.get('incluir_epicas') === '1' || url.searchParams.get('incluir_epicas') === 'true';
      const allowed = incEpicas ? new Set(['tarea', 'subtarea', 'epica']) : new Set(['tarea', 'subtarea']);
      let cards = solicitudes.filter((s) => allowed.has(s.nivel_jerarquia));
      const sprintParam = url.searchParams.get('sprint_id');
      const asigParam = url.searchParams.get('asignado_a_id');
      const eqParam = url.searchParams.get('equipo_sistemas');
      if (eqParam && (eqParam === 'software' || eqParam === 'hardware')) {
        cards = cards.filter((s) => (s.equipo_sistemas || 'software') === eqParam);
      }
      if (sprintParam === 'none' || sprintParam === 'sin_sprint') {
        cards = cards.filter((s) => !s.sprint_id);
      } else if (sprintParam) {
        cards = cards.filter((s) => String(s.sprint_id) === String(sprintParam));
      }
      if (asigParam === 'none') cards = cards.filter((s) => !s.asignado_a_id);
      else if (asigParam) cards = cards.filter((s) => String(s.asignado_a_id) === String(asigParam));
      cards.sort((a, b) => (a.orden_kanban || 0) - (b.orden_kanban || 0) || b.id - a.id);
      return route.fulfill({
        json: {
          columnas: catalogos.workflow_estados.map((col) => ({
            ...col,
            items: cards.filter((s) => s.estado_id === col.id)
          }))
        }
      });
    }
    if (path === '/objetivos') {
      const eqParam = url.searchParams.get('equipo_sistemas');
      const list = eqParam && (eqParam === 'software' || eqParam === 'hardware')
        ? objetivos.filter((o) => (o.equipo_sistemas || 'software') === eqParam)
        : objetivos;
      return route.fulfill({ json: { items: list } });
    }
    if (path === '/informes/avances') {
      return route.fulfill({
        json: {
          resumen: { total_novedades: 1, total_solicitudes_con_avance: 1, total_horas_hombre: 2 },
          detalle: [{ novedad_id: 1, fecha: '2026-12-17', solicitud_codigo: 'DY-0001', solicitud_titulo: 'Implementación Portal DY Planner', autor_nombre: 'Gabriel Tonelli', horas_hombre: 2, contenido: 'Avance inicial OK' }]
        }
      });
    }
    if (path === '/informes/gerencial') {
      return route.fulfill({
        json: {
          kpis: { ingresadas: 1, resueltas: 0, activas: 1, sla_vencidas: 0, horas_periodo: 2, promedio_objetivos: 65, soporte_count: 0, proyecto_count: 1 },
          por_area: [{ area: 'Sistemas y Tecnología', total: 1, activas: 1 }],
          objetivos_equipo: objetivos
        }
      });
    }
    if (path === '/configuraciones/reset-summary') {
      return route.fulfill({
        json: {
          summary: {
            solicitudes: solicitudes.filter((s) => s.nivel_jerarquia === 'solicitud').length,
            items_agiles: solicitudes.filter((s) => ['epica', 'tarea', 'subtarea'].includes(s.nivel_jerarquia)).length,
            sprints: catalogos.sprints.length,
            objetivos: 1,
            notificaciones_log: 6,
            auditoria: 24
          }
        }
      });
    }
    if (path === '/configuraciones/reset-operativo' && method === 'POST') {
      const body = req.postDataJSON() || {};
      if (String(body.confirmacion || '').trim().toLowerCase() !== 'vaciar') {
        return route.fulfill({ status: 400, json: { error: 'Debés escribir exactamente "vaciar" para confirmar el reinicio.' } });
      }
      return route.fulfill({
        json: {
          ok: true,
          eliminados: {
            solicitudes: body.incluir_solicitudes ? 1 : 0,
            items_agiles: body.incluir_items_agiles ? 2 : 0,
            novedades: body.incluir_solicitudes || body.incluir_items_agiles ? 3 : 0,
            adjuntos: 0,
            sprints: body.incluir_sprints ? 1 : 0,
            objetivos: body.incluir_objetivos ? 1 : 0,
            notificaciones_log: body.incluir_notificaciones_log ? 6 : 0
          },
          resumen_actual: {
            solicitudes: body.incluir_solicitudes ? 0 : 1,
            items_agiles: body.incluir_items_agiles ? 0 : 2,
            sprints: body.incluir_sprints ? 0 : 1,
            objetivos: body.incluir_objetivos ? 0 : 1,
            notificaciones_log: body.incluir_notificaciones_log ? 0 : 6,
            auditoria: 25
          }
        }
      });
    }
    if (path === '/configuraciones') {
      return route.fulfill({
        json: {
          configs: [
            { clave: 'informes.emails_destinatarios_periodicos', valor_json: ['gerencia@donyeyo.com.ar'] },
            { clave: 'adjuntos.tamano_max_mb', valor_json: { valor: 10 } },
            { clave: 'adjuntos.extensiones_permitidas', valor_json: ['.pdf', '.png'] },
            { clave: 'adjuntos.extensiones_bloqueadas', valor_json: ['.exe'] }
          ],
          logs: []
        }
      });
    }
    if (path === '/usuarios' && method === 'GET') return route.fulfill({ json: { items: mockUsuarios } });
    if (path === '/usuarios' && method === 'POST') {
      const body = req.postDataJSON() || {};
      const created = {
        id: mockUsuarios.length + 10,
        nombre: body.nombre,
        email: body.email,
        area_id: body.area_id || null,
        area_nombre: catalogos.areas.find((a) => a.id === Number(body.area_id))?.nombre || null,
        roles: body.roles || ['solicitante'],
        activo: true
      };
      mockUsuarios.push(created);
      return route.fulfill({ status: 201, json: { usuario: created } });
    }
    const usrMatch = path.match(/^\/usuarios\/(\d+)$/);
    if (usrMatch && method === 'PATCH') {
      const body = req.postDataJSON() || {};
      const found = mockUsuarios.find((u) => u.id === Number(usrMatch[1]));
      if (found) {
        if (Array.isArray(body.roles)) found.roles = body.roles;
        if (body.nombre !== undefined) found.nombre = body.nombre;
        if (body.email !== undefined) found.email = body.email;
        if (body.activo !== undefined) found.activo = body.activo;
        if (body.area_id !== undefined) {
          found.area_id = body.area_id;
          found.area_nombre = catalogos.areas.find((a) => a.id === Number(body.area_id))?.nombre || null;
        }
      }
      return route.fulfill({ json: { usuario: found || mockUsuarios[0] } });
    }
    if (usrMatch && method === 'DELETE') {
      const idx = mockUsuarios.findIndex((u) => u.id === Number(usrMatch[1]));
      if (idx !== -1) mockUsuarios.splice(idx, 1);
      return route.fulfill({ json: { ok: true } });
    }
    if (path === '/notificadores') return route.fulfill({ json: { items: [] } });
    if (path === '/reglas-aprobacion') return route.fulfill({ json: { items: [] } });
    if (path === '/auditoria') return route.fulfill({ json: { items: [] } });
    if (path === '/notifications/vapid-public-key') return route.fulfill({ json: { publicKey: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U' } });
    if (path === '/notifications/subscribe' && method === 'POST') return route.fulfill({ status: 201, json: { subscription: { id: 1, ...(req.postDataJSON() || {}) } } });
    if (path === '/notifications/unsubscribe' && method === 'POST') return route.fulfill({ json: { ok: true, deleted: 1 } });

    const adjChunkMatch = path.match(/^\/solicitudes\/(\d+)\/adjuntos\/chunk$/);
    if (adjChunkMatch && method === 'POST') {
      return route.fulfill({ json: { ok: true } });
    }
    const adjCompleteMatch = path.match(/^\/solicitudes\/(\d+)\/adjuntos\/complete$/);
    if (adjCompleteMatch && method === 'POST') {
      const body = req.postDataJSON() || {};
      const adj = {
        id: Date.now(),
        solicitud_id: Number(adjCompleteMatch[1]),
        novedad_id: body.novedad_id || null,
        es_inline: Boolean(body.es_inline),
        nombre_original: body.filename || 'archivo.pdf',
        mime_type: body.mime_type || 'application/pdf',
        tamano_bytes: 1024
      };
      return route.fulfill({ status: 201, json: { adjuntos: [adj] } });
    }
    const adjUploadMatch = path.match(/^\/solicitudes\/(\d+)\/adjuntos$/);
    if (adjUploadMatch && method === 'POST') {
      return route.fulfill({
        status: 201,
        json: {
          adjuntos: [
            {
              id: Date.now(),
              solicitud_id: Number(adjUploadMatch[1]),
              nombre_original: 'adjunto.pdf',
              mime_type: 'application/pdf',
              tamano_bytes: 1024
            }
          ]
        }
      });
    }

    const optMatch = path.match(/^\/tipos-solicitud\/(\d+)\/campos\/([^/]+)\/opciones$/);
    if (optMatch) {
      const tipo = catalogos.tipos_solicitud.find((t) => t.id === Number(optMatch[1]));
      const field = tipo?.esquema_campos_json?.find((f) => f.key === optMatch[2]);
      const body = req.postDataJSON() || {};
      if (field) {
        if (method === 'POST') field.options.push(body.value);
        if (method === 'PATCH') field.options = field.options.map((o) => (o === body.oldValue ? body.newValue : o));
        if (method === 'DELETE') field.options = field.options.filter((o) => o !== body.value);
      }
      return route.fulfill({ json: { tipo } });
    }

    if (path === '/areas' && method === 'POST') {
      const body = req.postDataJSON();
      const area = { id: catalogos.areas.length + 1, ...body, activo: true };
      catalogos.areas.push(area);
      return route.fulfill({ status: 201, json: { area } });
    }

    return route.fulfill({ json: { ok: true } });
  });
}
