'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  validateAttachmentFile,
  storeAttachmentBinary,
  readAttachmentBinary
} = require('../services/attachmentService');

test('Seguridad de adjuntos: bloquea .exe, doble extensión y binarios MZ disfrazados', async () => {
  // 1. Extensión .exe directa
  assert.throws(
    () => validateAttachmentFile({
      originalname: 'instalador.exe',
      mimetype: 'application/octet-stream',
      buffer: Buffer.from('dummy')
    }),
    /prohibido/i
  );

  // 2. Doble extensión peligrosa
  assert.throws(
    () => validateAttachmentFile({
      originalname: 'manual.pdf.exe',
      mimetype: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4')
    }),
    /bloqueado por seguridad/i
  );

  // 3. Ejecutable MZ renombrado a .png
  assert.throws(
    () => validateAttachmentFile({
      originalname: 'captura.png',
      mimetype: 'image/png',
      buffer: Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00])
    }),
    /ejecutable/i
  );

  // 4. Archivo PDF válido se almacena correctamente en disco local y se recupera
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dy-planner-uploads-'));
  process.env.STORAGE_DRIVER = 'local';
  process.env.UPLOAD_DIR = tmpDir;

  const validPdf = {
    originalname: 'especificacion.pdf',
    mimetype: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n')
  };

  const stored = await storeAttachmentBinary(validPdf);
  assert.equal(stored.ext, '.pdf');
  assert.equal(stored.storage_driver, 'local');
  const readBack = await readAttachmentBinary(stored);
  assert.equal(readBack.toString('utf8'), validPdf.buffer.toString('utf8'));

  // 5. Almacenamiento en modo DB (blob)
  process.env.STORAGE_DRIVER = 'db';
  const storedDb = await storeAttachmentBinary(validPdf);
  assert.equal(storedDb.storage_driver, 'db');
  assert.ok(Buffer.isBuffer(storedDb.contenido_blob));
  const readDb = await readAttachmentBinary(storedDb);
  assert.equal(readDb.toString('utf8'), validPdf.buffer.toString('utf8'));

  fs.rmSync(tmpDir, { recursive: true, force: true });
});
