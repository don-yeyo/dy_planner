import { compressClipboardImage } from './clipboardImage';

const COMPRESSIBLE_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
const IMAGE_COMPRESSION_MIN_BYTES = 400 * 1024;

export function getUploadMaxSizeMb() {
  const n = Number(import.meta.env.VITE_UPLOAD_MAX_SIZE_MB || 10);
  return Number.isFinite(n) && n > 0 ? n : 10;
}

export function getUploadChunkThresholdBytes() {
  const mb = Number(import.meta.env.VITE_UPLOAD_CHUNK_THRESHOLD_MB || 3);
  return Math.round((Number.isFinite(mb) && mb > 0 ? mb : 3) * 1024 * 1024);
}

export function getUploadChunkSizeBytes() {
  const mb = Number(import.meta.env.VITE_UPLOAD_CHUNK_SIZE_MB || 2.5);
  return Math.round((Number.isFinite(mb) && mb > 0 ? mb : 2.5) * 1024 * 1024);
}

function generateUploadId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '');
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 18)}`;
}

export function formatUploadError(err) {
  const apiMsg = err?.response?.data?.error;
  if (apiMsg) return apiMsg;
  if (err?.response?.status === 413) {
    return 'El archivo supera el límite permitido para una sola carga. Intentá comprimirlo o reducir su tamaño.';
  }
  return err?.message || 'No se pudo subir el archivo adjunto.';
}

export async function prepareFileForUpload(file, { skipCompression = false } = {}) {
  if (skipCompression || !file) return file;
  const mime = String(file.type || '').toLowerCase();
  if (COMPRESSIBLE_IMAGE_MIMES.has(mime) && file.size > IMAGE_COMPRESSION_MIN_BYTES) {
    return compressClipboardImage(file, { maxDimension: 1920, quality: 0.85 });
  }
  return file;
}

export async function uploadSingleFile({
  solicitudId,
  file,
  novedadId = null,
  esInline = false,
  api,
  skipCompression = false,
  onProgress = null
}) {
  const prepared = await prepareFileForUpload(file, { skipCompression });
  const thresholdBytes = getUploadChunkThresholdBytes();
  const chunkSizeBytes = getUploadChunkSizeBytes();

  // Ruta estándar para archivos chicos (<= thresholdBytes)
  if (prepared.size <= thresholdBytes || typeof api.uploadAdjuntoChunk !== 'function' || typeof api.completeAdjuntoChunk !== 'function') {
    const fd = new FormData();
    if (novedadId !== null && novedadId !== undefined) {
      fd.append('novedad_id', String(novedadId));
    }
    if (esInline) {
      fd.append('es_inline', '1');
    }
    fd.append('files', prepared);
    const saved = await api.uploadAdjuntos(solicitudId, fd);
    return Array.isArray(saved) ? saved[0] : null;
  }

  // Subida por bloques (chunked upload) para evitar el límite 413 (~6 MB base64) de Netlify Functions
  const uploadId = generateUploadId();
  const totalChunks = Math.max(1, Math.ceil(prepared.size / chunkSizeBytes));

  for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex += 1) {
    const start = chunkIndex * chunkSizeBytes;
    const end = Math.min(prepared.size, start + chunkSizeBytes);
    const slice = prepared.slice(start, end, prepared.type || 'application/octet-stream');

    const fd = new FormData();
    fd.append('upload_id', uploadId);
    fd.append('chunk_index', String(chunkIndex));
    fd.append('total_chunks', String(totalChunks));
    fd.append('chunk', slice, prepared.name);

    onProgress?.({ chunkIndex: chunkIndex + 1, totalChunks });
    await api.uploadAdjuntoChunk(solicitudId, fd);
  }

  const saved = await api.completeAdjuntoChunk(solicitudId, {
    upload_id: uploadId,
    filename: prepared.name,
    mime_type: prepared.type || 'application/octet-stream',
    total_chunks: totalChunks,
    novedad_id: novedadId !== null && novedadId !== undefined ? Number(novedadId) : null,
    es_inline: Boolean(esInline)
  });
  return Array.isArray(saved) ? saved[0] : null;
}

export async function uploadFilesSequentially({
  solicitudId,
  files = [],
  novedadId = null,
  esInline = false,
  api,
  onStatus = null
}) {
  const saved = [];
  const total = files.length;

  for (let i = 0; i < total; i += 1) {
    const file = files[i];
    onStatus?.(total > 1 ? `Subiendo archivo ${i + 1} de ${total}...` : 'Subiendo archivo adjunto...');
    const record = await uploadSingleFile({
      solicitudId,
      file,
      novedadId,
      esInline,
      api,
      onProgress: ({ chunkIndex, totalChunks }) => {
        if (totalChunks > 1) {
          onStatus?.(`Subiendo archivo ${i + 1} de ${total} (parte ${chunkIndex}/${totalChunks})...`);
        }
      }
    });
    if (record) saved.push(record);
  }

  return saved;
}
