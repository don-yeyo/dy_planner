'use strict';

const { redactSensitiveData } = require('@don-yeyo/security-kit');

const ALLOWED_TEAMS_HOST_PATTERNS = [
  /\.webhook\.office\.com$/i,
  /\.logic\.azure\.com$/i,
  /\.api\.powerplatform\.com$/i
];

function validateTeamsWebhookUrl(rawUrl) {
  const clean = String(rawUrl || '').trim();
  if (!clean) return null;
  let parsed;
  try {
    parsed = new URL(clean);
  } catch {
    throw new Error('TEAMS_WEBHOOK_URL no es una URL válida.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('TEAMS_WEBHOOK_URL debe utilizar HTTPS.');
  }
  const hostname = parsed.hostname.toLowerCase();
  const allowed = ALLOWED_TEAMS_HOST_PATTERNS.some((pattern) => pattern.test(hostname));
  if (!allowed) {
    throw new Error('TEAMS_WEBHOOK_URL debe pertenecer a un dominio oficial de Microsoft Teams / Power Automate.');
  }
  return parsed.toString();
}

function buildTeamsCardPayload({ title, subtitle, facts = [], summaryText = '', actionUrl = null }) {
  const appUrl = actionUrl || process.env.APP_PUBLIC_URL || 'http://localhost:5173';
  return {
    type: 'message',
    attachments: [
      {
        contentType: 'application/vnd.microsoft.card.adaptive',
        contentUrl: null,
        content: {
          $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
          type: 'AdaptiveCard',
          version: '1.4',
          body: [
            {
              type: 'TextBlock',
              size: 'Medium',
              weight: 'Bolder',
              color: 'Accent',
              text: title
            },
            ...(subtitle
              ? [{ type: 'TextBlock', isSubtle: true, spacing: 'None', text: subtitle, wrap: true }]
              : []),
            ...(facts.length > 0
              ? [{ type: 'FactSet', facts: facts.map((f) => ({ title: `${f.title}:`, value: String(f.value ?? '-') })) }]
              : []),
            ...(summaryText
              ? [{ type: 'TextBlock', text: summaryText, wrap: true }]
              : [])
          ],
          actions: [
            {
              type: 'Action.OpenUrl',
              title: 'Abrir en DY Planner',
              url: appUrl
            }
          ]
        }
      }
    ]
  };
}

async function sendTeamsMessage({ title, subtitle, facts = [], summaryText = '', actionUrl = null, solicitudId = null, novedadId = null, repo = null, webhookOverride = null }) {
  const enabled = process.env.TEAMS_ENABLED === 'true' || Boolean(webhookOverride);
  const rawUrl = webhookOverride || process.env.TEAMS_WEBHOOK_URL || '';

  if (!enabled || !rawUrl) {
    if (repo?.addNotificationLog) {
      await repo.addNotificationLog({
        canal: 'teams',
        destinatarios: 'Canal Microsoft Teams',
        asunto: title,
        solicitud_id: solicitudId,
        novedad_id: novedadId,
        estado: 'omitido',
        detalle_error: 'Integración Microsoft Teams deshabilitada o sin TEAMS_WEBHOOK_URL.'
      });
    }
    return { sent: false, status: 'omitido', reason: 'Teams deshabilitado o sin webhook.' };
  }

  try {
    const safeUrl = validateTeamsWebhookUrl(rawUrl);
    const payload = buildTeamsCardPayload({ title, subtitle, facts, summaryText, actionUrl });
    const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(10000)
      : undefined;

    const response = await fetch(safeUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} al enviar tarjeta a Teams.`);
    }

    if (repo?.addNotificationLog) {
      await repo.addNotificationLog({
        canal: 'teams',
        destinatarios: 'Canal Microsoft Teams',
        asunto: title,
        solicitud_id: solicitudId,
        novedad_id: novedadId,
        estado: 'enviado',
        detalle_error: null
      });
    }
    return { sent: true, status: 'enviado' };
  } catch (err) {
    const safeErr = redactSensitiveData({ message: err.message });
    if (repo?.addNotificationLog) {
      await repo.addNotificationLog({
        canal: 'teams',
        destinatarios: 'Canal Microsoft Teams',
        asunto: title,
        solicitud_id: solicitudId,
        novedad_id: novedadId,
        estado: 'error',
        detalle_error: safeErr.message
      });
    }
    return { sent: false, status: 'error', error: safeErr.message };
  }
}

module.exports = {
  validateTeamsWebhookUrl,
  buildTeamsCardPayload,
  sendTeamsMessage
};
