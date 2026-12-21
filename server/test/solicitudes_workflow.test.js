'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { MemoryRepository } = require('../repositories/memoryRepository');
const {
  notifyOnRespuestaNovedad,
  notifyOnSolicitudUpdated,
  formatRichTextToSafeHtml
} = require('../services/notificationOrchestrator');

test('Flujo completo de solicitudes: aprobación, prioridad dual, clonado, bloqueos, novedades, subtareas y auditoría', async () => {
  const repo = new MemoryRepository();
  const operario = await repo.findUserByEmail('operario@donyeyo.com.ar');
  const jefe = await repo.findUserByEmail('jefe.produccion@donyeyo.com.ar');
  const gabriel = await repo.findUserByEmail('gabriel@donyeyo.com.ar');

  const hydrateActor = (u) => ({
    ...u,
    es_equipo_sistemas: u.roles.some((r) => ['sysadmin', 'hardware', 'software', 'helpdesk', 'proyectos'].includes(r))
  });

  const actorOperario = hydrateActor(operario);
  const actorJefe = hydrateActor(jefe);
  const actorGabriel = hydrateActor(gabriel);

  // 1. Operario crea solicitud -> requiere aprobación por su líder asociado (Carlos Pereyra)
  const { solicitud, notificadores } = await repo.createSolicitud({
    titulo: 'Acceso a tablero de empaque en planta',
    descripcion: 'Necesito permisos de lectura en reporte de empaque.',
    tipo_solicitud_id: 3,
    area_id: 2,
    prioridad_usuario: 'alta',
    datos_dinamicos_json: { tipo_requerimiento: 'Permiso carpeta / SharePoint', usuario_beneficiario: 'Ana Martínez', alcance_temporal: 'Permanente' }
  }, actorOperario);

  assert.equal(solicitud.requiere_aprobacion, true);
  assert.equal(solicitud.estado_aprobacion, 'pendiente');
  assert.equal(solicitud.prioridad_sistemas, null);
  assert.ok(notificadores.some((n) => n.email === 'jefe.produccion@donyeyo.com.ar'));

  // 2. Creación con área nueva escrita en lookup (area_nombre) por usuario solicitante
  const { solicitud: solAreaNueva } = await repo.createSolicitud({
    titulo: 'Calibración balanza laboratorio',
    descripcion: 'Solicito revisión periódica de balanza analítica.',
    tipo_solicitud_id: 2,
    area_id: null,
    area_nombre: 'Control de Calidad',
    prioridad_usuario: 'media'
  }, actorOperario);
  assert.equal(solAreaNueva.area_nombre, 'Control de Calidad');

  // Segunda solicitud con el mismo area_nombre reutiliza el área existente sin duplicar
  const areasAntes = (await repo.listAreas()).length;
  const { solicitud: solAreaReuso } = await repo.createSolicitud({
    titulo: 'Etiquetadora laboratorio',
    descripcion: 'Configurar formato de etiquetas.',
    tipo_solicitud_id: 2,
    area_id: null,
    area_nombre: 'control de calidad',
    prioridad_usuario: 'baja'
  }, actorOperario);
  assert.equal(solAreaReuso.area_id, solAreaNueva.area_id);
  assert.equal((await repo.listAreas()).length, areasAntes);

  // 3. Solicitante no puede fijar prioridad_sistemas
  await assert.rejects(
    () => repo.updateSolicitud(solicitud.id, { prioridad_sistemas: 'critica' }, actorOperario),
    /equipo operativo/i
  );

  // 3. Líder aprueba la solicitud
  const aprobada = await repo.approveSolicitud(solicitud.id, true, 'Aprobado por jefatura de Producción', actorJefe);
  assert.equal(aprobada.estado_aprobacion, 'aprobada');
  assert.equal(aprobada.estado_codigo, 'ANALISIS');

  // 4. Equipo define prioridad_sistemas evaluando objetivos y avanza estado
  const priorizada = await repo.updateSolicitud(
    solicitud.id,
    { prioridad_sistemas: 'critica', justificacion_prioridad: 'Alineada al objetivo de Planta Q1', estado_id: 4 },
    actorGabriel
  );
  assert.equal(priorizada.prioridad_sistemas, 'critica');
  assert.equal(priorizada.estado_codigo, 'EN_PROGRESO');

  // 5. Subtareas condicionadas a una tarea existente accesible
  await assert.rejects(
    () => repo.createSolicitud({
      titulo: 'Subtarea huérfana',
      descripcion: 'No debería crearse sin tarea padre.',
      nivel_jerarquia: 'subtarea',
      tipo_solicitud_id: 7
    }, actorGabriel),
    /asociarla a una tarea existente/i
  );

  // No permite asociar subtarea a una solicitud que no sea de nivel tarea (ej: solicitud.id es nivel solicitud)
  await assert.rejects(
    () => repo.createSolicitud({
      titulo: 'Subtarea sobre solicitud común',
      descripcion: 'El padre debe ser de nivel tarea.',
      nivel_jerarquia: 'subtarea',
      tipo_solicitud_id: 7,
      padre_id: solicitud.id
    }, actorGabriel),
    /nivel Tarea/i
  );

  // Usuario sin acceso a tarea id=2 no puede crear subtarea bajo esa tarea
  await assert.rejects(
    () => repo.createSolicitud({
      titulo: 'Subtarea sin acceso',
      descripcion: 'Intentando asociar a tarea de otro usuario sin permiso.',
      nivel_jerarquia: 'subtarea',
      tipo_solicitud_id: 7,
      padre_id: 2
    }, actorOperario),
    /permisos/i
  );

  // Con tarea padre accesible (id=2 es tarea con epica_id=1), la crea y hereda epica_id
  const { solicitud: subOk } = await repo.createSolicitud({
    titulo: 'Subtarea válida de prueba',
    descripcion: 'Desglose técnico de tarea accesible.',
    nivel_jerarquia: 'subtarea',
    tipo_solicitud_id: 7,
    padre_id: 2
  }, actorGabriel);
  assert.equal(subOk.padre_id, 2);
  assert.equal(subOk.epica_id, 1);

  // Filtro sin asignar
  const sinAsignar = await repo.listSolicitudes({ asignado_a_id: 'none' }, actorGabriel);
  assert.ok(sinAsignar.every((item) => !item.asignado_a_id));

  // Reordenamiento Kanban intra-columna y cross-columna
  await repo.reorderKanbanColumn({ estado_id: 4, ordered_ids: [subOk.id, 1, 2], moved_solicitud_id: subOk.id }, actorGabriel);
  const kanban = await repo.getKanbanData();
  const colEnProgreso = kanban.columnas.find((c) => c.id === 4);
  assert.equal(colEnProgreso.items[0].id, subOk.id);

  // Reordenamiento Backlog / Sprint (mover ítem a Sprint 1 en posición inicial)
  await repo.reorderBacklogGroup({ sprint_id: 1, ordered_ids: [subOk.id, 2, 1], moved_solicitud_id: subOk.id }, actorGabriel);
  const sprintItems = await repo.listSolicitudes({ sprint_id: 1, ordenar_por: 'backlog' }, actorGabriel);
  assert.equal(sprintItems[0].id, subOk.id);

  // 6. Clonado y relación bloquea / es_bloqueada_por
  const clonada = await repo.cloneSolicitud(solicitud.id, { incluir_subtareas: false }, actorGabriel);
  assert.notEqual(clonada.id, solicitud.id);
  assert.ok(clonada.relaciones.some((r) => r.tipo_relacion === 'clonada_de' && r.solicitud_destino_id === solicitud.id));

  await repo.addRelacion(solicitud.id, clonada.id, 'bloquea', actorGabriel);
  const detalleClon = await repo.getSolicitudById(clonada.id, actorGabriel);
  assert.equal(detalleClon.esta_bloqueada, true);

  // 7. Novedad privada vs respuesta pública (con notificación a usuario + líder)
  await repo.addNovedad(solicitud.id, {
    tipo_novedad: 'nota_interna',
    contenido: 'Revisar grupo de AD antes de otorgar acceso.',
    horas_hombre: 0.5
  }, actorGabriel);

  const novResp = await repo.addNovedad(solicitud.id, {
    tipo_novedad: 'respuesta_sistemas',
    contenido: 'Ya habilitamos tu acceso al tablero.',
    horas_hombre: 1.0
  }, actorGabriel);

  const notifRes = await notifyOnRespuestaNovedad({
    repo,
    solicitud: priorizada,
    novedad: novResp,
    autor: actorGabriel
  });

  assert.ok(notifRes.recipients.includes('operario@donyeyo.com.ar'));
  assert.ok(notifRes.recipients.includes('jefe.produccion@donyeyo.com.ar'));

  // El solicitante solo ve novedades públicas (no ve la nota_interna)
  const vistaOperario = await repo.getSolicitudById(solicitud.id, actorOperario);
  assert.equal(vistaOperario.novedades.some((n) => n.visibilidad === 'interna'), false);
  assert.equal(vistaOperario.novedades.some((n) => n.tipo_novedad === 'respuesta_sistemas'), true);

  // 8. Auditoría registró las mutaciones
  const auditRows = await repo.listAuditoria({ tabla_nombre: 'solicitudes' });
  assert.ok(auditRows.length >= 3);
});

test('CRUD de catálogos y opciones desplegables protege integridad referencial y en-uso', async () => {
  const repo = new MemoryRepository();
  const gabriel = await repo.findUserByEmail('gabriel@donyeyo.com.ar');
  const actorGabriel = { ...gabriel, es_equipo_sistemas: true };

  // 1. No permite eliminar un área en uso por usuarios/solicitudes
  await assert.rejects(
    () => repo.deleteArea(1, actorGabriel.email),
    (err) => err.statusCode === 409
  );

  // 2. Área nueva sin referencias sí se puede eliminar
  const areaTemp = await repo.createArea({ codigo: 'TEMP_QA', nombre: 'Área Temporal QA' }, actorGabriel.email);
  const delAreaOk = await repo.deleteArea(areaTemp.id, actorGabriel.email);
  assert.equal(delAreaOk, true);

  // 3. Agregar opción a sistema_afectado, usarla en una solicitud, impedir borrado, renombrar con cascada y luego probar borrado de opción libre
  await repo.addTipoCampoOption(1, 'sistema_afectado', 'WMS Prueba', actorGabriel.email);
  await repo.addTipoCampoOption(1, 'sistema_afectado', 'Sistema Libre', actorGabriel.email);

  const { solicitud } = await repo.createSolicitud({
    titulo: 'Incidencia en WMS Prueba',
    descripcion: 'Error al registrar egreso.',
    tipo_solicitud_id: 1,
    area_id: 1,
    prioridad_usuario: 'media',
    datos_dinamicos_json: { sistema_afectado: 'WMS Prueba', usuarios_impactados: 'Solo yo' }
  }, actorGabriel);

  // No permite eliminar opción asignada
  await assert.rejects(
    () => repo.deleteTipoCampoOption(1, 'sistema_afectado', 'WMS Prueba', actorGabriel.email),
    (err) => err.statusCode === 409
  );

  // Renombrar actualiza también datos_dinamicos_json en la solicitud
  await repo.updateTipoCampoOption(1, 'sistema_afectado', 'WMS Prueba', 'WMS Don Yeyo', actorGabriel.email);
  const updatedSol = await repo.getSolicitudById(solicitud.id, actorGabriel);
  assert.equal(updatedSol.datos_dinamicos_json.sistema_afectado, 'WMS Don Yeyo');

  // Opción libre sí puede eliminarse
  const afterDel = await repo.deleteTipoCampoOption(1, 'sistema_afectado', 'Sistema Libre', actorGabriel.email);
  const campo = afterDel.esquema_campos_json.find((f) => f.key === 'sistema_afectado');
  assert.equal(campo.options.includes('Sistema Libre'), false);
});

test('Últimas 2 novedades en listado, pendientes de aprobación por rol y notificaciones Email + Teams', async () => {
  const repo = new MemoryRepository();
  const operario = await repo.findUserByEmail('operario@donyeyo.com.ar');
  const jefe = await repo.findUserByEmail('jefe.produccion@donyeyo.com.ar');
  const gabriel = await repo.findUserByEmail('gabriel@donyeyo.com.ar');

  const hydrateActor = (u) => ({
    ...u,
    es_equipo_sistemas: u.roles.some((r) => ['sysadmin', 'hardware', 'software', 'helpdesk', 'proyectos'].includes(r)),
    es_lider: u.roles.includes('responsable')
  });

  const actorOperario = hydrateActor(operario);
  const actorJefe = hydrateActor(jefe);
  const actorGabriel = hydrateActor(gabriel);

  // Crear solicitud de operario (área Producción -> jefe es responsable)
  const { solicitud } = await repo.createSolicitud({
    titulo: 'Ajuste impresora etiquetas',
    descripcion: 'Imprime corrido el código de barras.',
    tipo_solicitud_id: 2,
    area_id: 2,
    prioridad_usuario: 'alta'
  }, actorOperario);

  // Crear 3 novedades públicas + 1 interna
  await repo.addNovedad(solicitud.id, { tipo_novedad: 'mensaje_usuario', contenido: 'Primera consulta' }, actorOperario);
  const nov2 = await repo.addNovedad(solicitud.id, { tipo_novedad: 'avance', contenido: '**Revisando** cabezal __térmico__' }, actorGabriel);
  await repo.addNovedad(solicitud.id, { tipo_novedad: 'nota_interna', contenido: 'Nota privada interna' }, actorGabriel);
  await repo.addNovedad(solicitud.id, { tipo_novedad: 'respuesta_sistemas', contenido: 'Listo, probá ahora.' }, actorGabriel);

  // listSolicitudes para operario: más nueva primero, max 2 ultimas_novedades públicas y cantidad_novedades sin la interna
  const listaOp = await repo.listSolicitudes({}, actorOperario);
  assert.equal(listaOp[0].id, solicitud.id);
  assert.equal(listaOp[0].cantidad_novedades, 3);
  assert.equal(listaOp[0].ultimas_novedades.length, 2);
  assert.equal(listaOp[0].ultimas_novedades.some((n) => n.visibilidad === 'interna'), false);

  // Formato HTML seguro para **negrita** y __subrayado__ escapando XSS
  const safeHtml = formatRichTextToSafeHtml('**ok** __sub__ <script>alert(1)</script>');
  assert.equal(safeHtml, '<strong>ok</strong> <u>sub</u> &lt;script&gt;alert(1)&lt;/script&gt;');

  // Notificación por comentario público de Sistemas (incluso tipo 'avance') incluye solicitante + responsable de área y registra Teams
  const notifCom = await notifyOnRespuestaNovedad({
    repo,
    solicitud,
    novedad: nov2,
    autor: actorGabriel
  });
  assert.ok(notifCom.recipients.includes('operario@donyeyo.com.ar'));
  assert.ok(notifCom.recipients.includes('jefe.produccion@donyeyo.com.ar'));
  assert.ok(notifCom.teams !== null);

  // Notificación por asignación de prioridad y responsable consolidada
  const afterUpdate = await repo.updateSolicitud(
    solicitud.id,
    { prioridad_sistemas: 'critica', asignado_a_id: gabriel.id },
    actorGabriel
  );
  const notifUpd = await notifyOnSolicitudUpdated({
    repo,
    before: solicitud,
    after: afterUpdate,
    autor: actorGabriel
  });
  assert.equal(notifUpd.notified, true);
  assert.deepEqual(notifUpd.changes.sort(), ['prioridad', 'responsable']);
  assert.ok(notifUpd.recipients.includes('operario@donyeyo.com.ar'));
  assert.ok(notifUpd.recipients.includes('jefe.produccion@donyeyo.com.ar'));
  assert.ok(notifUpd.teams !== null);

  // Conteo de pendientes de aprobación por rol
  const pendingOp = await repo.countPendingApprovalsForUser(actorOperario);
  const pendingJefe = await repo.countPendingApprovalsForUser(actorJefe);
  assert.equal(pendingOp, 0);
  assert.ok(pendingJefe >= 1);
});
