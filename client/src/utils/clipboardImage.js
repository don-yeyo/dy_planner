const SUPPORTED_EXT_BY_MIME = {
  'image/webp': '.webp',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif'
};

function escapeAttr(val = '') {
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildCaptureFilename(ext = '.webp') {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const rand = Math.random().toString(36).slice(2, 6);
  return `captura-${stamp}-${rand}${ext}`;
}

export function extractClipboardImages(clipboardData) {
  const images = [];
  if (!clipboardData) return images;

  if (clipboardData.items) {
    for (const item of Array.from(clipboardData.items)) {
      if (item.kind === 'file' && String(item.type || '').startsWith('image/')) {
        const file = item.getAsFile();
        if (file) images.push(file);
      }
    }
  }

  if (images.length === 0 && clipboardData.files) {
    for (const file of Array.from(clipboardData.files)) {
      if (String(file.type || '').startsWith('image/')) {
        images.push(file);
      }
    }
  }

  return images;
}

/**
 * Redimensiona/comprime en cliente una captura de pantalla para optimizar
 * subidas hacia SharePoint y respetar límites de Netlify Functions.
 */
export async function compressClipboardImage(file, { maxDimension = 1920, quality = 0.85 } = {}) {
  if (!file || !String(file.type || '').startsWith('image/')) return file;
  const origType = String(file.type || 'image/png').toLowerCase();
  const origExt = SUPPORTED_EXT_BY_MIME[origType] || '.png';
  const baseName = file.name && file.name !== 'image.png'
    ? file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
    : buildCaptureFilename(origExt);

  // GIF animados o imágenes muy chicas (< 80 KB) se conservan intactas
  if (origType === 'image/gif' || typeof document === 'undefined' || typeof Image === 'undefined') {
    return new File([file], baseName, { type: origType });
  }

  try {
    const objectUrl = URL.createObjectURL(file);
    let img;
    try {
      img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = objectUrl;
      });
    } finally {
      URL.revokeObjectURL(objectUrl);
    }

    const width = img.naturalWidth || img.width || 0;
    const height = img.naturalHeight || img.height || 0;
    if (!width || !height) {
      return new File([file], baseName, { type: origType });
    }

    const scale = Math.min(1, maxDimension / Math.max(width, height));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    // Si ya es pequeña y liviana (< 250 KB) no recomprimir
    if (scale === 1 && file.size < 250 * 1024) {
      return new File([file], baseName, { type: origType });
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return new File([file], baseName, { type: origType });
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const tryToBlob = (type, q) =>
      new Promise((resolve) => {
        if (!canvas.toBlob) return resolve(null);
        canvas.toBlob((blob) => resolve(blob), type, q);
      });

    let blob = await tryToBlob('image/webp', quality);
    let outType = 'image/webp';
    let outExt = '.webp';

    if (!blob || blob.type !== 'image/webp') {
      blob = await tryToBlob('image/jpeg', quality);
      outType = 'image/jpeg';
      outExt = '.jpg';
    }

    if (!blob || (scale === 1 && blob.size >= file.size)) {
      return new File([file], baseName, { type: origType });
    }

    const stem = baseName.replace(/\.[^.]+$/, '');
    return new File([blob], `${stem}${outExt}`, { type: outType });
  } catch {
    return new File([file], baseName, { type: origType });
  }
}

/**
 * Sube las capturas pegadas pendientes a SharePoint (es_inline=1),
 * reemplaza los placeholders data-inline-key por data-adjunto-id
 * y actualiza la descripción de la solicitud recién creada.
 */
export async function uploadAndReplaceInlineImages({ solicitudId, html, inlineImages = [], api }) {
  const rawHtml = String(html || '');
  const active = (inlineImages || []).filter((item) => item?.key && item?.file && rawHtml.includes(`data-inline-key="${item.key}"`));
  if (active.length === 0) {
    return { html: rawHtml, uploaded: [] };
  }

  const uploaded = [];
  const mapping = new Map();
  const batchSize = 5;

  for (let i = 0; i < active.length; i += batchSize) {
    const chunk = active.slice(i, i + batchSize);
    const fd = new FormData();
    fd.append('es_inline', '1');
    chunk.forEach((item) => fd.append('files', item.file));
    const saved = await api.uploadAdjuntos(solicitudId, fd);
    const list = Array.isArray(saved) ? saved : [];
    chunk.forEach((item, idx) => {
      const adj = list[idx];
      if (adj?.id) {
        mapping.set(item.key, { id: adj.id, alt: item.alt || item.file.name || 'Captura adjunta' });
        uploaded.push(adj);
      }
    });
  }

  let finalHtml = rawHtml.replace(/<img\b[^>]*>/gi, (tag) => {
    const keyMatch = tag.match(/data-inline-key="([^"]+)"/i);
    if (!keyMatch) return tag;
    const mapped = mapping.get(keyMatch[1]);
    if (!mapped) return '';
    return `<img data-adjunto-id="${mapped.id}" alt="${escapeAttr(mapped.alt)}" />`;
  });

  if (uploaded.length > 0) {
    await api.updateSolicitud(solicitudId, { descripcion: finalHtml });
  }

  return { html: finalHtml, uploaded };
}

/**
 * Sube las capturas pegadas pendientes asociadas a una novedad/comentario (es_inline=1 + novedad_id),
 * reemplaza data-inline-key por data-adjunto-id y actualiza el contenido de la novedad.
 */
export async function uploadAndReplaceInlineImagesForNovedad({
  solicitudId,
  novedadId,
  html,
  inlineImages = [],
  api
}) {
  const rawHtml = String(html || '');
  const active = (inlineImages || []).filter((item) => item?.key && item?.file && rawHtml.includes(`data-inline-key="${item.key}"`));
  if (active.length === 0) {
    return { html: rawHtml, uploaded: [] };
  }

  const uploaded = [];
  const mapping = new Map();
  const batchSize = 5;

  for (let i = 0; i < active.length; i += batchSize) {
    const chunk = active.slice(i, i + batchSize);
    const fd = new FormData();
    fd.append('es_inline', '1');
    fd.append('novedad_id', String(novedadId));
    chunk.forEach((item) => fd.append('files', item.file));
    const saved = await api.uploadAdjuntos(solicitudId, fd);
    const list = Array.isArray(saved) ? saved : [];
    chunk.forEach((item, idx) => {
      const adj = list[idx];
      if (adj?.id) {
        mapping.set(item.key, { id: adj.id, alt: item.alt || item.file.name || 'Captura adjunta' });
        uploaded.push(adj);
      }
    });
  }

  const finalHtml = rawHtml.replace(/<img\b[^>]*>/gi, (tag) => {
    const keyMatch = tag.match(/data-inline-key="([^"]+)"/i);
    if (!keyMatch) return tag;
    const mapped = mapping.get(keyMatch[1]);
    if (!mapped) return '';
    return `<img data-adjunto-id="${mapped.id}" alt="${escapeAttr(mapped.alt)}" />`;
  });

  if (uploaded.length > 0) {
    await api.updateNovedad(solicitudId, novedadId, { contenido: finalHtml });
  }

  return { html: finalHtml, uploaded };
}
