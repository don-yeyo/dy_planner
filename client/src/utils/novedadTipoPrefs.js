export const LAST_NOVEDAD_TIPO_STORAGE_KEY = 'dy_planner_last_novedad_tipo';
export const NOVEDAD_TIPO_EVENT = 'dy:novedad-tipo-changed';
export const SYSTEMS_NOVEDAD_TYPES = ['respuesta_sistemas', 'avance', 'nota_interna'];
export const PUBLIC_SYSTEMS_NOVEDAD_TYPES = new Set(['respuesta_sistemas', 'avance']);

const PUBLIC_TYPE_LABELS = {
  respuesta_sistemas: 'Respuesta al usuario (notifica)',
  avance: 'Avance visible para el usuario'
};

export function getStoredSystemsNovedadTipo(fallback = 'respuesta_sistemas') {
  try {
    const stored = window.localStorage.getItem(LAST_NOVEDAD_TIPO_STORAGE_KEY);
    if (stored && SYSTEMS_NOVEDAD_TYPES.includes(stored)) {
      return stored;
    }
  } catch {
    // Ignorar errores de almacenamiento (modo privado / cuota)
  }
  return SYSTEMS_NOVEDAD_TYPES.includes(fallback) ? fallback : 'respuesta_sistemas';
}

export function saveStoredSystemsNovedadTipo(tipo) {
  if (!SYSTEMS_NOVEDAD_TYPES.includes(tipo)) return;
  try {
    window.localStorage.setItem(LAST_NOVEDAD_TIPO_STORAGE_KEY, tipo);
  } catch {
    // Ignorar errores de almacenamiento
  }
  try {
    window.dispatchEvent(new CustomEvent(NOVEDAD_TIPO_EVENT, { detail: tipo }));
  } catch {
    // Ignorar entornos sin CustomEvent
  }
}

export function isPublicSystemsNovedadTipo(tipo) {
  return PUBLIC_SYSTEMS_NOVEDAD_TYPES.has(tipo);
}

export async function confirmPublicNovedadIfNeeded({ isSystemsTeam, tipoNovedad, showConfirm }) {
  if (!isSystemsTeam || !isPublicSystemsNovedadTipo(tipoNovedad)) {
    return true;
  }
  const label = PUBLIC_TYPE_LABELS[tipoNovedad] || tipoNovedad;
  return Boolean(
    await showConfirm({
      title: 'Confirmar envío visible para el usuario',
      message: `Esta novedad será visible para el usuario solicitante (y su responsable de área).\n\nTipo seleccionado: ${label}\n\nSi deseás dejar un comentario solo para el equipo de Sistemas, cancelá y elegí "Nota privada".`,
      confirmText: 'Sí, enviar al usuario',
      cancelText: 'Cancelar',
      variant: 'primary'
    })
  );
}
