/**
 * Formatea una fecha (`YYYY-MM-DD`, ISO string o Date) en formato legible en español
 * evitando desplazamientos de huso horario UTC cuando llega solo la fecha.
 */
export function formatHumanDate(val) {
  if (!val) return '—';
  const raw = val instanceof Date ? val.toISOString() : String(val).trim();
  const datePartMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);

  let dateObj;
  if (datePartMatch) {
    const [, y, m, d] = datePartMatch;
    dateObj = new Date(Number(y), Number(m) - 1, Number(d));
  } else {
    dateObj = new Date(raw);
  }

  if (Number.isNaN(dateObj.getTime())) return raw;

  return dateObj.toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

/**
 * Formatea una fecha y hora (ISO `2026-12-18T12:31:09.000Z`, MySQL `YYYY-MM-DD HH:mm:ss` o Date)
 * en formato legible en español (ej. `18 dic 2026, 09:31`).
 */
export function formatHumanDateTime(val) {
  if (!val) return '—';
  let dateObj;
  if (val instanceof Date) {
    dateObj = val;
  } else {
    const raw = String(val).trim();
    const hasTz = /[zZ]|[+-]\d{2}:?\d{2}$/.test(raw);
    const normalized = raw.includes('T')
      ? raw
      : hasTz
        ? raw.replace(' ', 'T')
        : `${raw.replace(' ', 'T')}Z`;
    dateObj = new Date(normalized);
  }

  if (Number.isNaN(dateObj.getTime())) return String(val);

  const datePart = dateObj.toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
  const timePart = dateObj.toLocaleTimeString('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
  return `${datePart}, ${timePart}`;
}

/**
 * Formatea una fecha y hora en formato compacto `dd/mm/yy HH:mm` (ej. `18/12/26 09:31`)
 * ideal para columnas densas en grillas de escritorio.
 */
export function formatCompactDateTime(val) {
  if (!val) return '—';
  let dateObj;
  if (val instanceof Date) {
    dateObj = val;
  } else {
    const raw = String(val).trim();
    const hasTz = /[zZ]|[+-]\d{2}:?\d{2}$/.test(raw);
    const normalized = raw.includes('T')
      ? raw
      : hasTz
        ? raw.replace(' ', 'T')
        : `${raw.replace(' ', 'T')}Z`;
    dateObj = new Date(normalized);
  }

  if (Number.isNaN(dateObj.getTime())) return String(val);

  const dd = String(dateObj.getDate()).padStart(2, '0');
  const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
  const yy = String(dateObj.getFullYear()).slice(-2);
  const hh = String(dateObj.getHours()).padStart(2, '0');
  const min = String(dateObj.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yy} ${hh}:${min}`;
}
