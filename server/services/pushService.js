'use strict';

const webpush = require('web-push');
const { redactSensitiveData } = require('@don-yeyo/security-kit');

let vapidConfigured = false;

function ensureVapidConfigured() {
  const publicKey = String(process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = String(process.env.VAPID_SUBJECT || 'mailto:sistemas@donyeyo.com.ar').trim();

  if (!publicKey || !privateKey || privateKey.startsWith('<')) {
    return false;
  }
  if (!vapidConfigured) {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    vapidConfigured = true;
  }
  return true;
}

async function sendPushToEmails({ repo, emails = [], title, body, url = '/', solicitudId = null, novedadId = null }) {
  if (!ensureVapidConfigured()) {
    return { sent: 0, status: 'omitido', reason: 'Claves VAPID no configuradas.' };
  }

  const subs = await repo.getPushSubscriptionsByEmails(emails);
  if (subs.length === 0) {
    return { sent: 0, status: 'omitido', reason: 'Sin suscripciones push activas.' };
  }

  const payload = JSON.stringify({
    title,
    body,
    icon: '/icons/icon-192x192.png',
    badge: '/icons/icon-192x192.png',
    data: { url }
  });

  let sentCount = 0;
  let errorCount = 0;

  for (const item of subs) {
    try {
      await webpush.sendNotification(item.subscription, payload);
      sentCount += 1;
    } catch (err) {
      if (err?.statusCode === 404 || err?.statusCode === 410) {
        await repo.deletePushSubscriptionById(item.id);
      } else {
        errorCount += 1;
        const safe = redactSensitiveData({ message: err.message, statusCode: err.statusCode });
        console.warn('[WebPush] Error enviando notificación:', JSON.stringify(safe));
      }
    }
  }

  if (repo?.addNotificationLog) {
    await repo.addNotificationLog({
      canal: 'push',
      destinatarios: emails.join(', '),
      asunto: title,
      solicitud_id: solicitudId,
      novedad_id: novedadId,
      estado: sentCount > 0 ? 'enviado' : (errorCount > 0 ? 'error' : 'omitido'),
      detalle_error: errorCount > 0 ? `${errorCount} suscripciones fallaron.` : null
    });
  }

  return { sent: sentCount, errors: errorCount, status: sentCount > 0 ? 'enviado' : 'omitido' };
}

module.exports = {
  ensureVapidConfigured,
  sendPushToEmails
};
