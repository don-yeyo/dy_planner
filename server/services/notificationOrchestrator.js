'use strict';

const { sendEmail, escapeHtml } = require('./mailerService');
const { sendTeamsMessage } = require('./teamsService');
const { sendPushToEmails } = require('./pushService');

function buildPortalUrl(solicitudId) {
  const base = (process.env.APP_PUBLIC_URL || 'http://localhost:5173').replace(/\/+$/, '');
  return `${base}/solicitudes/${solicitudId}`;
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
      <p>${escapeHtml(solicitud.descripcion).slice(0, 400)}</p>
    `;

    results.email = await sendEmail({
      to: emailsCreacion,
      subject,
      title: requiereAprob ? 'Solicitud pendiente de aprobación' : 'Notificación de nueva solicitud',
      subtitle: `${solicitud.codigo} · ${solicitud.titulo}`,
      bodyHtml,
      ctaUrl: portalUrl,
      ctaLabel: requiereAprob ? 'Revisar y Aprobar' : 'Ver Solicitud',
      solicitudId: solicitud.id,
      repo
    });

    results.push = await sendPushToEmails({
      repo,
      emails: emailsCreacion,
      title: requiereAprob ? `Aprobación requerida · ${solicitud.codigo}` : `Nueva solicitud · ${solicitud.codigo}`,
      body: solicitud.titulo,
      url: `/solicitudes/${solicitud.id}`,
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
      summaryText: String(solicitud.descripcion || '').slice(0, 220),
      actionUrl: portalUrl,
      solicitudId: solicitud.id,
      repo
    });
  }

  return results;
}

async function notifyOnRespuestaNovedad({ repo, solicitud, novedad, autor }) {
  const isRespuesta = novedad.tipo_novedad === 'respuesta_sistemas';
  const shouldEmail = Boolean(isRespuesta || novedad.notificar_email) && novedad.visibilidad === 'publica';
  const results = { email: null, teams: null, recipients: [] };

  if (!shouldEmail) return results;

  const cfgEmail = await repo.getConfigValue('notificaciones.email_al_responder');
  if (cfgEmail && cfgEmail.habilitado === false && !novedad.notificar_email) {
    return results;
  }

  const destinatarios = new Set();
  if (solicitud.solicitante_email) {
    destinatarios.add(solicitud.solicitante_email.toLowerCase());
  }

  const copyLeaders = cfgEmail?.copiar_lideres !== false;
  if (copyLeaders) {
    const notificadores = await repo.getNotificadoresForUser(solicitud.solicitante_id);
    for (const n of notificadores) {
      if (n.notificar_respuestas !== false && n.email) {
        destinatarios.add(n.email.toLowerCase());
      }
    }
    const seguidores = await repo.getSeguidoresBySolicitud(solicitud.id);
    for (const s of seguidores) {
      if (s.email) destinatarios.add(s.email.toLowerCase());
    }
  }

  const recipientList = Array.from(destinatarios);
  results.recipients = recipientList;

  const portalUrl = buildPortalUrl(solicitud.id);
  const bodyHtml = `
    <p>El equipo responsable registró una respuesta en la solicitud <strong>${escapeHtml(solicitud.codigo)}</strong>:</p>
    <div style="background:#f8fafc;border-left:4px solid #0d2c5c;padding:12px 16px;border-radius:8px;margin:14px 0;">
      <div style="font-size:12px;color:#64748b;margin-bottom:6px;">Por ${escapeHtml(autor?.nombre || autor?.email || 'Equipo responsable')}</div>
      <div style="white-space:pre-line;">${escapeHtml(novedad.contenido)}</div>
    </div>
    <p><strong>Estado actual:</strong> ${escapeHtml(solicitud.estado_nombre)}</p>
  `;

  results.email = await sendEmail({
    to: recipientList,
    subject: `[DY Planner] Respuesta en ${solicitud.codigo}: ${solicitud.titulo}`,
    title: `Nueva respuesta en ${solicitud.codigo}`,
    subtitle: solicitud.titulo,
    bodyHtml,
    ctaUrl: portalUrl,
    ctaLabel: 'Ver Respuesta y Responder',
    solicitudId: solicitud.id,
    novedadId: novedad.id,
    repo
  });

  results.push = await sendPushToEmails({
    repo,
    emails: recipientList,
    title: `Respuesta en ${solicitud.codigo}`,
    body: String(novedad.contenido || '').slice(0, 140),
    url: `/solicitudes/${solicitud.id}`,
    solicitudId: solicitud.id,
    novedadId: novedad.id
  });

  const cfgTeamsResp = await repo.getConfigValue('notificaciones.teams_al_responder');
  if (cfgTeamsResp?.habilitado || novedad.notificar_teams) {
    results.teams = await sendTeamsMessage({
      title: `Respuesta en ${solicitud.codigo}`,
      subtitle: solicitud.titulo,
      facts: [
        { title: 'Respondido por', value: autor?.nombre || autor?.email },
        { title: 'Solicitante', value: solicitud.solicitante_nombre },
        { title: 'Estado', value: solicitud.estado_nombre }
      ],
      summaryText: String(novedad.contenido || '').slice(0, 220),
      actionUrl: portalUrl,
      solicitudId: solicitud.id,
      novedadId: novedad.id,
      repo
    });
  }

  return results;
}

module.exports = {
  notifyOnSolicitudCreated,
  notifyOnRespuestaNovedad
};
