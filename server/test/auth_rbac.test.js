'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.NODE_ENV = 'development';
process.env.ALLOW_DEV_MOCK_AUTH = 'true';
process.env.APP_SECRET = 'test-dev-secret-key-at-least-32-chars-long';
process.env.DEV_MOCK_USER_EMAIL = 'operario@donyeyo.com.ar';
process.env.DEV_MOCK_USER_NAME = 'Ana Martínez';
process.env.DB_DRIVER = 'memory';

const app = require('../app');
const { MemoryRepository } = require('../repositories/memoryRepository');
const { setRepositoryForTests } = require('../repositories');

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

test('Autenticación y RBAC: rechaza sin Bearer, ignora X-User-Email y restringe rutas de Sistemas', async () => {
  const repo = new MemoryRepository();
  setRepositoryForTests(repo);
  const server = app.listen(0);

  try {
    // 1. Sin token ni siquiera con X-User-Email suplantado
    const unauth = await request(server, 'GET', '/api/me', {
      'X-User-Email': 'gabriel@donyeyo.com.ar'
    });
    assert.equal(unauth.status, 401);

    // 2. Usuario solicitante autenticado con dev token
    const me = await request(server, 'GET', '/api/me', {
      Authorization: 'Bearer DEV_LOCAL_TOKEN'
    });
    assert.equal(me.status, 200);
    assert.equal(me.body.user.email, 'operario@donyeyo.com.ar');
    assert.equal(me.body.user.es_equipo_sistemas, false);
    assert.equal(typeof me.body.user.pendientes_aprobacion_count, 'number');

    // 3. Solicitante no puede acceder al Tablero ni a configuraciones
    const kanbanForbidden = await request(server, 'GET', '/api/kanban', {
      Authorization: 'Bearer DEV_LOCAL_TOKEN'
    });
    assert.equal(kanbanForbidden.status, 403);

    const cfgForbidden = await request(server, 'GET', '/api/configuraciones', {
      Authorization: 'Bearer DEV_LOCAL_TOKEN'
    });
    assert.equal(cfgForbidden.status, 403);

    // 4. Exclusividad de rol: otorgamos rol software (sin proyectos/helpdesk) y verificamos acceso a Kanban
    await repo.updateUser(5, { roles: ['software'] }, 'test@donyeyo.com.ar');
    const kanbanOk = await request(server, 'GET', '/api/kanban', {
      Authorization: 'Bearer DEV_LOCAL_TOKEN'
    });
    assert.equal(kanbanOk.status, 200);
    assert.ok(Array.isArray(kanbanOk.body.columnas));

    // 5. Validación de exclusividad de roles vía API como Sysadmin
    const gabImp = await request(server, 'POST', '/api/dev/impersonate', {}, { email: 'gabriel@donyeyo.com.ar' });
    const gabAuth = { Authorization: `Bearer ${gabImp.body.token}` };

    const invalidMulti = await request(server, 'PATCH', '/api/usuarios/2', gabAuth, {
      roles: ['hardware', 'software']
    });
    assert.equal(invalidMulti.status, 400);

    const invalidHwSysadmin = await request(server, 'PATCH', '/api/usuarios/2', gabAuth, {
      roles: ['hardware', 'sysadmin']
    });
    assert.equal(invalidHwSysadmin.status, 400);

    const validSwSysadmin = await request(server, 'PATCH', '/api/usuarios/3', gabAuth, {
      roles: ['software', 'sysadmin']
    });
    assert.equal(validSwSysadmin.status, 200);
    assert.deepEqual(validSwSysadmin.body.usuario.roles.sort(), ['software', 'sysadmin']);
    // Restore user 3 back to software only
    await request(server, 'PATCH', '/api/usuarios/3', gabAuth, { roles: ['software'] });

    // 6. Gerencia: lectura de tableros/objetivos/informes, sin mutaciones ni auditoría ni configuraciones
    const gerImp = await request(server, 'POST', '/api/dev/impersonate', {}, { email: 'gerencia@donyeyo.com.ar' });
    const gerAuth = { Authorization: `Bearer ${gerImp.body.token}` };

    const gerKanban = await request(server, 'GET', '/api/kanban', gerAuth);
    assert.equal(gerKanban.status, 200);
    const gerObj = await request(server, 'GET', '/api/objetivos', gerAuth);
    assert.equal(gerObj.status, 200);
    const gerInf = await request(server, 'GET', '/api/informes/gerencial', gerAuth);
    assert.equal(gerInf.status, 200);

    const gerSprintPost = await request(server, 'POST', '/api/sprints', gerAuth, {
      codigo: 'SPR-GER-NO',
      nombre: 'No permitido',
      fecha_inicio: '2026-12-20',
      fecha_fin: '2026-12-30'
    });
    assert.equal(gerSprintPost.status, 403);
    const gerAud = await request(server, 'GET', '/api/auditoria', gerAuth);
    assert.equal(gerAud.status, 403);
    const gerCfg = await request(server, 'GET', '/api/configuraciones', gerAuth);
    assert.equal(gerCfg.status, 403);

    // 7. Técnico de Hardware (no sysadmin): accede a auditoría acotada a su equipo, NO a configuraciones
    const hwImp = await request(server, 'POST', '/api/dev/impersonate', {}, { email: 'soporte@donyeyo.com.ar' });
    const hwAuth = { Authorization: `Bearer ${hwImp.body.token}` };

    const hwAud = await request(server, 'GET', '/api/auditoria', hwAuth);
    assert.equal(hwAud.status, 200);
    assert.ok(Array.isArray(hwAud.body.items));
    assert.equal(hwAud.body.items.some((r) => ['configuraciones', 'usuarios'].includes(r.tabla_nombre)), false);

    const hwCfg = await request(server, 'GET', '/api/configuraciones', hwAuth);
    assert.equal(hwCfg.status, 403);

    // 8. CRUD completo de Usuarios con validación de dominio, duplicados, constraints y promoción solicitante -> responsable
    const prevDomain = process.env.ALLOWED_EMAIL_DOMAIN;
    process.env.ALLOWED_EMAIL_DOMAIN = 'donyeyo.com.ar';
    try {
      const badExtRole = await request(server, 'POST', '/api/usuarios', gabAuth, {
        nombre: 'Usuario Externo',
        email: 'externo@otro.com',
        roles: ['software']
      });
      assert.equal(badExtRole.status, 400);

      const okExternal = await request(server, 'POST', '/api/usuarios', gabAuth, {
        nombre: 'Autorizador Externo',
        email: 'externo@otro.com',
        roles: ['responsable']
      });
      assert.equal(okExternal.status, 201);
      assert.equal(okExternal.body.usuario.es_externo, true);
      await request(server, 'DELETE', `/api/usuarios/${okExternal.body.usuario.id}`, gabAuth);

      const quickRes = await request(server, 'POST', '/api/usuarios/autorizador-rapido', gabAuth, {
        nombre: 'Autorizador Rápido',
        email: 'rapido@externo.com'
      });
      assert.equal(quickRes.status, 201);
      assert.equal(quickRes.body.creado, true);
      assert.equal(quickRes.body.usuario.es_externo, true);
      assert.deepEqual(quickRes.body.usuario.roles, ['responsable']);
      await request(server, 'DELETE', `/api/usuarios/${quickRes.body.usuario.id}`, gabAuth);

      const createdUsr = await request(server, 'POST', '/api/usuarios', gabAuth, {
        nombre: 'Nuevo Colaborador',
        email: 'nuevo.colab@donyeyo.com.ar',
        area_id: null,
        roles: ['solicitante']
      });
      assert.equal(createdUsr.status, 201);
      const newUid = createdUsr.body.usuario.id;
      assert.equal(createdUsr.body.usuario.area_id, null);

      const dupUsr = await request(server, 'POST', '/api/usuarios', gabAuth, {
        nombre: 'Duplicado',
        email: 'nuevo.colab@donyeyo.com.ar',
        roles: ['solicitante']
      });
      assert.equal(dupUsr.status, 409);

      // Usuario nuevo sin historial puede eliminarse
      const delOk = await request(server, 'DELETE', `/api/usuarios/${newUid}`, gabAuth);
      assert.equal(delOk.status, 200);

      // Usuario con historial (operario id=5) es bloqueado con 409
      const delBlocked = await request(server, 'DELETE', '/api/usuarios/5', gabAuth);
      assert.equal(delBlocked.status, 409);

      // Promoción solicitante -> responsable pasa solicitudes pendientes a Nueva (pendiente de Sistemas)
      const promoUsr = await request(server, 'POST', '/api/usuarios', gabAuth, {
        nombre: 'Sin Area Inicial',
        email: 'sin.area@donyeyo.com.ar',
        roles: ['solicitante']
      });
      const promoImp = await request(server, 'POST', '/api/dev/impersonate', {}, { email: 'sin.area@donyeyo.com.ar' });
      const promoSol = await request(
        server,
        'POST',
        '/api/solicitudes',
        { Authorization: `Bearer ${promoImp.body.token}` },
        {
          titulo: 'Alta de acceso corporativo',
          descripcion: 'Usuario nuevo sin área ni responsable.',
          tipo_solicitud_id: 1,
          prioridad_usuario: 'media'
        }
      );
      assert.equal(promoSol.status, 201);
      assert.equal(promoSol.body.solicitud.estado_aprobacion, 'pendiente');
      assert.equal(promoSol.body.solicitud.estado_codigo, 'PEND_APROBACION');

      const promoted = await request(server, 'PATCH', `/api/usuarios/${promoUsr.body.usuario.id}`, gabAuth, {
        roles: ['responsable']
      });
      assert.equal(promoted.status, 200);

      const solAfterPromo = await request(server, 'GET', `/api/solicitudes/${promoSol.body.solicitud.id}`, gabAuth);
      assert.equal(solAfterPromo.status, 200);
      assert.equal(solAfterPromo.body.solicitud.estado_codigo, 'NUEVA');
      assert.equal(solAfterPromo.body.solicitud.estado_aprobacion, 'no_requerida');
    } finally {
      process.env.ALLOWED_EMAIL_DOMAIN = prevDomain;
    }
  } finally {
    server.close();
  }
});

test('Bypass dev de impersonación en localhost: lista usuarios, firma HMAC válida, rechaza manipulación y se apaga en producción', async () => {
  const repo = new MemoryRepository();
  setRepositoryForTests(repo);
  const server = app.listen(0);

  const prevEnv = process.env.NODE_ENV;
  try {
    // 1. En desarrollo local con ALLOW_DEV_MOCK_AUTH=true lista usuarios activos
    const listRes = await request(server, 'GET', '/api/dev/users');
    assert.equal(listRes.status, 200);
    assert.ok(listRes.body.items.length >= 2);

    // 2. Genera token HMAC firmado para otro usuario
    const impRes = await request(server, 'POST', '/api/dev/impersonate', {}, { email: 'gabriel@donyeyo.com.ar' });
    assert.equal(impRes.status, 200);
    assert.ok(impRes.body.token.startsWith('dev-sim.'));
    assert.equal(impRes.body.user.email, 'gabriel@donyeyo.com.ar');

    // 3. El token funciona en /api/me
    const meSim = await request(server, 'GET', '/api/me', {
      Authorization: `Bearer ${impRes.body.token}`
    });
    assert.equal(meSim.status, 200);
    assert.equal(meSim.body.user.email, 'gabriel@donyeyo.com.ar');
    assert.equal(meSim.body.user.provider, 'dev-impersonate');

    // 4. Token manipulado es rechazado con 401
    const tampered = `${impRes.body.token.slice(0, -1)}0`;
    const badRes = await request(server, 'GET', '/api/me', {
      Authorization: `Bearer ${tampered}`
    });
    assert.equal(badRes.status, 401);

    // 5. En producción los endpoints responden 404 y el token dev es rechazado
    process.env.NODE_ENV = 'production';
    const prodUsers = await request(server, 'GET', '/api/dev/users');
    assert.equal(prodUsers.status, 404);
    const prodImp = await request(server, 'POST', '/api/dev/impersonate', {}, { email: 'gabriel@donyeyo.com.ar' });
    assert.equal(prodImp.status, 404);
    const prodMe = await request(server, 'GET', '/api/me', {
      Authorization: `Bearer ${impRes.body.token}`
    });
    assert.equal(prodMe.status, 401);
  } finally {
    process.env.NODE_ENV = prevEnv;
    server.close();
  }
});

test('Simulación autenticada (imp-sim.) controlada por ALLOW_SYSADMIN_IMPERSONATION e IMPERSONATION_ALLOWED_EMAILS', async () => {
  const repo = new MemoryRepository();
  setRepositoryForTests(repo);
  const server = app.listen(0);

  const prevFlag = process.env.ALLOW_SYSADMIN_IMPERSONATION;
  const prevEmails = process.env.IMPERSONATION_ALLOWED_EMAILS;
  const prevMockEmail = process.env.DEV_MOCK_USER_EMAIL;
  const prevEnv = process.env.NODE_ENV;
  try {
    // 1. Apagada => 404
    process.env.ALLOW_SYSADMIN_IMPERSONATION = 'false';
    delete process.env.IMPERSONATION_ALLOWED_EMAILS;
    const offList = await request(server, 'GET', '/api/impersonate/users');
    assert.equal(offList.status, 404);
    const offPost = await request(server, 'POST', '/api/impersonate', {}, { email: 'operario@donyeyo.com.ar' });
    assert.equal(offPost.status, 404);

    // 2. Encendida pero sin token => 401
    process.env.ALLOW_SYSADMIN_IMPERSONATION = 'true';
    const noAuth = await request(server, 'GET', '/api/impersonate/users');
    assert.equal(noAuth.status, 401);

    // 3. Usuario no sysadmin y no en lista blanca => 403
    process.env.DEV_MOCK_USER_EMAIL = 'operario@donyeyo.com.ar';
    process.env.IMPERSONATION_ALLOWED_EMAILS = '';
    const opListDenied = await request(server, 'GET', '/api/impersonate/users', {
      Authorization: 'Bearer DEV_LOCAL_TOKEN'
    });
    assert.equal(opListDenied.status, 403);

    process.env.IMPERSONATION_ALLOWED_EMAILS = 'gabriel@donyeyo.com.ar';
    const opListDenied2 = await request(server, 'GET', '/api/impersonate/users', {
      Authorization: 'Bearer DEV_LOCAL_TOKEN'
    });
    assert.equal(opListDenied2.status, 403);

    // 4. Sysadmin con lista blanca vacía => 200 y emite token imp-sim.
    process.env.DEV_MOCK_USER_EMAIL = 'gabriel@donyeyo.com.ar';
    process.env.IMPERSONATION_ALLOWED_EMAILS = '';
    const adminList = await request(server, 'GET', '/api/impersonate/users', {
      Authorization: 'Bearer DEV_LOCAL_TOKEN'
    });
    assert.equal(adminList.status, 200);
    assert.ok(adminList.body.items.length >= 2);

    const impRes = await request(
      server,
      'POST',
      '/api/impersonate',
      { Authorization: 'Bearer DEV_LOCAL_TOKEN' },
      { email: 'operario@donyeyo.com.ar' }
    );
    assert.equal(impRes.status, 200);
    assert.ok(impRes.body.token.startsWith('imp-sim.'));
    assert.equal(impRes.body.user.email, 'operario@donyeyo.com.ar');
    assert.equal(impRes.body.user.impersonated_by, 'gabriel@donyeyo.com.ar');

    // 5. El token imp-sim. funciona incluso con NODE_ENV=production
    process.env.NODE_ENV = 'production';
    const simMe = await request(server, 'GET', '/api/me', {
      Authorization: `Bearer ${impRes.body.token}`
    });
    assert.equal(simMe.status, 200);
    assert.equal(simMe.body.user.email, 'operario@donyeyo.com.ar');
    assert.equal(simMe.body.user.impersonated_by, 'gabriel@donyeyo.com.ar');

    // 6. Si el actor sale de IMPERSONATION_ALLOWED_EMAILS, el token se revoca inmediatamente (403)
    process.env.IMPERSONATION_ALLOWED_EMAILS = 'otro@donyeyo.com.ar';
    const revokedByList = await request(server, 'GET', '/api/me', {
      Authorization: `Bearer ${impRes.body.token}`
    });
    assert.equal(revokedByList.status, 403);

    // 7. Si se apaga ALLOW_SYSADMIN_IMPERSONATION, el token se revoca inmediatamente (401)
    process.env.ALLOW_SYSADMIN_IMPERSONATION = 'false';
    const revokedByFlag = await request(server, 'GET', '/api/me', {
      Authorization: `Bearer ${impRes.body.token}`
    });
    assert.equal(revokedByFlag.status, 401);

    // 8. Lista blanca explícita habilita al email incluido
    process.env.NODE_ENV = 'development';
    process.env.ALLOW_SYSADMIN_IMPERSONATION = 'true';
    process.env.DEV_MOCK_USER_EMAIL = 'operario@donyeyo.com.ar';
    process.env.IMPERSONATION_ALLOWED_EMAILS = 'operario@donyeyo.com.ar';
    const allowedByEmail = await request(server, 'GET', '/api/impersonate/users', {
      Authorization: 'Bearer DEV_LOCAL_TOKEN'
    });
    assert.equal(allowedByEmail.status, 200);
  } finally {
    process.env.NODE_ENV = prevEnv;
    if (prevFlag === undefined) delete process.env.ALLOW_SYSADMIN_IMPERSONATION;
    else process.env.ALLOW_SYSADMIN_IMPERSONATION = prevFlag;
    if (prevEmails === undefined) delete process.env.IMPERSONATION_ALLOWED_EMAILS;
    else process.env.IMPERSONATION_ALLOWED_EMAILS = prevEmails;
    if (prevMockEmail === undefined) delete process.env.DEV_MOCK_USER_EMAIL;
    else process.env.DEV_MOCK_USER_EMAIL = prevMockEmail;
    server.close();
  }
});
