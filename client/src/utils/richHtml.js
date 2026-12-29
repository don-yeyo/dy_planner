const ALLOWED_TAGS = new Set([
  'p', 'br', 'div', 'h2', 'h3', 'strong', 'b', 'u', 'em', 'i',
  'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'span', 'blockquote', 'hr', 'img'
]);

const SAFE_COLOR_RE = /^(#[0-9a-fA-F]{3,6}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(0|1|0?\.\d+)\s*\))$/;
const SAFE_ALIGN_RE = /^(left|center|right)$/;
const SAFE_INLINE_KEY_RE = /^[a-zA-Z0-9_-]{3,60}$/;
const DROP_TAGS = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'form',
  'textarea', 'select', 'button', 'input', 'meta', 'link', 'title'
]);

export function isLikelyHtml(value = '') {
  return /<[a-z][\s\S]*>/i.test(String(value ?? ''));
}

function normalizeStyle(rawStyle = '') {
  const safe = [];
  for (const part of String(rawStyle || '').split(';')) {
    const idx = part.indexOf(':');
    if (idx <= 0) continue;
    const prop = part.slice(0, idx).trim().toLowerCase();
    const val = part.slice(idx + 1).trim();
    if (prop === 'color' && SAFE_COLOR_RE.test(val)) {
      safe.push(`color:${val}`);
    } else if (prop === 'background-color' && SAFE_COLOR_RE.test(val)) {
      safe.push(`background-color:${val}`);
    } else if (prop === 'text-align' && SAFE_ALIGN_RE.test(val.toLowerCase())) {
      safe.push(`text-align:${val.toLowerCase()}`);
    }
  }
  return safe.join(';');
}

function sanitizeNode(node, doc, options = {}) {
  if (node.nodeType === 3) {
    return doc.createTextNode(node.nodeValue || '');
  }
  if (node.nodeType !== 1) return null;

  const tag = node.tagName.toLowerCase();
  if (DROP_TAGS.has(tag)) return null;

  if (tag === 'img') {
    const adjIdRaw = String(node.getAttribute('data-adjunto-id') || '').trim();
    const safeAlt = String(node.getAttribute('alt') || '').trim().slice(0, 160);
    if (/^\d+$/.test(adjIdRaw) && Number(adjIdRaw) > 0) {
      const img = doc.createElement('img');
      img.setAttribute('data-adjunto-id', String(Number(adjIdRaw)));
      if (safeAlt) img.setAttribute('alt', safeAlt);
      return img;
    }
    if (options.allowPendingInline) {
      const inlineKey = String(node.getAttribute('data-inline-key') || '').trim();
      const src = String(node.getAttribute('src') || '').trim();
      if (SAFE_INLINE_KEY_RE.test(inlineKey) && src.startsWith('blob:')) {
        const img = doc.createElement('img');
        img.setAttribute('data-inline-key', inlineKey);
        img.setAttribute('src', src);
        if (safeAlt) img.setAttribute('alt', safeAlt);
        return img;
      }
    }
    return null;
  }

  // Mapear h1/h4/h5/h6 a h3/h2 para mantener jerarquía tipográfica unificada
  let outTag = tag;
  if (tag === 'h1') outTag = 'h2';
  else if (tag === 'h4' || tag === 'h5' || tag === 'h6') outTag = 'h3';
  else if (tag === 'font') outTag = 'span';

  if (!ALLOWED_TAGS.has(outTag)) {
    const frag = doc.createDocumentFragment();
    node.childNodes.forEach((child) => {
      const clean = sanitizeNode(child, doc, options);
      if (clean) frag.appendChild(clean);
    });
    return frag;
  }

  const el = doc.createElement(outTag);

  if (tag === 'font' && node.getAttribute('color')) {
    const c = node.getAttribute('color').trim();
    if (SAFE_COLOR_RE.test(c)) {
      el.setAttribute('style', `color:${c}`);
    }
  }

  const rawStyle = node.getAttribute('style');
  if (rawStyle) {
    const norm = normalizeStyle(rawStyle);
    if (norm) el.setAttribute('style', norm);
  }

  if (outTag === 'td' || outTag === 'th') {
    for (const spanAttr of ['colspan', 'rowspan']) {
      const v = Number(node.getAttribute(spanAttr));
      if (Number.isInteger(v) && v >= 1 && v <= 20) el.setAttribute(spanAttr, String(v));
    }
  }

  if (outTag !== 'br' && outTag !== 'hr') {
    node.childNodes.forEach((child) => {
      const clean = sanitizeNode(child, doc, options);
      if (clean) el.appendChild(clean);
    });
  }
  return el;
}

/**
 * Sanitiza y normaliza HTML enriquecido usando DOMParser del navegador.
 * Unifica familia/tamaño tipográfico y conserva estructura, énfasis, colores, tablas e imágenes inline seguras.
 */
export function sanitizeRichHtml(input = '', options = {}) {
  const raw = String(input ?? '');
  if (!raw.trim()) return '';
  if (!isLikelyHtml(raw)) return raw;
  if (typeof DOMParser === 'undefined') {
    return raw.replace(/<script[\s\S]*?<\/script>/gi, '');
  }

  const parser = new DOMParser();
  const parsed = parser.parseFromString(raw, 'text/html');
  const outDoc = document.implementation.createHTMLDocument('');
  const wrapper = outDoc.createElement('div');

  parsed.body.childNodes.forEach((child) => {
    const clean = sanitizeNode(child, outDoc, options);
    if (clean) wrapper.appendChild(clean);
  });

  return wrapper.innerHTML.trim();
}

export function stripHtmlToText(input = '') {
  const raw = String(input ?? '');
  if (!raw) return '';
  if (!isLikelyHtml(raw)) return raw.trim();
  if (typeof DOMParser !== 'undefined') {
    const parsed = new DOMParser().parseFromString(raw, 'text/html');
    return (parsed.body.textContent || '').replace(/\s+/g, ' ').trim();
  }
  return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

export function hasRichContent(input = '') {
  const raw = String(input ?? '');
  return stripHtmlToText(raw).length > 0 || /<(table|img)\b/i.test(raw);
}
