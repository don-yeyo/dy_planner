'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.NODE_ENV = 'test';
process.env.ALLOW_DEV_MOCK_AUTH = 'true';
process.env.APP_SECRET = 'test-dev-secret-key-at-least-32-chars-long';
process.env.ALLOWED_EMAIL_DOMAIN = 'donyeyo.com.ar';
process.env.DB_DRIVER = 'memory';
process.env.ALERTA_SMTP_HOST = '';
process.env.TEAMS_ENABLED = 'false';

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

test('POST /api/notifications/unsubscribe elimina suscripción push del usuario y valida endpoint', async () => {
  const repo = new MemoryRepository();
  setRepositoryForTests(repo);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const imp = await request(server, 'POST', '/api/dev/impersonate', {}, { email: 'gabriel@donyeyo.com.ar' });
    assert.equal(imp.status, 200);
    const authHeaders = { Authorization: `Bearer ${imp.body.token}` };
    const endpoint = 'https://fcm.googleapis.com/fcm/send/test-endpoint-123';

    const missingRes = await request(server, 'POST', '/api/notifications/unsubscribe', authHeaders, {});
    assert.equal(missingRes.status, 400);

    const subRes = await request(server, 'POST', '/api/notifications/subscribe', authHeaders, {
      endpoint,
      keys: { p256dh: 'p256dh-test', auth: 'auth-test' }
    });
    assert.equal(subRes.status, 201);
    assert.equal((await repo.getPushSubscriptionsByEmails(['gabriel@donyeyo.com.ar'])).length, 1);

    const unsubRes = await request(server, 'POST', '/api/notifications/unsubscribe', authHeaders, { endpoint });
    assert.equal(unsubRes.status, 200);
    assert.equal(unsubRes.body.ok, true);
    assert.equal(unsubRes.body.deleted, 1);
    assert.equal((await repo.getPushSubscriptionsByEmails(['gabriel@donyeyo.com.ar'])).length, 0);

    const unsubAgain = await request(server, 'POST', '/api/notifications/unsubscribe', authHeaders, { endpoint });
    assert.equal(unsubAgain.status, 200);
    assert.equal(unsubAgain.body.deleted, 0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
