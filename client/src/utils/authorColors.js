const AUTHOR_BORDER_PALETTE = [
  '#2563eb', // Azul
  '#059669', // Esmeralda
  '#7c3aed', // Violeta
  '#ea580c', // Naranja
  '#db2777', // Magenta
  '#0891b2', // Cian
  '#4f46e5', // Índigo
  '#65a30d', // Lima
  '#e11d48', // Carmesí
  '#0d9488'  // Verde azulado
];

const SYSTEM_BORDER_COLOR = '#64748b';

export function getAuthorKey(item) {
  const raw = item?.autor_id ?? item?.autor_email ?? item?.autor_nombre ?? 'unknown';
  return String(raw).trim().toLowerCase() || 'unknown';
}

function isSystemEntry(item) {
  return item?.tipo_novedad === 'sistema' || item?.tipo_novedad === 'cambio_estado';
}

function hashString(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return hash;
}

/**
 * Construye un mapa de color por autor para los elementos de una conversación,
 * evitando colisiones entre los primeros 10 participantes distintos.
 */
export function buildAuthorColorMap(items = []) {
  const map = new Map();
  let idx = 0;
  for (const item of items || []) {
    if (!item || item.visibilidad === 'interna' || isSystemEntry(item)) continue;
    const key = getAuthorKey(item);
    if (!map.has(key)) {
      map.set(key, AUTHOR_BORDER_PALETTE[idx % AUTHOR_BORDER_PALETTE.length]);
      idx += 1;
    }
  }
  return map;
}

/**
 * Devuelve el color de border-left para un comentario o novedad:
 * - undefined si es nota interna (mantiene el ámbar CSS de .internal)
 * - neutro (#64748b) si es un evento automático de sistema/cambio de estado
 * - color único del autor en caso contrario
 */
export function getCommentBorderColor(item, colorMap = null) {
  if (!item || item.visibilidad === 'interna') return undefined;
  if (isSystemEntry(item)) return SYSTEM_BORDER_COLOR;
  const key = getAuthorKey(item);
  if (colorMap && colorMap.has(key)) return colorMap.get(key);
  return AUTHOR_BORDER_PALETTE[hashString(key) % AUTHOR_BORDER_PALETTE.length];
}
