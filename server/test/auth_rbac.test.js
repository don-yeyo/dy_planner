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

    // 3. Solicitante no puede acceder al tablero Kanban ni a configuraciones
    const kanbanForbidden = await request(server, 'GET', '/api/kanban', {
      Authorization: 'Bearer DEV_LOCAL_TOKEN'
    });
    assert.equal(kanbanForbidden.status, 403);

    const cfgForbidden = await request(server, 'GET', '/api/configuraciones', {
      Authorization: 'Bearer DEV_LOCAL_TOKEN'
    });
    assert.equal(cfgForbidden.status, 403);

    // 4. Multi-rol: otorgamos rol software y proyectos y verificamos acceso a Kanban
    await repo.updateUser(5, { roles: ['solicitante', 'software', 'proyectos'] }, 'test@donyeyo.com.ar');
    const kanbanOk = await request(server, 'GET', '/api/kanban', {
      Authorization: 'Bearer DEV_LOCAL_TOKEN'
    });
    assert.equal(kanbanOk.status, 200);
    assert.ok(Array.isArray(kanbanOk.body.columnas));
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
