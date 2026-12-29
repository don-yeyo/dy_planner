const parsedDelay = Number(import.meta.env?.VITE_LOADING_MODAL_DELAY_MS);
const DEFAULT_DELAY_MS = Number.isFinite(parsedDelay) && parsedDelay >= 0 ? parsedDelay : 150;
const DEFAULT_MESSAGE = 'Procesando solicitud...';
const DEFAULT_SUBTITLE = 'Por favor aguardá un momento...';

let nextId = 1;
let activeOps = [];
let showTimer = null;
let isVisible = false;
let currentSnapshot = Object.freeze({
  visible: false,
  message: DEFAULT_MESSAGE,
  subtitle: DEFAULT_SUBTITLE
});

const listeners = new Set();

function pickTopOp() {
  if (activeOps.length === 0) return null;
  // Prioriza la operación marcada como inmediata; si no, la más reciente
  for (let i = activeOps.length - 1; i >= 0; i -= 1) {
    if (activeOps[i].immediate) return activeOps[i];
  }
  return activeOps[activeOps.length - 1];
}

function emitIfChanged() {
  const top = pickTopOp();
  const nextMessage = top?.message || DEFAULT_MESSAGE;
  const nextSubtitle = top?.subtitle || DEFAULT_SUBTITLE;

  if (
    currentSnapshot.visible === isVisible &&
    currentSnapshot.message === nextMessage &&
    currentSnapshot.subtitle === nextSubtitle
  ) {
    return;
  }

  currentSnapshot = Object.freeze({
    visible: isVisible,
    message: nextMessage,
    subtitle: nextSubtitle
  });

  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Ignorar errores de suscriptores individuales
    }
  });
}

function clearShowTimer() {
  if (showTimer !== null) {
    clearTimeout(showTimer);
    showTimer = null;
  }
}

export function beginLoading(message = DEFAULT_MESSAGE, options = {}) {
  const id = nextId++;
  const immediate = Boolean(options?.immediate);
  const subtitle = options?.subtitle || DEFAULT_SUBTITLE;

  activeOps.push({
    id,
    message: message || DEFAULT_MESSAGE,
    subtitle,
    immediate
  });

  if (immediate || DEFAULT_DELAY_MS === 0) {
    clearShowTimer();
    isVisible = true;
  } else if (!isVisible && showTimer === null) {
    showTimer = setTimeout(() => {
      showTimer = null;
      if (activeOps.length > 0) {
        isVisible = true;
        emitIfChanged();
      }
    }, DEFAULT_DELAY_MS);
  }

  emitIfChanged();
  return id;
}

export function updateLoading(id, patch = {}) {
  const idx = activeOps.findIndex((op) => op.id === id);
  if (idx === -1) return;
  const prev = activeOps[idx];
  activeOps[idx] = {
    ...prev,
    ...(patch.message !== undefined ? { message: patch.message || DEFAULT_MESSAGE } : {}),
    ...(patch.subtitle !== undefined ? { subtitle: patch.subtitle || DEFAULT_SUBTITLE } : {}),
    ...(patch.immediate !== undefined ? { immediate: Boolean(patch.immediate) } : {})
  };
  if (patch.immediate) {
    clearShowTimer();
    isVisible = true;
  }
  emitIfChanged();
}

export function endLoading(id) {
  if (id === null || id === undefined) return;
  const next = activeOps.filter((op) => op.id !== id);
  if (next.length === activeOps.length) return;
  activeOps = next;

  if (activeOps.length === 0) {
    clearShowTimer();
    isVisible = false;
  }

  emitIfChanged();
}

export async function withBlockingLoader(message, fn, options = {}) {
  const id = beginLoading(message, { immediate: true, ...options });
  try {
    return await fn(id);
  } finally {
    endLoading(id);
  }
}

export function subscribeLoading(listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getLoadingSnapshot() {
  return currentSnapshot;
}

export function inferLoadingMessage(method = '', url = '') {
  const m = String(method || '').toLowerCase();
  const u = String(url || '').toLowerCase();

  if (u.includes('/adjuntos')) return 'Subiendo archivos adjuntos...';
  if (u.includes('/novedades')) return 'Enviando comentario...';
  if (u.includes('/aprobar-sistemas') || u.includes('/aprobar')) return 'Registrando aprobación...';
  if (u.includes('/rechazar')) return 'Registrando rechazo...';
  if (u.includes('/reabrir')) return 'Reabriendo solicitud...';
  if (u.includes('/autorizadores')) return 'Actualizando autorizadores...';
  if (u.includes('/aprobaciones-email/responder')) return 'Registrando decisión...';
  if (u.includes('/informes/enviar')) return 'Enviando informe...';
  if (u.includes('/configuraciones/test-') || u.includes('/notifications/test-push')) return 'Enviando prueba...';
  if (u.includes('/configuraciones')) return 'Guardando configuraciones...';
  if (u.includes('/usuarios')) return 'Guardando usuario...';
  if (u.includes('/sprints')) return 'Actualizando sprint...';
  if (u.includes('/objetivos')) return 'Guardando objetivo...';
  if (m === 'post' && /\/solicitudes\/?(\?.*)?$/.test(u)) return 'Enviando solicitud...';
  if (m === 'delete') return 'Eliminando registro...';
  return 'Guardando cambios...';
}
