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
