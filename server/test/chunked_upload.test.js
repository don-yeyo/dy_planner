'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');

process.env.NODE_ENV = 'development';
process.env.ALLOW_DEV_MOCK_AUTH = 'true';
process.env.APP_SECRET = 'test-dev-secret-key-at-least-32-chars-long';
process.env.ALLOWED_EMAIL_DOMAIN = 'donyeyo.com.ar';
process.env.DB_DRIVER = 'memory';
process.env.STORAGE_DRIVER = 'db';
process.env.UPLOAD_MAX_SIZE_MB = '10';
process.env.ALERTA_SMTP_HOST = '';
process.env.TEAMS_ENABLED = 'false';

const app = require('../app');
const { MemoryRepository } = require('../repositories/memoryRepository');
const { setRepositoryForTests } = require('../repositories');

function jsonRequest(server, method, path, headers = {}, body = null) {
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

async function uploadChunkRequest(server, path, token, fields, chunkBuffer, filename) {
  const addr = server.address();
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    form.append(k, String(v));
  }
  form.append('chunk', new Blob([chunkBuffer], { type: 'application/octet-stream' }), filename);
  const res = await fetch(`http://127.0.0.1:${addr.port}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

test('Subida por bloques (chunked): ensambla archivo completo, valida SHA-256, bloquea MZ y limpia temporales', async () => {
  const repo = new MemoryRepository();
  setRepositoryForTests(repo);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    // Impersonar a un usuario solicitante
    const imp = await jsonRequest(server, 'POST', '/api/dev/impersonate', {}, { email: 'operario@donyeyo.com.ar' });
    assert.equal(imp.status, 200);
    const token = imp.body.token;
    const authHeaders = { Authorization: `Bearer ${token}` };

    const created = await jsonRequest(server, 'POST', '/api/solicitudes', authHeaders, {
      titulo: 'Solicitud con adjunto grande',
      descripcion: 'Se adjunta un archivo PDF enviado en 3 bloques.',
      nivel_jerarquia: 'solicitud',
      prioridad_usuario: 'media',
      equipo_sistemas: 'sin_clasificar'
    });
    assert.equal(created.status, 201);
    const solicitudId = created.body.solicitud.id;

    // 1. Subida válida en 3 chunks
    const header = Buffer.from('%PDF-1.4\n');
    const filler = Buffer.alloc(3072, 0x41);
    const fullFile = Buffer.concat([header, filler]);
    const expectedHash = crypto.createHash('sha256').update(fullFile).digest('hex');
    const partSize = Math.ceil(fullFile.length / 3);
    const uploadId = 'upload_pdf_ok_001';

    for (let idx = 0; idx < 3; idx += 1) {
      const part = fullFile.subarray(idx * partSize, Math.min(fullFile.length, (idx + 1) * partSize));
      const chunkRes = await uploadChunkRequest(
        server,
        `/api/solicitudes/${solicitudId}/adjuntos/chunk`,
        token,
        { upload_id: uploadId, chunk_index: idx, total_chunks: 3 },
        part,
        'manual_prueba.pdf'
      );
      assert.equal(chunkRes.status, 200);
      assert.equal(chunkRes.body.ok, true);
    }

    assert.equal(repo.upload_chunks.length, 3);

    const completeRes = await jsonRequest(
      server,
      'POST',
      `/api/solicitudes/${solicitudId}/adjuntos/complete`,
      authHeaders,
      {
        upload_id: uploadId,
        filename: 'manual_prueba.pdf',
        mime_type: 'application/pdf',
        total_chunks: 3,
        es_inline: false
      }
    );
    assert.equal(completeRes.status, 201);
    assert.equal(completeRes.body.adjuntos.length, 1);
    assert.equal(completeRes.body.adjuntos[0].sha256_hash, expectedHash);
    assert.equal(completeRes.body.adjuntos[0].tamano_bytes, fullFile.length);
    assert.equal(repo.upload_chunks.length, 0);

    // 2. Rechaza binario ejecutable (MZ) al ensamblar y limpia temporales
    const exeUploadId = 'upload_mz_bad_002';
    const exeBuf = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]);
    const mzChunkRes = await uploadChunkRequest(
      server,
      `/api/solicitudes/${solicitudId}/adjuntos/chunk`,
      token,
      { upload_id: exeUploadId, chunk_index: 0, total_chunks: 1 },
      exeBuf,
      'falso.pdf'
    );
    assert.equal(mzChunkRes.status, 200);
    const mzComplete = await jsonRequest(
      server,
      'POST',
      `/api/solicitudes/${solicitudId}/adjuntos/complete`,
      authHeaders,
      {
        upload_id: exeUploadId,
        filename: 'falso.pdf',
        mime_type: 'application/pdf',
        total_chunks: 1
      }
    );
    assert.equal(mzComplete.status, 400);
    assert.equal(repo.upload_chunks.length, 0);

    // 3. Rechaza si faltan bloques y limpia temporales
    const incUploadId = 'upload_inc_003';
    const oneChunk = await uploadChunkRequest(
      server,
      `/api/solicitudes/${solicitudId}/adjuntos/chunk`,
      token,
      { upload_id: incUploadId, chunk_index: 0, total_chunks: 2 },
      header,
      'incompleto.pdf'
    );
    assert.equal(oneChunk.status, 200);
    const incComplete = await jsonRequest(
      server,
      'POST',
      `/api/solicitudes/${solicitudId}/adjuntos/complete`,
      authHeaders,
      {
        upload_id: incUploadId,
        filename: 'incompleto.pdf',
        mime_type: 'application/pdf',
        total_chunks: 2
      }
    );
    assert.equal(incComplete.status, 400);
    assert.equal(repo.upload_chunks.length, 0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
