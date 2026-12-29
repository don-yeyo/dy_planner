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

  const hydrateActor = (u) => {
    const esSysadmin = u.roles.includes('sysadmin');
    const esGerencia = u.roles.includes('gerencia');
    const esHardware = u.roles.includes('hardware');
    const esSoftware = u.roles.includes('software') || esSysadmin;
    return {
      ...u,
      es_sysadmin: esSysadmin,
      es_gerencia: esGerencia,
      es_equipo_sistemas: esHardware || esSoftware,
      equipo_sistemas: esHardware ? 'hardware' : esSoftware ? 'software' : null,
      rol_base: esHardware ? 'hardware' : esSoftware ? 'software' : esGerencia ? 'gerencia' : u.roles.includes('responsable') ? 'responsable' : 'solicitante',
      es_lider: u.roles.includes('responsable')
    };
  };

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

  // 3. Líder aprueba la solicitud -> pasa a NUEVA (pendiente de aprobación/incorporación por Sistemas)
  const aprobada = await repo.approveSolicitud(solicitud.id, true, 'Aprobado por jefatura de Producción', actorJefe);
  assert.equal(aprobada.estado_aprobacion, 'aprobada');
  assert.equal(aprobada.estado_codigo, 'NUEVA');

  // 3b. Sistemas aprueba e incorpora al Backlog como Tarea -> pasa a ANALISIS
  const incorporada = await repo.approveSolicitudBySystems(solicitud.id, {
    equipo_sistemas: 'software',
    modalidad: 'soporte',
    nivel_jerarquia: 'tarea',
    sprint_id: null,
    comentario: 'Incorporada al backlog de Desarrollo'
  }, actorGabriel);
  assert.equal(incorporada.nivel_jerarquia, 'tarea');
  assert.equal(incorporada.estado_codigo, 'ANALISIS');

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

  // No permite asociar subtarea a una solicitud que no sea de nivel tarea (ej: solAreaNueva.id sigue siendo nivel solicitud)
  await assert.rejects(
    () => repo.createSolicitud({
      titulo: 'Subtarea sobre solicitud común',
      descripcion: 'El padre debe ser de nivel tarea.',
      nivel_jerarquia: 'subtarea',
      tipo_solicitud_id: 7,
      padre_id: solAreaNueva.id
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

  // Reordenamiento Kanban: solo las Tareas aparecen en el tablero (sin épicas ni subtareas)
  await repo.reorderKanbanColumn({ estado_id: 4, ordered_ids: [solicitud.id, 2], moved_solicitud_id: solicitud.id }, actorGabriel);
  const kanban = await repo.getKanbanData();
  const colEnProgreso = kanban.columnas.find((c) => c.id === 4);
  assert.equal(colEnProgreso.items[0].id, solicitud.id);
  assert.ok(kanban.columnas.every((col) => col.items.every((it) => ['tarea', 'subtarea'].includes(it.nivel_jerarquia))));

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

  const hydrateActor = (u) => {
    const esSysadmin = u.roles.includes('sysadmin');
    const esGerencia = u.roles.includes('gerencia');
    const esHardware = u.roles.includes('hardware');
    const esSoftware = u.roles.includes('software') || esSysadmin;
    return {
      ...u,
      es_sysadmin: esSysadmin,
      es_gerencia: esGerencia,
      es_equipo_sistemas: esHardware || esSoftware,
      equipo_sistemas: esHardware ? 'hardware' : esSoftware ? 'software' : null,
      rol_base: esHardware ? 'hardware' : esSoftware ? 'software' : esGerencia ? 'gerencia' : u.roles.includes('responsable') ? 'responsable' : 'solicitante',
      es_lider: u.roles.includes('responsable')
    };
  };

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

  // Formato HTML seguro para **negrita** y __subrayado__ eliminando etiquetas XSS (<script>)
  const safeHtml = formatRichTextToSafeHtml('**ok** __sub__ <script>alert(1)</script>');
  assert.equal(safeHtml, '<strong>ok</strong> <u>sub</u>');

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

test('Equipos independientes, opción A de aprobaciones, Gerencia, visibilidad cruzada y derivación', async () => {
  const repo = new MemoryRepository();
  const operario = await repo.findUserByEmail('operario@donyeyo.com.ar');
  const jefe = await repo.findUserByEmail('jefe.produccion@donyeyo.com.ar');
  const tecnico = await repo.findUserByEmail('soporte@donyeyo.com.ar');
  const dev = await repo.findUserByEmail('dev@donyeyo.com.ar');
  const gerencia = await repo.findUserByEmail('gerencia@donyeyo.com.ar');
  const gabriel = await repo.findUserByEmail('gabriel@donyeyo.com.ar');

  const hydrate = (u) => {
    const esSysadmin = u.roles.includes('sysadmin');
    const esGerencia = u.roles.includes('gerencia');
    const esHardware = u.roles.includes('hardware');
    const esSoftware = u.roles.includes('software') || esSysadmin;
    return {
      ...u,
      es_sysadmin: esSysadmin,
      es_gerencia: esGerencia,
      es_equipo_sistemas: esHardware || esSoftware,
      equipo_sistemas: esHardware ? 'hardware' : esSoftware ? 'software' : null,
      rol_base: esHardware ? 'hardware' : esSoftware ? 'software' : esGerencia ? 'gerencia' : u.roles.includes('responsable') ? 'responsable' : 'solicitante',
      es_lider: u.roles.includes('responsable')
    };
  };

  const aOp = hydrate(operario);
  const aJefe = hydrate(jefe);
  const aHw = hydrate(tecnico);
  const aSw = hydrate(dev);
  const aGer = hydrate(gerencia);
  const aSys = hydrate(gabriel);

  // Opción A: solo solicitante requiere aprobación de área; responsable/gerencia/hardware/software/sysadmin NO
  const { solicitud: sOp } = await repo.createSolicitud({
    titulo: 'Solicitud de operario pendiente',
    descripcion: 'Debe requerir aprobación de su responsable o Gerencia.',
    tipo_solicitud_id: 1,
    area_id: 2,
    prioridad_usuario: 'alta'
  }, aOp);
  assert.equal(sOp.requiere_aprobacion, true);
  assert.equal(sOp.estado_aprobacion, 'pendiente');

  for (const [label, actor] of [['responsable', aJefe], ['gerencia', aGer], ['hardware', aHw], ['software', aSw], ['sysadmin', aSys]]) {
    const { solicitud } = await repo.createSolicitud({
      titulo: `Solicitud de ${label}`,
      descripcion: 'No requiere aprobación de área.',
      tipo_solicitud_id: 1,
      area_id: actor.area_id || 1,
      prioridad_usuario: 'media'
    }, actor);
    assert.equal(solicitud.requiere_aprobacion, false, `Rol ${label} no debería requerir aprobación`);
    assert.equal(solicitud.estado_aprobacion, 'no_requerida');
  }

  // Gerencia puede aprobar solicitud pendiente de cualquier área
  const aprobadaGer = await repo.approveSolicitud(sOp.id, true, 'Aprobada por Gerencia General', aGer);
  assert.equal(aprobadaGer.estado_aprobacion, 'aprobada');

  // Técnico (hardware) crea una solicitud dirigida a software -> debe poder verla marcada como otro equipo
  const { solicitud: crossReq } = await repo.createSolicitud({
    titulo: 'Automatización para reportes de redes',
    descripcion: 'Creada por Técnico hacia Desarrollo.',
    tipo_solicitud_id: 1,
    equipo_sistemas: 'software',
    area_id: 1,
    prioridad_usuario: 'media'
  }, aHw);
  assert.equal(crossReq.equipo_sistemas, 'software');

  const listaHw = await repo.listSolicitudes({}, aHw);
  assert.ok(listaHw.some((x) => x.id === crossReq.id), 'Hardware debe ver solicitud propia creada hacia Software');

  // Desarrollo asigna sprint + responsable de software y luego deriva a hardware
  const swSprint = await repo.createSprint({
    codigo: 'SPR-SW-TEST',
    nombre: 'Sprint Software Test',
    equipo_sistemas: 'software',
    fecha_inicio: '2026-12-20',
    fecha_fin: '2026-12-30'
  }, aSw);
  assert.equal(swSprint.estado, 'planificado');
  await repo.updateSprint(swSprint.id, { estado: 'activo' }, aSw);

  const hwSprint = await repo.createSprint({
    codigo: 'SPR-HW-TEST',
    nombre: 'Sprint Hardware Test',
    equipo_sistemas: 'hardware',
    fecha_inicio: '2026-12-20',
    fecha_fin: '2026-12-30'
  }, aHw);
  await repo.updateSprint(hwSprint.id, { estado: 'activo' }, aHw);

  // Activar sprint en hardware no cierra el sprint activo de software
  const swSprintAfter = (await repo.listSprints({ equipo_sistemas: 'software' }, aSys)).find((s) => s.id === swSprint.id);
  const hwSprintAfter = (await repo.listSprints({ equipo_sistemas: 'hardware' }, aSys)).find((s) => s.id === hwSprint.id);
  assert.equal(swSprintAfter.estado, 'activo');
  assert.equal(hwSprintAfter.estado, 'activo');

  await repo.updateSolicitud(crossReq.id, { sprint_id: swSprint.id, asignado_a_id: dev.id }, aSw);
  const derivada = await repo.updateSolicitud(crossReq.id, { equipo_sistemas: 'hardware' }, aSw);
  assert.equal(derivada.equipo_sistemas, 'hardware');
  assert.equal(derivada.sprint_id, null);
  assert.equal(derivada.asignado_a_id, null);
  const derivadaDetalle = await repo.getSolicitudById(crossReq.id, aSys);
  assert.ok(derivadaDetalle.novedades.some((n) => n.tipo_novedad === 'sistema' && /derivad/i.test(n.contenido)));
});

test('Eliminación en cascada con constraints, checklist/contador y auto-cierre de Épica al cerrar tareas', async () => {
  const repo = new MemoryRepository();
  const gabriel = await repo.findUserByEmail('gabriel@donyeyo.com.ar');
  const aSys = {
    ...gabriel,
    es_sysadmin: true,
    es_gerencia: false,
    es_equipo_sistemas: true,
    equipo_sistemas: 'software',
    rol_base: 'software'
  };

  // Crear Épica + 1 Tarea + 2 Subtareas + vínculo a Objetivo
  const { solicitud: epica } = await repo.createSolicitud({
    titulo: 'Épica de prueba auto-cierre',
    descripcion: 'Agrupa tareas para validar auto-cierre y constraints.',
    nivel_jerarquia: 'epica',
    tipo_solicitud_id: 5,
    equipo_sistemas: 'software'
  }, aSys);

  const { solicitud: tarea } = await repo.createSolicitud({
    titulo: 'Tarea principal con subtareas',
    descripcion: 'Se validará contador y borrado en cascada.',
    nivel_jerarquia: 'tarea',
    tipo_solicitud_id: 6,
    epica_id: epica.id,
    equipo_sistemas: 'software'
  }, aSys);

  const { solicitud: sub1 } = await repo.createSolicitud({
    titulo: 'Subtarea A',
    descripcion: 'Item 1',
    nivel_jerarquia: 'subtarea',
    tipo_solicitud_id: 6,
    padre_id: tarea.id,
    equipo_sistemas: 'software'
  }, aSys);

  const { solicitud: sub2 } = await repo.createSolicitud({
    titulo: 'Subtarea B',
    descripcion: 'Item 2',
    nivel_jerarquia: 'subtarea',
    tipo_solicitud_id: 6,
    padre_id: tarea.id,
    equipo_sistemas: 'software'
  }, aSys);

  // Cerrar sub1 y verificar contador 1/2
  await repo.updateSolicitud(sub1.id, { estado_id: 7 }, aSys);
  const tareaHid = await repo.getSolicitudById(tarea.id, aSys);
  assert.equal(tareaHid.subtareas_total, 2);
  assert.equal(tareaHid.subtareas_completadas, 1);

  // No permite eliminar épica con tareas asociadas (409)
  await assert.rejects(
    () => repo.deleteSolicitud(epica.id, { confirm_subtareas: false }, aSys),
    (err) => err.statusCode === 409
  );

  // Cerrar única tarea -> auto-cierra la Épica a RESUELTA
  await repo.updateSolicitud(tarea.id, { estado_id: 7 }, aSys);
  const epicaClosed = await repo.getSolicitudById(epica.id, aSys);
  assert.equal(epicaClosed.estado_codigo, 'RESUELTA');

  // No permite crear subtarea bajo una tarea cerrada
  await assert.rejects(
    () => repo.createSolicitud({
      titulo: 'Subtarea tardía',
      descripcion: 'Debe rechazarse',
      nivel_jerarquia: 'subtarea',
      tipo_solicitud_id: 6,
      padre_id: tarea.id
    }, aSys),
    (err) => err.statusCode === 400
  );

  // Vincular tarea a objetivo y verificar delete-info + confirmación obligatoria de subtareas
  const objs = await repo.listObjetivos({}, aSys);
  await repo.linkSolicitudToObjetivo(objs[0].id, tarea.id);
  const delInfo = await repo.getSolicitudDeleteInfo(tarea.id, aSys);
  assert.equal(delInfo.subtareas_count, 2);
  assert.ok(delInfo.objetivos.length >= 1);

  await assert.rejects(
    () => repo.deleteSolicitud(tarea.id, { confirm_subtareas: false }, aSys),
    (err) => err.statusCode === 400
  );

  const delRes = await repo.deleteSolicitud(tarea.id, { confirm_subtareas: true }, aSys);
  assert.equal(delRes.ok, true);
  assert.equal(delRes.deleted_subtareas, 2);
  assert.equal(await repo.getSolicitudById(sub2.id, aSys), null);

  // Épica ya no tiene tareas -> sí puede eliminarse
  const delEp = await repo.deleteSolicitud(epica.id, {}, aSys);
  assert.equal(delEp.ok, true);

  // Auditoría registró el borrado en cascada y desvinculación de objetivos
  const audObj = await repo.listAuditoria({ tabla_nombre: 'objetivo_solicitudes' });
  assert.ok(audObj.some((r) => r.operacion === 'DELETE'));
});

test('WORKFLOW_ENFORCE_TRANSITIONS, edición de comentarios 6hs y rango de fechas en Dashboard', async () => {
  const repo = new MemoryRepository();
  const gabriel = await repo.findUserByEmail('gabriel@donyeyo.com.ar');
  const dev = await repo.findUserByEmail('dev@donyeyo.com.ar');
  const operario = await repo.findUserByEmail('operario@donyeyo.com.ar');

  const aDev = { ...dev, es_sysadmin: false, es_gerencia: false, es_equipo_sistemas: true, equipo_sistemas: 'software', rol_base: 'software' };
  const aGab = { ...gabriel, es_sysadmin: true, es_gerencia: false, es_equipo_sistemas: true, equipo_sistemas: 'software', rol_base: 'software' };
  const aOp = { ...operario, es_sysadmin: false, es_gerencia: false, es_equipo_sistemas: false, equipo_sistemas: null, rol_base: 'solicitante' };

  const { solicitud: tarea } = await repo.createSolicitud({
    titulo: 'Tarea para probar workflow y comentarios',
    descripcion: 'Validar env var y edición 6hs.',
    nivel_jerarquia: 'tarea',
    tipo_solicitud_id: 6,
    equipo_sistemas: 'software'
  }, aDev);

  const { solicitud: sub } = await repo.createSolicitud({
    titulo: 'Subtarea toggle libre',
    descripcion: 'Subtarea editable aunque workflow esté estricto',
    nivel_jerarquia: 'subtarea',
    tipo_solicitud_id: 6,
    padre_id: tarea.id,
    equipo_sistemas: 'software'
  }, aDev);

  const prevWf = process.env.WORKFLOW_ENFORCE_TRANSITIONS;
  try {
    // 1. Con workflow desactivado (false), salto libre de NUEVA(1) -> RESUELTA(7)
    process.env.WORKFLOW_ENFORCE_TRANSITIONS = 'false';
    const jumped = await repo.updateSolicitud(tarea.id, { estado_id: 7 }, aDev);
    assert.equal(jumped.estado_id, 7);

    // 2. Con workflow activado (true), salto inválido en tarea bloquea (400), pero subtarea sí permite check/uncheck libre
    process.env.WORKFLOW_ENFORCE_TRANSITIONS = 'true';
    await assert.rejects(
      () => repo.updateSolicitud(tarea.id, { estado_id: 1 }, aDev),
      (err) => err.statusCode === 400
    );
    const subDone = await repo.updateSolicitud(sub.id, { estado_id: 7 }, aDev);
    assert.equal(subDone.estado_id, 7);
    const subReopen = await repo.updateSolicitud(sub.id, { estado_id: 4 }, aDev);
    assert.equal(subReopen.estado_id, 4);
  } finally {
    process.env.WORKFLOW_ENFORCE_TRANSITIONS = prevWf;
  }

  // 3. Edición de comentarios hasta 6hs
  const nov = await repo.addNovedad(tarea.id, { tipo_novedad: 'avance', contenido: 'Borrador inicial' }, aDev);
  const edited = await repo.updateNovedad(tarea.id, nov.id, { contenido: 'Texto corregido' }, aDev);
  assert.equal(edited.contenido, 'Texto corregido');
  assert.equal(edited.editado, true);

  // Otro usuario no puede editar
  await assert.rejects(
    () => repo.updateNovedad(tarea.id, nov.id, { contenido: 'Intento ajeno' }, aOp),
    (err) => err.statusCode === 403
  );

  // Comentario > 6hs no puede editarse
  const targetNov = repo.novedades.find((n) => n.id === nov.id);
  targetNov.creado_en = new Date(Date.now() - 7 * 3600 * 1000).toISOString();
  await assert.rejects(
    () => repo.updateNovedad(tarea.id, nov.id, { contenido: 'Tarde' }, aDev),
    (err) => err.statusCode === 403
  );

  // Novedad de sistema no puede editarse
  const sysNov = await repo.addNovedad(tarea.id, { tipo_novedad: 'sistema', contenido: 'Registro automático' }, aGab);
  await assert.rejects(
    () => repo.updateNovedad(tarea.id, sysNov.id, { contenido: 'Editado' }, aGab),
    (err) => err.statusCode === 400
  );

  // 4. Dashboard filtra por rango de fechas (default 1 año)
  const dashDefault = await repo.getDashboardData(aGab, {});
  assert.ok(dashDefault.periodo.desde);
  assert.ok(dashDefault.periodo.hasta);
  assert.ok(dashDefault.kpis.total_visibles >= 1);

  const dashPast = await repo.getDashboardData(aGab, { desde: '2020-01-01', hasta: '2020-01-31' });
  assert.equal(dashPast.kpis.total_visibles, 0);
});

test('Regresión: mysqlRepository.addNovedad devuelve row sin referenciar id indefinido', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'repositories', 'mysqlRepository.js'), 'utf8');
  const start = src.indexOf('async addNovedad(');
  const end = src.indexOf('async updateNovedad(');
  assert.ok(start !== -1 && end > start, 'Debe existir addNovedad antes de updateNovedad');
  const body = src.slice(start, end);
  assert.ok(!/Number\(id\)/.test(body), 'addNovedad no debe referenciar Number(id)');
  assert.match(body, /return\s+row\s*;/);
});
