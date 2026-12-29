'use strict';

const nodemailer = require('nodemailer');
const { getTlsConfig, redactSensitiveData } = require('@don-yeyo/security-kit');

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSmtpConfigured() {
  return Boolean(
    process.env.ALERTA_SMTP_HOST &&
    process.env.ALERTA_SMTP_USER &&
    process.env.ALERTA_SMTP_PASSWORD
  );
}

function createTransporter() {
  const port = Number(process.env.ALERTA_SMTP_PORT || 587);
  const secure = port === 465;
  return nodemailer.createTransport({
    host: process.env.ALERTA_SMTP_HOST,
    port,
    secure,
    auth: {
      user: process.env.ALERTA_SMTP_USER,
      pass: process.env.ALERTA_SMTP_PASSWORD
    },
    connectionTimeout: Number(process.env.ALERTA_SMTP_TIMEOUT_MS || 20000),
    tls: {
      ...getTlsConfig({ envVar: 'SMTP_TLS_REJECT_UNAUTHORIZED' }),
      minVersion: process.env.ALERTA_SMTP_TLS_MIN_VERSION || 'TLSv1.2'
    }
  });
}

function renderCorporateEmail({ title, subtitle, bodyHtml, ctaUrl, ctaLabel, footerNote = null }) {
  const appUrl = escapeHtml(ctaUrl || process.env.APP_PUBLIC_URL || 'http://localhost:5173');
  const buttonHtml = ctaUrl
    ? `<p style="margin:24px 0;"><a href="${appUrl}" style="background:#0d2c5c;color:#ffffff;padding:11px 20px;border-radius:999px;text-decoration:none;font-weight:600;display:inline-block;">${escapeHtml(ctaLabel || 'Abrir en DY Planner')}</a></p>`
    : '';
  const footerText = footerNote || 'Notificación automática de DY Planner. Por favor, continuá el seguimiento desde el portal.';

  return `
  <div style="font-family:Inter,Segoe UI,Arial,sans-serif;background:#f4f4f4;padding:24px;color:#0d2c5c;">
    <div style="max-width:640px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
      <div style="background:#0d2c5c;color:#ffffff;padding:20px 24px;border-bottom:4px solid #e40521;">
        <div style="font-size:12px;letter-spacing:1px;text-transform:uppercase;opacity:0.85;">Don Yeyo S.A. · Sistemas</div>
        <h2 style="margin:6px 0 0;font-size:20px;">${escapeHtml(title)}</h2>
        ${subtitle ? `<p style="margin:4px 0 0;font-size:13px;opacity:0.9;">${escapeHtml(subtitle)}</p>` : ''}
      </div>
      <div style="padding:24px;font-size:14px;line-height:1.55;color:#1e293b;">
        ${bodyHtml}
        ${buttonHtml}
      </div>
      <div style="background:#f8fafc;padding:14px 24px;font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;">
        ${escapeHtml(footerText)}
      </div>
    </div>
  </div>`;
}

function formatSubject(rawSubject) {
  const prefix = String(process.env.ALERTA_SMTP_SUBJECT || '').trim();
  const clean = String(rawSubject || '').trim();
  if (!prefix) return clean;
  if (clean.includes(prefix)) return clean;
  return `${prefix} | ${clean}`;
}

async function sendEmail({
  to,
  subject,
  title,
  subtitle,
  bodyHtml,
  ctaUrl,
  ctaLabel,
  replyTo = null,
  headers = null,
  footerNote = null,
  solicitudId = null,
  novedadId = null,
  repo = null
}) {
  const recipients = Array.from(new Set((Array.isArray(to) ? to : [to]).map((e) => String(e || '').trim().toLowerCase()).filter((e) => e.includes('@'))));
  const finalSubject = formatSubject(subject);

  if (recipients.length === 0) {
    return { sent: false, status: 'omitido', reason: 'Sin destinatarios válidos.' };
  }

  if (!isSmtpConfigured()) {
    if (repo?.addNotificationLog) {
      await repo.addNotificationLog({
        canal: 'email',
        destinatarios: recipients.join(', '),
        asunto: finalSubject,
        solicitud_id: solicitudId,
        novedad_id: novedadId,
        estado: 'omitido',
        detalle_error: 'SMTP no configurado en variables de entorno (simulado en entorno local).'
      });
    }
    return { sent: false, status: 'omitido', recipients, subject: finalSubject, reason: 'SMTP no configurado.' };
  }

  const fromName = process.env.ALERTA_SMTP_NAME || 'DY Planner - Sistemas Don Yeyo';
  const fromEmail = process.env.ALERTA_EMAIL_REMITENTE || process.env.ALERTA_SMTP_USER;

  try {
    const transporter = createTransporter();
    const html = renderCorporateEmail({ title, subtitle, bodyHtml, ctaUrl, ctaLabel, footerNote });
    await transporter.sendMail({
      from: `"${fromName}" <${fromEmail}>`,
      to: recipients.join(', '),
      subject: finalSubject,
      html,
      ...(replyTo ? { replyTo } : {}),
      ...(headers && typeof headers === 'object' ? { headers } : {})
    });

    if (repo?.addNotificationLog) {
      await repo.addNotificationLog({
        canal: 'email',
        destinatarios: recipients.join(', '),
        asunto: finalSubject,
        solicitud_id: solicitudId,
        novedad_id: novedadId,
        estado: 'enviado',
        detalle_error: null
      });
    }
    return { sent: true, status: 'enviado', recipients, subject: finalSubject };
  } catch (err) {
    const safeErr = redactSensitiveData({ message: err.message });
    if (repo?.addNotificationLog) {
      await repo.addNotificationLog({
        canal: 'email',
        destinatarios: recipients.join(', '),
        asunto: finalSubject,
        solicitud_id: solicitudId,
        novedad_id: novedadId,
        estado: 'error',
        detalle_error: safeErr.message
      });
    }
    return { sent: false, status: 'error', recipients, subject: finalSubject, error: safeErr.message };
  }
}

module.exports = {
  escapeHtml,
  isSmtpConfigured,
  formatSubject,
  renderCorporateEmail,
  sendEmail
};
