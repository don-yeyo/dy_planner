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
