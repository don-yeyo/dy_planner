'use strict';

const DEFAULT_OBJETIVO_ESTADOS = [
  'Pendiente',
  'En Progreso',
  'Standby',
  'Bloqueado',
  'En Pruebas',
  'Completado',
  'Descartado'
];

function getObjetivoEstados() {
  const raw = process.env.OBJETIVOS_ESTADOS;
  if (!raw || !String(raw).trim()) {
    return [...DEFAULT_OBJETIVO_ESTADOS];
  }
  const seen = new Set();
  const parsed = [];
  for (const part of String(raw).split(',')) {
    const clean = part.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    parsed.push(clean);
  }
  return parsed.length > 0 ? parsed : [...DEFAULT_OBJETIVO_ESTADOS];
}

function normalizeLegacyEstado(raw, estados = getObjetivoEstados()) {
  if (!raw) return estados[0] || 'Pendiente';
  const clean = String(raw).trim();
  const lower = clean.toLowerCase();
  const exact = estados.find((e) => e.toLowerCase() === lower);
  if (exact) return exact;

  const legacyMap = {
    pendiente: 'Pendiente',
    en_progreso: 'En Progreso',
    'en progreso': 'En Progreso',
    standby: 'Standby',
    bloqueado: 'Bloqueado',
    en_pruebas: 'En Pruebas',
    'en pruebas': 'En Pruebas',
    cumplido: 'Completado',
    completado: 'Completado',
    cancelado: 'Descartado',
    descartado: 'Descartado'
  };

  const mapped = legacyMap[lower];
  if (mapped) {
    const matched = estados.find((e) => e.toLowerCase() === mapped.toLowerCase());
    if (matched) return matched;
  }
  return null;
}

function todayDateOnly() {
  return new Date().toISOString().slice(0, 10);
}

function formatDateOnly(val) {
  if (!val) return null;
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return null;
    return val.toISOString().slice(0, 10);
  }
  const s = String(val).trim();
  const match = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

function getPeriodBounds(anio, mes) {
  if (!anio) return null;
  const y = Number(anio);
  if (!Number.isFinite(y)) return null;
  if (mes) {
    const m = Number(mes);
    if (!Number.isFinite(m) || m < 1 || m > 12) return null;
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const mm = String(m).padStart(2, '0');
    return {
      inicioPeriodo: `${y}-${mm}-01`,
      finPeriodo: `${y}-${mm}-${String(lastDay).padStart(2, '0')}`
    };
  }
  return {
    inicioPeriodo: `${y}-01-01`,
    finPeriodo: `${y}-12-31`
  };
}

function resolveFechaInicioInput(data = {}) {
  const explicit = formatDateOnly(data.fecha_inicio);
  if (explicit) return explicit;
  if (data.anio && data.mes) {
    return `${Number(data.anio)}-${String(Number(data.mes)).padStart(2, '0')}-01`;
  }
  if (data.anio) {
    return `${Number(data.anio)}-01-01`;
  }
  return todayDateOnly();
}

module.exports = {
  DEFAULT_OBJETIVO_ESTADOS,
  getObjetivoEstados,
  normalizeLegacyEstado,
  todayDateOnly,
  formatDateOnly,
  getPeriodBounds,
  resolveFechaInicioInput
};
