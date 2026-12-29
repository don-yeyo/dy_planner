'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.NODE_ENV = 'test';
process.env.ALLOW_DEV_MOCK_AUTH = 'true';
process.env.APP_SECRET = 'test-dev-secret-key-at-least-32-chars-long';
process.env.ALLOWED_EMAIL_DOMAIN = 'donyeyo.com.ar';
process.env.EMAIL_INBOUND_WEBHOOK_SECRET = 'test-inbound-webhook-secret-123456';
process.env.ALERTA_SMTP_HOST = '';
process.env.TEAMS_ENABLED = 'false';
process.env.VAPID_PRIVATE_KEY = '';
process.env.DB_DRIVER = 'memory';

const app = require('../app');
const { MemoryRepository } = require('../repositories/memoryRepository');
const { setRepositoryForTests } = require('../repositories');
const { sanitizeRichHtml, stripHtmlToText } = require('../utils/richHtmlSanitizer');

function request(server, method, path, headers = {}, body = null) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path,
        method,
        headers: {
          'Content-Type': 'application/json',
          ...headers
        }
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, body: JSON.parse(data) });
          } catch {
            resolve({ status: res.statusCode, body: data });
          }
        });
      }
    );
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

test('sanitizeRichHtml elimina scripts/fuentes externas y conserva estructura, colores y tablas', () => {
  const dirty = '<h3 style="font-family:Comic Sans;color:#0d2c5c">Título</h3><p onclick="alert(1)">Texto <strong style="color:#dc2626">importante</strong></p><script>alert(1)</script><table><tr><td colspan="2">Celda</td></tr></table>';
  const clean = sanitizeRichHtml(dirty);
  assert.ok(!clean.includes('<script'));
  assert.ok(!clean.includes('onclick'));
  assert.ok(!clean.includes('Comic Sans'));
  assert.ok(clean.includes('<h3 style="color:#0d2c5c">Título</h3>'));
  assert.ok(clean.includes('<strong style="color:#dc2626">importante</strong>'));
  assert.ok(clean.includes('<table><tr><td colspan="2">Celda</td></tr></table>'));
  assert.equal(stripHtmlToText(clean), 'Título\nTexto importante\nCelda');
});

test('Solicitud simple entra como sin_clasificar (visible a ambos equipos), se clasifica al incorporar y al derivar limpia Sprint', async () => {
  const repo = new MemoryRepository();
  setRepositoryForTests(repo);

  const op = { ...(await repo.findUserByEmail('operario@donyeyo.com.ar')), es_sysadmin: false, es_gerencia: false, es_equipo_sistemas: false, rol_base: 'solicitante' };
  const hw = { ...(await repo.findUserByEmail('soporte@donyeyo.com.ar')), es_sysadmin: false, es_gerencia: false, es_equipo_sistemas: true, equipo_sistemas: 'hardware', rol_base: 'hardware' };
  const sw = { ...(await repo.findUserByEmail('dev@donyeyo.com.ar')), es_sysadmin: false, es_gerencia: false, es_equipo_sistemas: true, equipo_sistemas: 'software', rol_base: 'software' };

  const { solicitud } = await repo.createSolicitud({
    titulo: 'Necesito ayuda sin clasificar',
    descripcion: '<p>Detalle <strong>enriquecido</strong></p>',
    nivel_jerarquia: 'solicitud'
  }, op);

  assert.equal(solicitud.equipo_sistemas, 'sin_clasificar');
  assert.equal(solicitud.modalidad, null);

  const hwList = await repo.listSolicitudes({}, hw);
  const swList = await repo.listSolicitudes({}, sw);
  assert.ok(hwList.some((x) => x.id === solicitud.id));
  assert.ok(swList.some((x) => x.id === solicitud.id));

  // Incorporar sin equipo destino cuando está sin_clasificar falla con 400
  await assert.rejects(
    () => repo.approveSolicitudBySystems(solicitud.id, { nivel_jerarquia: 'tarea' }, hw),
    (err) => err.statusCode === 400
  );

  // Clasificar e incorporar como soporte para Hardware
  const inc = await repo.approveSolicitudBySystems(solicitud.id, {
    equipo_sistemas: 'hardware',
    modalidad: 'soporte',
    nivel_jerarquia: 'tarea',
    sprint_id: 3
  }, hw);
  assert.equal(inc.equipo_sistemas, 'hardware');
  assert.equal(inc.modalidad, 'soporte');
  assert.equal(inc.sprint_id, 3);

  // Al cambiar equipo destino a software enviando el sprint_id anterior, el sprint se limpia
  const moved = await repo.updateSolicitud(solicitud.id, {
    equipo_sistemas: 'software',
    sprint_id: 3
  }, sw);
  assert.equal(moved.equipo_sistemas, 'software');
  assert.equal(moved.sprint_id, null);
});

test('Autorizadores múltiples (cualquiera/todos, 1 rechazo rechaza en ambos) y enlaces firmados por email', async () => {
  const repo = new MemoryRepository();
  setRepositoryForTests(repo);
  const server = app.listen(0);

  try {
    const gab = { ...(await repo.findUserByEmail('gabriel@donyeyo.com.ar')), es_sysadmin: true, es_gerencia: false, es_equipo_sistemas: true, equipo_sistemas: 'software', rol_base: 'software' };
    const op = { ...(await repo.findUserByEmail('operario@donyeyo.com.ar')), es_sysadmin: false, es_gerencia: false, es_equipo_sistemas: false, rol_base: 'solicitante' };

    const { solicitud: s1 } = await repo.createSolicitud({
      titulo: 'Solicitud modo todos',
      descripcion: 'Probar aprobación múltiple en modo todos.',
      nivel_jerarquia: 'solicitud'
    }, op);

    const r1 = await repo.setSolicitudAutorizadores(s1.id, { autorizadores_ids: [4, 7], modo_aprobacion: 'todos' }, gab);
    assert.equal(r1.autorizadoresConToken.length, 2);
    const tokA = r1.autorizadoresConToken[0].rawToken;
    const tokB = r1.autorizadoresConToken[1].rawToken;

    // GET /verificar no ejecuta la acción
    const verif = await request(server, 'GET', `/api/aprobaciones-email/verificar?token=${tokA}`);
    assert.equal(verif.status, 200);
    assert.equal(verif.body.valido, true);
    assert.equal((await repo.getSolicitudById(s1.id, gab)).estado_aprobacion, 'pendiente');

    // Aprobación 1 en modo 'todos' deja pendiente
    const ap1 = await request(server, 'POST', '/api/aprobaciones-email/responder', {}, {
      token: tokA,
      accion: 'aprobar',
      comentario: 'OK por mi parte'
    });
    assert.equal(ap1.status, 200);
    assert.equal(ap1.body.estado_aprobacion_solicitud, 'pendiente');

    // Reuso del mismo token devuelve 409
    const reuse = await request(server, 'POST', '/api/aprobaciones-email/responder', {}, {
      token: tokA,
      accion: 'aprobar'
    });
    assert.equal(reuse.status, 409);

    // Rechazo sin motivo devuelve 400
    const badReject = await request(server, 'POST', '/api/aprobaciones-email/responder', {}, {
      token: tokB,
      accion: 'rechazar',
      comentario: ''
    });
    assert.equal(badReject.status, 400);

    // Aprobación 2 completa modo 'todos'
    const ap2 = await request(server, 'POST', '/api/aprobaciones-email/responder', {}, {
      token: tokB,
      accion: 'aprobar'
    });
    assert.equal(ap2.status, 200);
    assert.equal(ap2.body.estado_aprobacion_solicitud, 'aprobada');

    // Regla confirmada: en modo 'cualquiera', 1 solo rechazo ya rechaza toda la solicitud
    const { solicitud: s2 } = await repo.createSolicitud({
      titulo: 'Solicitud modo cualquiera rechazo',
      descripcion: 'Verificar que un rechazo rechaza incluso en modo cualquiera.',
      nivel_jerarquia: 'solicitud'
    }, op);
    const r2 = await repo.setSolicitudAutorizadores(s2.id, { autorizadores_ids: [4, 7], modo_aprobacion: 'cualquiera' }, gab);
    const rej = await request(server, 'POST', '/api/aprobaciones-email/responder', {}, {
      token: r2.autorizadoresConToken[0].rawToken,
      accion: 'rechazar',
      comentario: 'No corresponde al presupuesto actual'
    });
    assert.equal(rej.status, 200);
    assert.equal(rej.body.estado_aprobacion_solicitud, 'rechazada');
  } finally {
    server.close();
  }
});

test('Webhook entrante /api/webhooks/email-reply valida secreto, limpia cita y encadena novedad de contacto externo', async () => {
  const repo = new MemoryRepository();
  setRepositoryForTests(repo);
  const server = app.listen(0);

  try {
    const noSecret = await request(server, 'POST', '/api/webhooks/email-reply', {}, {
      from_email: 'proveedor@acme.com',
      subject: 'RE: [DY-0001] Consulta',
      body_text: 'Confirmado para mañana.'
    });
    assert.equal(noSecret.status, 401);

    const okRes = await request(
      server,
      'POST',
      '/api/webhooks/email-reply',
      { 'X-Webhook-Secret': process.env.EMAIL_INBOUND_WEBHOOK_SECRET },
      {
        from_email: 'proveedor@acme.com',
        from_name: 'Proveedor ACME',
        subject: 'RE: [DY-0001] Seguimiento de caso',
        body_text: 'Confirmamos entrega para el lunes.\n\nEl lun, 28 dic 2026 escribió:\n> texto anterior citado'
      }
    );
    assert.equal(okRes.status, 201);
    assert.equal(okRes.body.solicitud_codigo, 'DY-0001');

    const sol = await repo.findSolicitudByCodigo('DY-0001');
    const detail = await repo.getSolicitudById(sol.id);
    const lastNov = detail.novedades[detail.novedades.length - 1];
    assert.ok(lastNov.contenido.includes('Confirmamos entrega para el lunes.'));
    assert.ok(!lastNov.contenido.includes('texto anterior citado'));
    assert.equal(lastNov.autor_email, 'proveedor@acme.com');

    const extUser = await repo.findUserByEmail('proveedor@acme.com');
    assert.equal(extUser.es_externo, true);
  } finally {
    server.close();
  }
});

test('sanitizeRichHtml permite <img data-adjunto-id> seguro y descarta src/onerror o img sin data-adjunto-id', () => {
  const mixed = '<p>Error ERP</p><img data-adjunto-id="15" src="javascript:alert(1)" onerror="alert(1)" alt="Pantalla ERP" /><img src="https://evil.example/x.png" alt="Externa" /><img data-adjunto-id="abc" alt="Invalida" />';
  const clean = sanitizeRichHtml(mixed);
  assert.ok(clean.includes('<img data-adjunto-id="15" alt="Pantalla ERP" />'));
  assert.ok(!clean.includes('javascript:'));
  assert.ok(!clean.includes('onerror'));
  assert.ok(!clean.includes('evil.example'));
  assert.ok(!clean.includes('Invalida'));
  assert.ok(stripHtmlToText(clean).includes('[Captura adjunta]'));
});

test('Reapertura de solicitud rechazada por Sistemas (directa y con nueva aprobacion) y 409 para externos ante estado ya decidido', async () => {
  const repo = new MemoryRepository();
  setRepositoryForTests(repo);
  const server = app.listen(0);

  try {
    const gab = { ...(await repo.findUserByEmail('gabriel@donyeyo.com.ar')), roles: ['software', 'sysadmin'], es_sysadmin: true, es_gerencia: false, es_equipo_sistemas: true, equipo_sistemas: 'software', rol_base: 'software' };
    const op = { ...(await repo.findUserByEmail('operario@donyeyo.com.ar')), roles: ['solicitante'], es_sysadmin: false, es_gerencia: false, es_equipo_sistemas: false, rol_base: 'solicitante' };
    const resp = { ...(await repo.findUserByEmail('gerente@donyeyo.com.ar')), roles: ['responsable'], es_sysadmin: false, es_gerencia: false, es_equipo_sistemas: false, es_lider: true, rol_base: 'responsable' };

    const { solicitud: s1 } = await repo.createSolicitud({
      titulo: 'Caso para rechazar y reabrir',
      descripcion: 'Detalle de prueba para reapertura.',
      nivel_jerarquia: 'solicitud'
    }, op);

    const assigned = await repo.setSolicitudAutorizadores(s1.id, { autorizadores_ids: [4], modo_aprobacion: 'cualquiera' }, gab);
    const oldToken = assigned.autorizadoresConToken[0].rawToken;

    // Adjunto inline y descarga scoped por token de aprobación
    const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    const adj = await repo.addAdjunto({
      solicitud_id: s1.id,
      es_inline: true,
      originalName: 'captura.png',
      nombre_almacenado: 'captura-test.png',
      mimeType: 'image/png',
      ext: '.png',
      size: pngBuf.length,
      sha256: '0'.repeat(64),
      storage_driver: 'db',
      contenido_blob: pngBuf
    }, op);
    assert.equal(adj.es_inline, true);

    const imgOk = await request(server, 'GET', `/api/aprobaciones-email/adjunto/${adj.id}?token=${oldToken}`);
    assert.equal(imgOk.status, 200);

    const imgBadTok = await request(server, 'GET', `/api/aprobaciones-email/adjunto/${adj.id}?token=invalid-token-1234567890`);
    assert.equal(imgBadTok.status, 404);

    // Autorizador rechaza vía enlace email
    const rejRes = await request(server, 'POST', '/api/aprobaciones-email/responder', {}, {
      token: oldToken,
      accion: 'rechazar',
      comentario: 'Falta información de costos'
    });
    assert.equal(rejRes.status, 200);
    assert.equal(rejRes.body.estado_aprobacion_solicitud, 'rechazada');

    // Reintento por email devuelve 409 indicando comunicarse con Sistemas para reabrir
    const retryEmail = await request(server, 'POST', '/api/aprobaciones-email/responder', {}, {
      token: oldToken,
      accion: 'aprobar'
    });
    assert.equal(retryEmail.status, 409);
    assert.match(retryEmail.body.error, /comunicate con el equipo de Sistemas para reabrir/i);

    // Reintento por responsable externo vía approveSolicitud devuelve 409 indicando Sistemas
    await assert.rejects(
      () => repo.approveSolicitud(s1.id, true, 'Me arrepentí', resp),
      (err) => err.statusCode === 409 && /comunicate con el equipo de Sistemas para reabrir/i.test(err.message)
    );

    // Solicitante no puede reabrir (403)
    await assert.rejects(
      () => repo.reabrirSolicitud(s1.id, { comentario: 'Intento' }, op),
      (err) => err.statusCode === 403
    );

    // Sistemas reabre solicitando nueva aprobación -> resetea autorizadores con nuevo token
    const reopened1 = await repo.reabrirSolicitud(s1.id, {
      comentario: 'Ya adjuntaron costos',
      solicitar_nueva_aprobacion: true
    }, gab);
    assert.equal(reopened1.solicitud.estado_aprobacion, 'pendiente');
    assert.equal(reopened1.solicitud.cerrado_en, null);
    assert.equal(reopened1.autorizadoresConToken.length, 1);
    assert.notEqual(reopened1.autorizadoresConToken[0].rawToken, oldToken);

    // No se puede reabrir una solicitud que no está rechazada (400)
    await assert.rejects(
      () => repo.reabrirSolicitud(s1.id, {}, gab),
      (err) => err.statusCode === 400
    );

    // Rechazar nuevamente y reabrir de forma directa (sin pedir nueva aprobación)
    await repo.approveSolicitud(s1.id, false, 'Rechazo 2', gab);
    const reopened2 = await repo.reabrirSolicitud(s1.id, {
      comentario: 'Se atiende directo',
      solicitar_nueva_aprobacion: false
    }, gab);
    assert.equal(reopened2.solicitud.estado_aprobacion, 'no_requerida');
    assert.equal(reopened2.solicitud.estado_codigo, 'NUEVA');
    assert.equal(reopened2.solicitud.cerrado_en, null);
    assert.equal(reopened2.autorizadoresConToken.length, 0);
  } finally {
    server.close();
  }
});

test('Zona de Peligro (reset-operativo): solo sysadmin, exige "vaciar", dependencias de objetivos/informes, preserva maestros y auditoría', async () => {
  const repo = new MemoryRepository();
  setRepositoryForTests(repo);

  const gab = { ...(await repo.findUserByEmail('gabriel@donyeyo.com.ar')), roles: ['software', 'sysadmin'], es_sysadmin: true, es_gerencia: false, es_equipo_sistemas: true, equipo_sistemas: 'software', rol_base: 'software' };
  const dev = { ...(await repo.findUserByEmail('dev@donyeyo.com.ar')), roles: ['software'], es_sysadmin: false, es_gerencia: false, es_equipo_sistemas: true, equipo_sistemas: 'software', rol_base: 'software' };

  const usuariosAntes = repo.usuarios.length;
  const areasAntes = repo.areas.length;
  const tiposAntes = repo.tipos_solicitud.length;
  const auditoriaAntes = repo.auditoria.length;

  // No-sysadmin bloqueado con 403
  await assert.rejects(
    () => repo.resetOperationalData({ confirmacion: 'vaciar', incluir_solicitudes: true }, dev),
    (err) => err.statusCode === 403
  );

  // Confirmación incorrecta bloqueada con 400
  await assert.rejects(
    () => repo.resetOperationalData({ confirmacion: 'borrar', incluir_solicitudes: true }, gab),
    (err) => err.statusCode === 400
  );

  // Objetivos o historial de informes sin ítems ágiles bloqueado con 400
  await assert.rejects(
    () => repo.resetOperationalData({ confirmacion: 'vaciar', incluir_objetivos: true }, gab),
    (err) => err.statusCode === 400
  );
  await assert.rejects(
    () => repo.resetOperationalData({ confirmacion: 'vaciar', incluir_notificaciones_log: true }, gab),
    (err) => err.statusCode === 400
  );

  // Vaciado selectivo completo con confirmación "vaciar"
  const res = await repo.resetOperationalData({
    confirmacion: 'vaciar',
    incluir_solicitudes: true,
    incluir_items_agiles: true,
    incluir_sprints: true,
    incluir_objetivos: true,
    incluir_notificaciones_log: true
  }, gab);

  assert.equal(res.ok, true);
  assert.equal(res.resumen_actual.solicitudes, 0);
  assert.equal(res.resumen_actual.items_agiles, 0);
  assert.equal(res.resumen_actual.sprints, 0);
  assert.equal(res.resumen_actual.objetivos, 0);
  assert.equal(res.resumen_actual.notificaciones_log, 0);

  // Maestros intactos
  assert.equal(repo.usuarios.length, usuariosAntes);
  assert.equal(repo.areas.length, areasAntes);
  assert.equal(repo.tipos_solicitud.length, tiposAntes);

  // Auditoría NUNCA se vacía y registra explícitamente el reinicio
  assert.ok(repo.auditoria.length >= auditoriaAntes + 1);
  const resetAudit = repo.auditoria.find((a) => a.tabla_nombre === 'sistema_mantenimiento' && a.registro_id === 'reset_operativo');
  assert.ok(resetAudit);
  assert.equal(resetAudit.operacion, 'DELETE');
  assert.equal(resetAudit.usuario_actor, gab.email);
  assert.equal(resetAudit.datos_nuevos_json?.auditoria_preservada, true);
});

test('Tablero Kanban incluye tareas/subtareas sin sprint, soporta sprint_id=none e incluir_epicas', async () => {
  const repo = new MemoryRepository();
  setRepositoryForTests(repo);
  const gab = { ...(await repo.findUserByEmail('gabriel@donyeyo.com.ar')), roles: ['software', 'sysadmin'], es_sysadmin: true, es_gerencia: false, es_equipo_sistemas: true, equipo_sistemas: 'software', rol_base: 'software' };

  const { solicitud: tareaSinSprint } = await repo.createSolicitud({
    titulo: 'Tarea sin sprint visible en Kanban',
    descripcion: '<p>Debe verse sin sprint</p>',
    nivel_jerarquia: 'tarea',
    equipo_sistemas: 'software',
    sprint_id: null
  }, gab);

  const boardDefault = await repo.getKanbanData({ equipo_sistemas: 'software' }, gab);
  const allDefaultIds = boardDefault.columnas.flatMap((c) => c.items.map((i) => i.id));
  assert.ok(allDefaultIds.includes(tareaSinSprint.id));

  const boardNoSprint = await repo.getKanbanData({ equipo_sistemas: 'software', sprint_id: 'none' }, gab);
  const noSprintItems = boardNoSprint.columnas.flatMap((c) => c.items);
  assert.ok(noSprintItems.some((i) => i.id === tareaSinSprint.id));
  assert.ok(noSprintItems.every((i) => !i.sprint_id));

  const { solicitud: epica } = await repo.createSolicitud({
    titulo: 'Épica Kanban toggle',
    descripcion: '<p>Épica visible con switch</p>',
    nivel_jerarquia: 'epica',
    equipo_sistemas: 'software'
  }, gab);

  const boardNoEpicas = await repo.getKanbanData({ equipo_sistemas: 'software', incluir_epicas: false }, gab);
  assert.ok(!boardNoEpicas.columnas.flatMap((c) => c.items.map((i) => i.id)).includes(epica.id));

  const boardWithEpicas = await repo.getKanbanData({ equipo_sistemas: 'software', incluir_epicas: true }, gab);
  assert.ok(boardWithEpicas.columnas.flatMap((c) => c.items.map((i) => i.id)).includes(epica.id));
});

test('Checklist independiente (solicitud_checklist), subtarea completa y sanitización HTML en novedades', async () => {
  const repo = new MemoryRepository();
  setRepositoryForTests(repo);
  const gab = { ...(await repo.findUserByEmail('gabriel@donyeyo.com.ar')), roles: ['software', 'sysadmin'], es_sysadmin: true, es_gerencia: false, es_equipo_sistemas: true, equipo_sistemas: 'software', rol_base: 'software' };

  const { solicitud: tarea } = await repo.createSolicitud({
    titulo: 'Tarea con checklist y subtarea',
    descripcion: '<p>Principal</p>',
    nivel_jerarquia: 'tarea',
    equipo_sistemas: 'software'
  }, gab);

  const chk1 = await repo.addChecklistItem(tarea.id, { texto: 'Revisar esquema' }, gab);
  assert.equal(chk1.completado, false);
  const chk1Upd = await repo.updateChecklistItem(tarea.id, chk1.id, { completado: true }, gab);
  assert.equal(chk1Upd.completado, true);

  const detail = await repo.getSolicitudById(tarea.id, gab);
  assert.equal(detail.checklist_total, 1);
  assert.equal(detail.checklist_completados, 1);
  assert.equal(detail.checklist.length, 1);

  const deletedChk = await repo.deleteChecklistItem(tarea.id, chk1.id, gab);
  assert.equal(deletedChk, true);

  const { solicitud: sub } = await repo.createSolicitud({
    titulo: 'Subtarea completa hija',
    descripcion: '<p>Detalle completo de la subtarea</p>',
    nivel_jerarquia: 'subtarea',
    padre_id: tarea.id,
    asignado_a_id: gab.id,
    equipo_sistemas: 'software'
  }, gab);
  assert.equal(sub.padre_id, tarea.id);
  assert.equal(sub.asignado_a_id, gab.id);

  const nov = await repo.addNovedad(sub.id, {
    tipo_novedad: 'avance',
    contenido: '<p>Ok</p><img data-adjunto-id="12" src="javascript:alert(1)" onerror="alert(1)" alt="Captura" /><script>alert(1)</script>'
  }, gab);
  assert.ok(nov.contenido.includes('<img data-adjunto-id="12" alt="Captura" />'));
  assert.ok(!nov.contenido.includes('<script'));
  assert.ok(!nov.contenido.includes('onerror'));
});

test('Relaciones visibles en listSolicitudes y getSolicitudById con puede_ver_destino para usuarios externos', async () => {
  const repo = new MemoryRepository();
  setRepositoryForTests(repo);
  const gab = { ...(await repo.findUserByEmail('gabriel@donyeyo.com.ar')), roles: ['software', 'sysadmin'], es_sysadmin: true, es_gerencia: false, es_equipo_sistemas: true, equipo_sistemas: 'software', rol_base: 'software' };
  const op = { ...(await repo.findUserByEmail('operario@donyeyo.com.ar')), roles: ['solicitante'], es_sysadmin: false, es_gerencia: false, es_equipo_sistemas: false, rol_base: 'solicitante' };

  const { solicitud: solOp } = await repo.createSolicitud({
    titulo: 'Solicitud visible del operario',
    descripcion: 'Pedido propio del operario',
    nivel_jerarquia: 'solicitud'
  }, op);
  const { solicitud: solInterna } = await repo.createSolicitud({
    titulo: 'Tarea interna de Sistemas',
    descripcion: 'Trabajo interno sin acceso directo del operario',
    nivel_jerarquia: 'tarea',
    equipo_sistemas: 'software'
  }, gab);

  await repo.addRelacion(solOp.id, solInterna.id, 'es_bloqueada_por', gab);

  const detailOp = await repo.getSolicitudById(solOp.id, op);
  assert.equal(detailOp.relaciones.length, 1);
  assert.equal(detailOp.relaciones[0].destino_codigo, solInterna.codigo);
  assert.equal(detailOp.relaciones[0].puede_ver_destino, false);

  const listOp = await repo.listSolicitudes({}, op);
  const foundOp = listOp.find((s) => s.id === solOp.id);
  assert.equal(foundOp.relaciones.length, 1);
  assert.equal(foundOp.relaciones[0].puede_ver_destino, false);

  const detailGab = await repo.getSolicitudById(solOp.id, gab);
  assert.equal(detailGab.relaciones[0].puede_ver_destino, true);
});

test('Solicitud sin_clasificar es visible para Hardware, Software, Gerencia y Responsable hasta aprobarla en un equipo', async () => {
  const repo = new MemoryRepository();
  setRepositoryForTests(repo);
  const op = { ...(await repo.findUserByEmail('operario@donyeyo.com.ar')), roles: ['solicitante'], es_sysadmin: false, es_gerencia: false, es_equipo_sistemas: false, rol_base: 'solicitante' };
  const hw = { ...(await repo.findUserByEmail('soporte@donyeyo.com.ar')), roles: ['hardware'], es_sysadmin: false, es_gerencia: false, es_equipo_sistemas: true, equipo_sistemas: 'hardware', rol_base: 'hardware' };
  const sw = { ...(await repo.findUserByEmail('dev@donyeyo.com.ar')), roles: ['software'], es_sysadmin: false, es_gerencia: false, es_equipo_sistemas: true, equipo_sistemas: 'software', rol_base: 'software' };
  const ger = { ...(await repo.findUserByEmail('gerencia@donyeyo.com.ar')), roles: ['gerencia'], es_sysadmin: false, es_gerencia: true, es_equipo_sistemas: false, rol_base: 'gerencia' };
  const resp = { ...(await repo.findUserByEmail('jefe.produccion@donyeyo.com.ar')), roles: ['responsable'], es_sysadmin: false, es_gerencia: false, es_equipo_sistemas: false, es_lider: true, rol_base: 'responsable' };

  const { solicitud } = await repo.createSolicitud({
    titulo: 'Solicitud externa sin clasificar',
    descripcion: 'Debe verse por ambos equipos, gerencia y responsable.',
    nivel_jerarquia: 'solicitud',
    equipo_sistemas: 'sin_clasificar'
  }, op);
  assert.equal(solicitud.equipo_sistemas, 'sin_clasificar');

  // Todos ven la solicitud sin clasificar incluso si se envía filtro de equipo
  for (const [label, list] of [
    ['hw filtered', await repo.listSolicitudes({ equipo_sistemas: 'hardware' }, hw)],
    ['sw filtered', await repo.listSolicitudes({ equipo_sistemas: 'software' }, sw)],
    ['ger filtered hw', await repo.listSolicitudes({ equipo_sistemas: 'hardware' }, ger)],
    ['ger all', await repo.listSolicitudes({}, ger)],
    ['resp', await repo.listSolicitudes({}, resp)]
  ]) {
    assert.ok(list.some((s) => s.id === solicitud.id), `Esperaba que ${label} viera la solicitud sin_clasificar`);
  }

  // En consulta estrictamente ágil (tareas/épicas/sprints), NO se cuela una solicitud sin_clasificar
  const agileHw = await repo.listSolicitudes({ equipo_sistemas: 'hardware', nivel_jerarquia: 'tarea' }, hw);
  assert.ok(!agileHw.some((s) => s.id === solicitud.id));

  // Al aprobarla e incorporarla para Hardware, Software deja de verla y Hardware/Gerencia/Responsable sí la ven
  await repo.approveSolicitudBySystems(solicitud.id, {
    equipo_sistemas: 'hardware',
    nivel_jerarquia: 'tarea',
    comentario: 'Tomada por el equipo Técnico'
  }, hw);

  assert.ok((await repo.listSolicitudes({ equipo_sistemas: 'hardware' }, hw)).some((s) => s.id === solicitud.id));
  assert.ok((await repo.listSolicitudes({}, ger)).some((s) => s.id === solicitud.id));
  assert.ok((await repo.listSolicitudes({}, resp)).some((s) => s.id === solicitud.id));
  assert.ok(!(await repo.listSolicitudes({}, sw)).some((s) => s.id === solicitud.id));
  assert.ok(!(await repo.listSolicitudes({ equipo_sistemas: 'software' }, sw)).some((s) => s.id === solicitud.id));

  // Verificar que el comentario de aprobación se registra como público
  const detail = await repo.getSolicitudById(solicitud.id, op);
  const aprobNov = detail.novedades.find((n) => n.tipo_novedad === 'aprobacion');
  assert.ok(aprobNov);
  assert.equal(aprobNov.visibilidad, 'publica');
  assert.ok(aprobNov.contenido.includes('Tomada por el equipo Técnico'));

  // Verificar rechazo con motivo público desde una solicitud nueva
  const { solicitud: sol2 } = await repo.createSolicitud({
    titulo: 'Solicitud para rechazar',
    descripcion: 'Caso para probar motivo público de rechazo.',
    nivel_jerarquia: 'solicitud',
    equipo_sistemas: 'sin_clasificar'
  }, op);
  const rejected = await repo.approveSolicitud(sol2.id, false, 'Fuera de alcance actual', hw);
  assert.equal(rejected.estado_aprobacion, 'rechazada');
  const rejDetail = await repo.getSolicitudById(sol2.id, op);
  const rejNov = rejDetail.novedades.find((n) => n.tipo_novedad === 'aprobacion');
  assert.ok(rejNov);
  assert.equal(rejNov.visibilidad, 'publica');
  assert.ok(rejNov.contenido.includes('Fuera de alcance actual'));
});
