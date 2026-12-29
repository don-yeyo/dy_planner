'use strict';

const { sendEmail, escapeHtml } = require('./mailerService');
const { sendTeamsMessage } = require('./teamsService');
const { sendPushToEmails } = require('./pushService');

const {
  isLikelyHtml,
  sanitizeRichHtml,
  stripHtmlToText
} = require('../utils/richHtmlSanitizer');

function buildPortalUrl(solicitudId) {
  const base = (process.env.APP_PUBLIC_URL || 'http://localhost:5173').replace(/\/+$/, '');
  return `${base}/tracking/${solicitudId}`;
}

/**
 * Escapa primero cualquier HTML potencialmente peligroso y luego habilita
 * únicamente **negrita** y __subrayado__ para correos HTML seguros.
 */
function formatRichTextToSafeHtml(text = '') {
  const raw = String(text ?? '');
  if (isLikelyHtml(raw)) {
    return sanitizeRichHtml(raw);
  }
  const escaped = escapeHtml(raw);
  return escaped
    .replace(/\*\*([\s\S]+?)\*\*/g, '<strong>$1</strong>')
    .replace(/__([\s\S]+?)__/g, '<u>$1</u>');
}

function stripUnderlineForTeams(text = '') {
  return stripHtmlToText(String(text ?? '').replace(/__([\s\S]+?)__/g, '$1'));
}

function capitalizeLabel(value = '') {
  const clean = String(value || '').trim();
  if (!clean) return 'Sin definir';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

async function resolveStakeholderEmails(repo, solicitud) {
  const destinatarios = new Set();
  if (solicitud?.solicitante_email) {
    destinatarios.add(solicitud.solicitante_email.toLowerCase());
  }

  if (solicitud?.area_id && typeof repo.getResponsablesByArea === 'function') {
    const responsablesArea = await repo.getResponsablesByArea(solicitud.area_id);
    for (const r of responsablesArea) {
      if (r.email) destinatarios.add(r.email.toLowerCase());
    }
  }

  if (solicitud?.solicitante_id && typeof repo.getNotificadoresForUser === 'function') {
    const notificadores = await repo.getNotificadoresForUser(solicitud.solicitante_id);
    for (const n of notificadores) {
      if (n.notificar_respuestas !== false && n.email) {
        destinatarios.add(n.email.toLowerCase());
      }
    }
  }

  if (solicitud?.id && typeof repo.getSeguidoresBySolicitud === 'function') {
    const seguidores = await repo.getSeguidoresBySolicitud(solicitud.id);
    for (const s of seguidores) {
      if (s.email) destinatarios.add(s.email.toLowerCase());
    }
  }

  return Array.from(destinatarios);
}

async function notifyOnSolicitudCreated({ repo, solicitud, notificadores = [] }) {
  const portalUrl = buildPortalUrl(solicitud.id);
  const emailsCreacion = notificadores
    .filter((n) => n.notificar_creacion !== false)
    .map((n) => n.email);

  const results = { email: null, teams: null, push: null };

  if (emailsCreacion.length > 0) {
    const requiereAprob = solicitud.requiere_aprobacion && solicitud.estado_aprobacion === 'pendiente';
    const subject = requiereAprob
      ? `[DY Planner] Aprobación requerida · ${solicitud.codigo}: ${solicitud.titulo}`
      : `[DY Planner] Nueva solicitud de colaborador · ${solicitud.codigo}`;

    const bodyHtml = `
      <p>Se registró una nueva solicitud en <strong>DY Planner</strong>:</p>
      <ul>
        <li><strong>Código:</strong> ${escapeHtml(solicitud.codigo)}</li>
        <li><strong>Solicitante:</strong> ${escapeHtml(solicitud.solicitante_nombre || solicitud.solicitante_email)}</li>
        <li><strong>Tipo:</strong> ${escapeHtml(solicitud.tipo_nombre)}</li>
        <li><strong>Prioridad solicitada:</strong> ${escapeHtml(solicitud.prioridad_usuario)}</li>
        <li><strong>Estado:</strong> ${escapeHtml(solicitud.estado_nombre)}</li>
      </ul>
      ${requiereAprob ? '<p style="color:#b45309;font-weight:600;">Esta solicitud requiere aprobación de un líder antes de avanzar en su gestión.</p>' : ''}
      <div class="desc-box">${formatRichTextToSafeHtml(solicitud.descripcion).slice(0, 2000)}</div>
    `;

    results.email = await sendEmail({
      to: emailsCreacion,
      subject,
      title: requiereAprob ? 'Solicitud pendiente de aprobación' : 'Notificación de nueva solicitud',
      subtitle: `${solicitud.codigo} · ${solicitud.titulo}`,
      bodyHtml,
      ctaUrl: portalUrl,
      ctaLabel: requiereAprob ? 'Revisar y Aprobar' : 'Ver Seguimiento',
      solicitudId: solicitud.id,
      repo
    });

    results.push = await sendPushToEmails({
      repo,
      emails: emailsCreacion,
      title: requiereAprob ? `Aprobación requerida · ${solicitud.codigo}` : `Nueva solicitud · ${solicitud.codigo}`,
      body: solicitud.titulo,
      url: `/tracking/${solicitud.id}`,
      solicitudId: solicitud.id
    });
  }

  const cfgTeams = await repo.getConfigValue('notificaciones.teams_al_crear');
  if (cfgTeams?.habilitado || solicitud.prioridad_usuario === 'critica') {
    results.teams = await sendTeamsMessage({
      title: `Nueva Solicitud ${solicitud.codigo}`,
      subtitle: solicitud.titulo,
      facts: [
        { title: 'Solicitante', value: solicitud.solicitante_nombre || solicitud.solicitante_email },
        { title: 'Tipo', value: solicitud.tipo_nombre },
        { title: 'Prioridad', value: solicitud.prioridad_usuario },
        { title: 'Aprobación', value: solicitud.estado_aprobacion }
      ],
      summaryText: stripHtmlToText(solicitud.descripcion || '').slice(0, 220),
      actionUrl: portalUrl,
      solicitudId: solicitud.id,
      repo
    });
  }

  return results;
}

async function notifyOnRespuestaNovedad({ repo, solicitud, novedad, autor }) {
  const isSystemsComment = Boolean(autor?.es_equipo_sistemas) || novedad.tipo_novedad === 'respuesta_sistemas';
  const shouldNotify = Boolean(isSystemsComment || novedad.notificar_email) && novedad.visibilidad === 'publica';
  const results = { email: null, teams: null, push: null, recipients: [] };

  if (!shouldNotify) return results;

  const cfgEmail = await repo.getConfigValue('notificaciones.email_al_responder');
  if (cfgEmail && cfgEmail.habilitado === false && !novedad.notificar_email && !isSystemsComment) {
    return results;
  }

  const recipientList = await resolveStakeholderEmails(repo, solicitud);
  results.recipients = recipientList;

  const portalUrl = buildPortalUrl(solicitud.id);
  const safeRichHtml = formatRichTextToSafeHtml(novedad.contenido);
  const bodyHtml = `
    <p>El equipo responsable registró un nuevo comentario en la solicitud <strong>${escapeHtml(solicitud.codigo)}</strong>:</p>
    <div style="background:#f8fafc;border-left:4px solid #0d2c5c;padding:12px 16px;border-radius:8px;margin:14px 0;">
      <div style="font-size:12px;color:#64748b;margin-bottom:6px;">Por ${escapeHtml(autor?.nombre || autor?.email || 'Equipo responsable')}</div>
      <div style="white-space:pre-line;">${safeRichHtml}</div>
    </div>
    <p><strong>Estado actual:</strong> ${escapeHtml(solicitud.estado_nombre)}</p>
  `;

  if (recipientList.length > 0) {
    results.email = await sendEmail({
      to: recipientList,
      subject: `[DY Planner] Nuevo comentario en ${solicitud.codigo}: ${solicitud.titulo}`,
      title: `Nuevo comentario en ${solicitud.codigo}`,
      subtitle: solicitud.titulo,
      bodyHtml,
      ctaUrl: portalUrl,
      ctaLabel: 'Ver Seguimiento y Responder',
      solicitudId: solicitud.id,
      novedadId: novedad.id,
      repo
    });

    results.push = await sendPushToEmails({
      repo,
      emails: recipientList,
      title: `Comentario en ${solicitud.codigo}`,
      body: stripUnderlineForTeams(novedad.contenido).replace(/\*\*/g, '').slice(0, 140),
      url: `/tracking/${solicitud.id}`,
      solicitudId: solicitud.id,
      novedadId: novedad.id
    });
  }

  const cfgTeamsResp = await repo.getConfigValue('notificaciones.teams_al_responder');
  if (isSystemsComment || cfgTeamsResp?.habilitado || novedad.notificar_teams) {
    results.teams = await sendTeamsMessage({
      title: `Nuevo comentario en ${solicitud.codigo}`,
      subtitle: solicitud.titulo,
      facts: [
        { title: 'Comentado por', value: autor?.nombre || autor?.email },
        { title: 'Solicitante', value: solicitud.solicitante_nombre || solicitud.solicitante_email },
        { title: 'Estado', value: solicitud.estado_nombre },
        ...(recipientList.length > 0 ? [{ title: 'Notificados', value: recipientList.join(', ') }] : [])
      ],
      summaryText: stripUnderlineForTeams(novedad.contenido).slice(0, 260),
      actionUrl: portalUrl,
      solicitudId: solicitud.id,
      novedadId: novedad.id,
      repo
    });
  }

  return results;
}

async function notifyOnSolicitudUpdated({ repo, before, after, autor }) {
  if (!autor?.es_equipo_sistemas || !before || !after) {
    return { notified: false, recipients: [], changes: [] };
  }

  const priorityChanged =
    before.prioridad_sistemas !== after.prioridad_sistemas &&
    Boolean(after.prioridad_sistemas);
  const assigneeChanged =
    Number(before.asignado_a_id || 0) !== Number(after.asignado_a_id || 0) &&
    Boolean(after.asignado_a_id);

  if (!priorityChanged && !assigneeChanged) {
    return { notified: false, recipients: [], changes: [] };
  }

  const changes = [];
  const facts = [];
  const changeItemsHtml = [];

  if (priorityChanged) {
    const prioLabel = capitalizeLabel(after.prioridad_sistemas);
    changes.push('prioridad');
    facts.push({ title: 'Prioridad Sistemas', value: prioLabel });
    changeItemsHtml.push(`<li><strong>Prioridad Sistemas asignada:</strong> ${escapeHtml(prioLabel)}</li>`);
  }

  if (assigneeChanged) {
    const respLabel = after.asignado_nombre || `Usuario #${after.asignado_a_id}`;
    changes.push('responsable');
    facts.push({ title: 'Responsable asignado', value: respLabel });
    changeItemsHtml.push(`<li><strong>Responsable asignado:</strong> ${escapeHtml(respLabel)}</li>`);
  }

  const recipientList = await resolveStakeholderEmails(repo, after);
  const portalUrl = buildPortalUrl(after.id);
  const resumenCambios = priorityChanged && assigneeChanged
    ? 'Se asignó prioridad y responsable'
    : priorityChanged
      ? 'Se asignó prioridad'
      : 'Se asignó responsable';

  const bodyHtml = `
    <p>Se actualizó la gestión de la solicitud <strong>${escapeHtml(after.codigo)}</strong>:</p>
    <ul>
      ${changeItemsHtml.join('\n      ')}
      <li><strong>Estado actual:</strong> ${escapeHtml(after.estado_nombre)}</li>
    </ul>
    <p style="font-size:13px;color:#475569;">Actualizado por ${escapeHtml(autor?.nombre || autor?.email || 'Equipo de Sistemas')}.</p>
  `;

  let email = null;
  let push = null;
  if (recipientList.length > 0) {
    email = await sendEmail({
      to: recipientList,
      subject: `[DY Planner] ${resumenCambios} · ${after.codigo}: ${after.titulo}`,
      title: `${resumenCambios} en ${after.codigo}`,
      subtitle: after.titulo,
      bodyHtml,
      ctaUrl: portalUrl,
      ctaLabel: 'Ver Seguimiento',
      solicitudId: after.id,
      repo
    });

    push = await sendPushToEmails({
      repo,
      emails: recipientList,
      title: `${resumenCambios} · ${after.codigo}`,
      body: after.titulo,
      url: `/tracking/${after.id}`,
      solicitudId: after.id
    });
  }

  const teams = await sendTeamsMessage({
    title: `${resumenCambios} · ${after.codigo}`,
    subtitle: after.titulo,
    facts: [
      ...facts,
      { title: 'Solicitante', value: after.solicitante_nombre || after.solicitante_email },
      { title: 'Actualizado por', value: autor?.nombre || autor?.email },
      ...(recipientList.length > 0 ? [{ title: 'Notificados', value: recipientList.join(', ') }] : [])
    ],
    summaryText: `${resumenCambios} para la solicitud ${after.codigo}.`,
    actionUrl: portalUrl,
    solicitudId: after.id,
    repo
  });

  return {
    notified: true,
    recipients: recipientList,
    changes,
    email,
    teams,
    push
  };
}

module.exports = {
  buildPortalUrl,
  formatRichTextToSafeHtml,
  resolveStakeholderEmails,
  notifyOnSolicitudCreated,
  notifyOnRespuestaNovedad,
  notifyOnSolicitudUpdated
};
