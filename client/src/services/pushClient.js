import { api, plannerApi } from './api';

export const PUSH_STATUS_EVENT = 'dy:push-status-changed';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function dispatchPushStatus(subscribed) {
  try {
    window.dispatchEvent(new CustomEvent(PUSH_STATUS_EVENT, { detail: { subscribed: Boolean(subscribed) } }));
  } catch {
    // Ignorar entornos sin CustomEvent
  }
}

export async function isWebPushSubscribed() {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return false;
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return false;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration?.pushManager) return false;
    const subscription = await registration.pushManager.getSubscription();
    return Boolean(subscription);
  } catch {
    return false;
  }
}

export async function subscribeToWebPush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    throw new Error('Tu navegador no soporta notificaciones Web Push.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Permiso de notificaciones denegado por el navegador.');
  }

  let publicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY || '';
  if (!publicKey) {
    const res = await api.get('/notifications/vapid-public-key');
    publicKey = res.data?.publicKey || '';
  }
  if (!publicKey) {
    throw new Error('La clave pública VAPID no está configurada.');
  }

  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey)
    });
  }

  await api.post('/notifications/subscribe', subscription.toJSON(), { silentLoading: true });
  dispatchPushStatus(true);
  return subscription;
}

export async function unsubscribeFromWebPush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    throw new Error('Tu navegador no soporta notificaciones Web Push.');
  }

  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager?.getSubscription();
  if (subscription) {
    const endpoint = subscription.endpoint;
    await subscription.unsubscribe();
    if (endpoint) {
      await api.post('/notifications/unsubscribe', { endpoint }, { silentLoading: true });
    }
  }

  dispatchPushStatus(false);
  return { unsubscribed: Boolean(subscription) };
}

export async function sendTestWebPush() {
  return plannerApi.testPush();
}
