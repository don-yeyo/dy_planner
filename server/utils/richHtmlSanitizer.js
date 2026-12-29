'use strict';

const ALLOWED_TAGS = new Set([
  'p', 'br', 'div', 'h2', 'h3', 'strong', 'b', 'u', 'em', 'i',
  'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'span', 'blockquote', 'hr', 'img'
]);

const DROP_WITH_CONTENT_RE = /<(script|style|iframe|object|embed|svg|math|form|textarea|select|button|meta|link|title)\b[^>]*>[\s\S]*?<\/\1>/gi;
const DROP_SELF_CLOSING_RE = /<(script|style|iframe|object|embed|svg|math|form|input|meta|link)\b[^>]*\/?>/gi;
const COMMENT_RE = /<!--[\s\S]*?-->/g;
const SAFE_COLOR_RE = /^(#[0-9a-fA-F]{3,6}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(0|1|0?\.\d+)\s*\))$/;
const SAFE_ALIGN_RE = /^(left|center|right)$/;

function sanitizeStyleAttr(rawStyle = '') {
  const safeParts = [];
  const decls = String(rawStyle || '').split(';');
  for (const decl of decls) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx <= 0) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const val = decl.slice(colonIdx + 1).trim();
    if (prop === 'color' && SAFE_COLOR_RE.test(val)) {
      safeParts.push(`color:${val}`);
    } else if (prop === 'text-align' && SAFE_ALIGN_RE.test(val.toLowerCase())) {
      safeParts.push(`text-align:${val.toLowerCase()}`);
    } else if (prop === 'background-color' && SAFE_COLOR_RE.test(val)) {
      safeParts.push(`background-color:${val}`);
    }
  }
  return safeParts.join(';');
}

function escapeAttr(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function isLikelyHtml(input = '') {
  return /<[a-z][\s\S]*>/i.test(String(input ?? ''));
}

/**
 * Sanitiza HTML enriquecido mediante whitelist estricta (anti-XSS)
 * conservando estructura, énfasis, titulares, colores seguros y tablas,
 * y eliminando fuentes/tamaños externos para unificar la tipografía.
 */
function sanitizeRichHtml(input = '') {
  const raw = String(input ?? '');
  if (!raw.trim()) return '';
  if (!isLikelyHtml(raw)) {
    return raw.trim();
  }

  let cleaned = raw
    .replace(COMMENT_RE, '')
    .replace(DROP_WITH_CONTENT_RE, '')
    .replace(DROP_SELF_CLOSING_RE, '');

  cleaned = cleaned.replace(/<\/?([a-zA-Z0-9]+)\b([^>]*)>/g, (full, rawTag, rawAttrs) => {
    const tag = String(rawTag).toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) return '';
    const isClosing = full.startsWith('</');
    if (isClosing) {
      if (tag === 'br' || tag === 'hr') return '';
      return `</${tag}>`;
    }

    if (tag === 'br') return '<br />';
    if (tag === 'hr') return '<hr />';

    if (tag === 'img') {
      let adjId = null;
      let safeAlt = '';
      const attrReImg = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
      let im;
      while ((im = attrReImg.exec(rawAttrs || '')) !== null) {
        const name = String(im[1]).toLowerCase();
        const val = im[2] ?? im[3] ?? im[4] ?? '';
        if (name === 'data-adjunto-id' && /^\d+$/.test(val) && Number(val) > 0) {
          adjId = Number(val);
        } else if (name === 'alt') {
          safeAlt = String(val).slice(0, 160);
        }
      }
      if (!adjId) return '';
      return safeAlt
        ? `<img data-adjunto-id="${adjId}" alt="${escapeAttr(safeAlt)}" />`
        : `<img data-adjunto-id="${adjId}" />`;
    }

    const attrs = [];
    const attrRe = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
    let m;
    while ((m = attrRe.exec(rawAttrs || '')) !== null) {
      const name = String(m[1]).toLowerCase();
      const val = m[2] ?? m[3] ?? m[4] ?? '';
      if (name === 'style') {
        const safeStyle = sanitizeStyleAttr(val);
        if (safeStyle) attrs.push(`style="${escapeAttr(safeStyle)}"`);
      } else if ((name === 'colspan' || name === 'rowspan') && (tag === 'td' || tag === 'th')) {
        const n = Number(val);
        if (Number.isInteger(n) && n >= 1 && n <= 20) attrs.push(`${name}="${n}"`);
      }
    }

    return attrs.length > 0 ? `<${tag} ${attrs.join(' ')}>` : `<${tag}>`;
  });

  // Limpiar saltos excesivos y atributos vacíos
  return cleaned.trim();
}

function decodeBasicEntities(text = '') {
  return String(text)
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function stripHtmlToText(input = '') {
  const raw = String(input ?? '');
  if (!raw) return '';
  if (!isLikelyHtml(raw)) return raw.trim();
  return decodeBasicEntities(
    raw
      .replace(COMMENT_RE, '')
      .replace(DROP_WITH_CONTENT_RE, ' ')
      .replace(/<img\b[^>]*data-adjunto-id="\d+"[^>]*\/?>/gi, ' [Captura adjunta] ')
      .replace(/<\/(p|div|h[1-6]|li|tr|blockquote)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

module.exports = {
  isLikelyHtml,
  sanitizeRichHtml,
  stripHtmlToText
};
