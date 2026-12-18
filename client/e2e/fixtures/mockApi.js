export async function setupMockApi(page) {
  const user = {
    id: 1,
    email: 'gabriel@donyeyo.com.ar',
    nombre: 'Gabriel Tonelli',
    area_id: 1,
    area_nombre: 'Sistemas y Tecnología',
    roles: ['sysadmin', 'proyectos', 'software'],
    rol: 'sysadmin',
    es_equipo_sistemas: true,
    es_lider: true,
    activo: true
  };

  const catalogos = {
    areas: [
      { id: 1, codigo: 'SISTEMAS', nombre: 'Sistemas y Tecnología', activo: true },
      { id: 2, codigo: 'PRODUCCION', nombre: 'Producción y Planta', activo: true }
    ],
    roles: [
      { id: 1, codigo: 'solicitante', nombre: 'Solicitante' },
      { id: 2, codigo: 'responsable', nombre: 'Responsable' },
      { id: 3, codigo: 'sysadmin', nombre: 'SysAdmin' },
      { id: 4, codigo: 'hardware', nombre: 'Hardware' },
      { id: 5, codigo: 'software', nombre: 'Software' },
      { id: 6, codigo: 'helpdesk', nombre: 'Helpdesk' },
      { id: 7, codigo: 'proyectos', nombre: 'Proyectos' }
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
      }
    ],
    workflow_estados: [
      { id: 1, codigo: 'NUEVA', nombre: 'Nueva', tipo_estado: 'pendiente', color_hex: '#64748b', orden: 1, visible_en_kanban: true },
      { id: 3, codigo: 'ANALISIS', nombre: 'En Análisis', tipo_estado: 'en_curso', color_hex: '#0284c7', orden: 3, visible_en_kanban: true },
      { id: 4, codigo: 'EN_PROGRESO', nombre: 'En Progreso', tipo_estado: 'en_curso', color_hex: '#2563eb', orden: 4, visible_en_kanban: true },
      { id: 7, codigo: 'RESUELTA', nombre: 'Resuelta / Cerrada', tipo_estado: 'completado', color_hex: '#10b981', orden: 7, visible_en_kanban: true }
    ],
    sprints: [
      { id: 1, codigo: 'SPR-2026-12', nombre: 'Sprint 12 · Cierre Diciembre', objetivo_sprint: 'Estabilizar portal', fecha_inicio: '2026-12-07', fecha_fin: '2026-12-20', estado: 'activo', total_items: 2, completadas: 0 }
    ],
    tecnicos: [user]
  };

  const solicitudes = [
    {
      id: 1,
      codigo: 'DY-0001',
      nivel_jerarquia: 'epica',
      tipo_solicitud_id: 1,
      tipo_nombre: 'Soporte de Software / ERP',
      tipo_categoria: 'software',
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
      titulo: 'Implementación Portal DY Planner',
      descripcion: 'Portal unificado de soporte y proyectos.',
      horas_registradas: 12,
      datos_dinamicos_json: { sistema_afectado: 'DY Shigma' },
      subtareas: [],
      relaciones: [],
      novedades: [
        { id: 1, tipo_novedad: 'avance', visibilidad: 'publica', autor_nombre: 'Gabriel Tonelli', contenido: 'Avance inicial OK', horas_hombre: 2, creado_en: '2026-12-17 10:00:00' }
      ],
      adjuntos: [],
      transiciones_permitidas: [
        { id: 7, nombre: 'Resuelta / Cerrada' }
      ]
    }
  ];

  const objetivos = [
    {
      id: 1,
      usuario_id: 1,
      usuario_nombre: 'Gabriel Tonelli',
      anio: 2027,
      mes: 1,
      titulo: 'Lanzamiento integral DY Planner',
      descripcion: 'Centralizar tickets y proyectos',
      peso_porcentaje: 40,
      estado: 'en_progreso',
      progreso_porcentaje: 65,
      vinculadas: [solicitudes[0]]
    }
  ];

  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace(/^\/api/, '');
    const method = req.method();

    if (path === '/me') return route.fulfill({ json: { user } });
    if (path === '/catalogos') return route.fulfill({ json: catalogos });
    if (path === '/dashboard') {
      return route.fulfill({
        json: {
          kpis: { total_visibles: solicitudes.length, activas: solicitudes.length, resueltas: 0, bloqueadas: 0, pendientes_aprobacion: 0, criticas: 1 },
          sprint_activo: catalogos.sprints[0],
          por_estado: [{ nombre: 'En Progreso', color: '#2563eb', cantidad: solicitudes.length }],
          por_categoria: [{ categoria: 'software', cantidad: solicitudes.length }],
          carga_tecnicos: [{ tecnico: 'Gabriel Tonelli', activas: solicitudes.length }],
          pendientes_aprobacion_lista: [],
          recientes: solicitudes,
          actividad_reciente: []
        }
      });
    }

    if (path === '/solicitudes' && method === 'GET') {
      return route.fulfill({ json: { items: solicitudes } });
    }

    if (path === '/solicitudes' && method === 'POST') {
      const body = req.postDataJSON();
      const created = {
        id: solicitudes.length + 1,
        codigo: `DY-000${solicitudes.length + 1}`,
        nivel_jerarquia: body.nivel_jerarquia || 'solicitud',
        tipo_solicitud_id: body.tipo_solicitud_id,
        tipo_nombre: catalogos.tipos_solicitud.find((t) => t.id === body.tipo_solicitud_id)?.nombre || 'Soporte',
        tipo_categoria: 'hardware',
        area_id: body.area_id || 1,
        area_nombre: 'Producción y Planta',
        estado_id: 1,
        estado_nombre: 'Nueva',
        estado_color: '#64748b',
        prioridad_usuario: body.prioridad_usuario || 'media',
        prioridad_sistemas: null,
        estado_aprobacion: 'no_requerida',
        requiere_aprobacion: false,
        solicitante_nombre: 'Gabriel Tonelli',
        asignado_nombre: null,
        titulo: body.titulo,
        descripcion: body.descripcion,
        horas_registradas: 0,
        datos_dinamicos_json: body.datos_dinamicos_json || {},
        subtareas: [],
        relaciones: [],
        novedades: [],
        adjuntos: [],
        transiciones_permitidas: [{ id: 3, nombre: 'En Análisis' }]
      };
      solicitudes.unshift(created);
      return route.fulfill({ status: 201, json: { solicitud: created } });
    }

    const solDetailMatch = path.match(/^\/solicitudes\/(\d+)$/);
    if (solDetailMatch && method === 'GET') {
      const found = solicitudes.find((s) => s.id === Number(solDetailMatch[1])) || solicitudes[0];
      return route.fulfill({ json: { solicitud: found } });
    }

    if (path === '/sprints') return route.fulfill({ json: { items: catalogos.sprints } });
    if (path === '/kanban') {
      return route.fulfill({
        json: {
          columnas: catalogos.workflow_estados.map((col) => ({
            ...col,
            items: solicitudes.filter((s) => s.estado_id === col.id)
          }))
        }
      });
    }
    if (path === '/objetivos') return route.fulfill({ json: { items: objetivos } });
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
    if (path === '/usuarios') return route.fulfill({ json: { items: [user] } });
    if (path === '/notificadores') return route.fulfill({ json: { items: [] } });
    if (path === '/reglas-aprobacion') return route.fulfill({ json: { items: [] } });
    if (path === '/auditoria') return route.fulfill({ json: { items: [] } });

    return route.fulfill({ json: { ok: true } });
  });
}
