import { api, plannerApi } from './api';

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
  return subscription;
}

export async function sendTestWebPush() {
  return plannerApi.testPush();
}
