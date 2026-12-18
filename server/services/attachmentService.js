'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const sharepointService = require('./sharepointService');

const DEFAULT_FORBIDDEN_EXTENSIONS = [
  '.exe', '.bat', '.cmd', '.msi', '.ps1', '.vbs', '.vbe',
  '.js', '.mjs', '.cjs', '.sh', '.dll', '.scr', '.jar',
  '.hta', '.com', '.pif', '.reg', '.cpl', '.wsf'
];

const DEFAULT_ALLOWED_EXTENSIONS = [
  '.pdf', '.png', '.jpg', '.jpeg', '.webp', '.gif',
  '.txt', '.csv', '.xlsx', '.xls', '.docx', '.doc',
  '.pptx', '.zip', '.log'
];

function hasExecutableMagicBytes(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return false;
  if (buffer[0] === 0x4d && buffer[1] === 0x5a) return true;
  if (buffer[0] === 0x7f && buffer[1] === 0x45 && buffer[2] === 0x4c && buffer[3] === 0x46) return true;
  const magic = buffer.readUInt32BE(0);
  if (magic === 0xfeedface || magic === 0xfeedfacf || magic === 0xcafebabe) return true;
  return false;
}

function validateAttachmentFile(file, policy = {}) {
  if (!file || !file.originalname || !Buffer.isBuffer(file.buffer)) {
    const err = new Error('Archivo adjunto inválido o vacío.');
    err.statusCode = 400;
    throw err;
  }

  const originalName = path.basename(String(file.originalname)).trim();
  if (!originalName || originalName.includes('\0')) {
    const err = new Error('Nombre de archivo inválido.');
    err.statusCode = 400;
    throw err;
  }

  const forbidden = (policy.forbiddenExtensions || DEFAULT_FORBIDDEN_EXTENSIONS).map((e) => e.toLowerCase());
  const allowed = (policy.allowedExtensions || DEFAULT_ALLOWED_EXTENSIONS).map((e) => e.toLowerCase());
  const maxMb = Number(policy.maxSizeMb || process.env.UPLOAD_MAX_SIZE_MB || 10);
  const maxBytes = maxMb * 1024 * 1024;

  const lowerName = originalName.toLowerCase();
  const ext = path.extname(lowerName);

  const parts = lowerName.split('.');
  if (parts.length > 2) {
    for (let i = 1; i < parts.length; i += 1) {
      if (forbidden.includes(`.${parts[i]}`)) {
        const err = new Error(`Archivo bloqueado por seguridad: contiene extensión prohibida (.${parts[i]}).`);
        err.statusCode = 400;
        throw err;
      }
    }
  }

  if (!ext || forbidden.includes(ext)) {
    const err = new Error(`Tipo de archivo prohibido por política de seguridad (${ext || 'sin extensión'}).`);
    err.statusCode = 400;
    throw err;
  }

  if (allowed.length > 0 && !allowed.includes(ext)) {
    const err = new Error(`Extensión ${ext} no habilitada. Permitidas: ${allowed.join(', ')}.`);
    err.statusCode = 400;
    throw err;
  }

  if (file.buffer.length === 0 || file.buffer.length > maxBytes) {
    const err = new Error(`El archivo supera el límite máximo de ${maxMb} MB o está vacío.`);
    err.statusCode = 413;
    throw err;
  }

  if (hasExecutableMagicBytes(file.buffer)) {
    const err = new Error('Archivo rechazado: el contenido binario corresponde a un ejecutable.');
    err.statusCode = 400;
    throw err;
  }

  return {
    originalName,
    ext,
    mimeType: file.mimetype || 'application/octet-stream',
    size: file.buffer.length,
    sha256: crypto.createHash('sha256').update(file.buffer).digest('hex')
  };
}

function getStorageDriver() {
  const explicit = String(process.env.STORAGE_DRIVER || '').trim().toLowerCase();
  if (explicit === 'sharepoint' || explicit === 'db' || explicit === 'local') return explicit;
  if (process.env.ENABLE_SHAREPOINT_UPLOAD === 'true') return 'sharepoint';
  return 'sharepoint';
}

function getUploadDir() {
  const configured = process.env.UPLOAD_DIR || path.resolve(__dirname, '..', 'uploads');
  return path.resolve(configured);
}

async function storeAttachmentBinary(file, policy = {}) {
  const meta = validateAttachmentFile(file, policy);
  const driver = getStorageDriver();
  const safeBase = meta.originalName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const prefix = policy.solicitudCodigo ? `${policy.solicitudCodigo}_` : '';
  const storedName = `${prefix}${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safeBase}`;

  if (driver === 'sharepoint') {
    const uploaded = await sharepointService.uploadToSharePoint({
      buffer: file.buffer,
      fileName: storedName,
      mimeType: meta.mimeType,
      solicitudCodigo: policy.solicitudCodigo || ''
    });
    return {
      ...meta,
      nombre_almacenado: storedName,
      storage_driver: 'sharepoint',
      storage_path: null,
      remote_url: uploaded.remoteUrl,
      remote_path: uploaded.remotePath,
      contenido_blob: null
    };
  }

  if (driver === 'db') {
    return {
      ...meta,
      nombre_almacenado: storedName,
      storage_driver: 'db',
      storage_path: null,
      remote_url: null,
      remote_path: null,
      contenido_blob: file.buffer
    };
  }

  const uploadDir = getUploadDir();
  fs.mkdirSync(uploadDir, { recursive: true });
  const targetPath = path.resolve(uploadDir, storedName);
  if (!targetPath.startsWith(uploadDir)) {
    const err = new Error('Ruta de almacenamiento inválida.');
    err.statusCode = 400;
    throw err;
  }

  fs.writeFileSync(targetPath, file.buffer);
  return {
    ...meta,
    nombre_almacenado: storedName,
    storage_driver: 'local',
    storage_path: targetPath,
    remote_url: null,
    remote_path: null,
    contenido_blob: null
  };
}

async function readAttachmentBinary(adjunto) {
  if (!adjunto) return null;

  if (adjunto.storage_driver === 'sharepoint') {
    return sharepointService.downloadFromSharePoint({
      sharepointUrl: adjunto.remote_url,
      remotePath: adjunto.remote_path,
      fileName: adjunto.nombre_almacenado || adjunto.nombre_original,
      mimeType: adjunto.mime_type
    });
  }

  if (adjunto.storage_driver === 'db' && adjunto.contenido_blob) {
    return Buffer.isBuffer(adjunto.contenido_blob)
      ? adjunto.contenido_blob
      : Buffer.from(adjunto.contenido_blob);
  }

  if (adjunto.storage_path) {
    const uploadDir = getUploadDir();
    const resolved = path.resolve(adjunto.storage_path);
    if (!resolved.startsWith(uploadDir) && !path.isAbsolute(adjunto.storage_path)) {
      return null;
    }
    if (fs.existsSync(resolved)) {
      return fs.readFileSync(resolved);
    }
  }
  return null;
}

module.exports = {
  DEFAULT_FORBIDDEN_EXTENSIONS,
  DEFAULT_ALLOWED_EXTENSIONS,
  hasExecutableMagicBytes,
  validateAttachmentFile,
  storeAttachmentBinary,
  readAttachmentBinary,
  getStorageDriver
};
