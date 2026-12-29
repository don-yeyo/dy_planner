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
    return sanitizeRichHtml(raw)
      .replace(/<img\b[^>]*data-adjunto-id="\d+"[^>]*\/?>/gi, '<p style="color:#64748b;font-style:italic;margin:6px 0;">[Captura de pantalla adjunta — ver en DY Planner]</p>')
      .replace(/\*\*([\s\S]+?)\*\*/g, '<strong>$1</strong>')
      .replace(/__([\s\S]+?)__/g, '<u>$1</u>');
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

async function notifyOnRespuestaNovedad({ repo, solicitud, novedad, autor, destinatariosExternos = [] }) {
  const isSystemsComment = Boolean(autor?.es_equipo_sistemas) || novedad.tipo_novedad === 'respuesta_sistemas';
  const extList = isSystemsComment && Array.isArray(destinatariosExternos)
    ? Array.from(new Set(destinatariosExternos.map((e) => String(e || '').trim().toLowerCase()).filter((e) => e.includes('@'))))
    : [];
  const shouldNotify = Boolean(isSystemsComment || novedad.notificar_email || extList.length > 0) && (novedad.visibilidad === 'publica' || extList.length > 0);
  const results = { email: null, externalEmail: null, teams: null, push: null, recipients: [] };

  if (!shouldNotify) return results;

  const cfgEmail = await repo.getConfigValue('notificaciones.email_al_responder');
  if (cfgEmail && cfgEmail.habilitado === false && !novedad.notificar_email && !isSystemsComment && extList.length === 0) {
    return results;
  }

  const recipientList = await resolveStakeholderEmails(repo, solicitud);
  results.recipients = Array.from(new Set([...recipientList, ...extList]));

  const portalUrl = buildPortalUrl(solicitud.id);
  const replyTo = process.env.EMAIL_REPLY_TO_ADDRESS || process.env.ALERTA_EMAIL_REMITENTE || process.env.ALERTA_SMTP_USER || null;
  const safeRichHtml = formatRichTextToSafeHtml(novedad.contenido);
  const bodyHtml = `
    <p>El equipo responsable registró un nuevo comentario en la solicitud <strong>${escapeHtml(solicitud.codigo)}</strong>:</p>
    <div style="background:#f8fafc;border-left:4px solid #0d2c5c;padding:12px 16px;border-radius:8px;margin:14px 0;">
      <div style="font-size:12px;color:#64748b;margin-bottom:6px;">Por ${escapeHtml(autor?.nombre || autor?.email || 'Equipo responsable')}</div>
      <div style="white-space:pre-line;">${safeRichHtml}</div>
    </div>
    <p><strong>Estado actual:</strong> ${escapeHtml(solicitud.estado_nombre)}</p>
  `;

  if (recipientList.length > 0 && novedad.visibilidad === 'publica') {
    results.email = await sendEmail({
      to: recipientList,
      subject: `[DY Planner] [${solicitud.codigo}] Nuevo comentario: ${solicitud.titulo}`,
      title: `Nuevo comentario en ${solicitud.codigo}`,
      subtitle: solicitud.titulo,
      bodyHtml,
      ctaUrl: portalUrl,
      ctaLabel: 'Ver Seguimiento y Responder',
      replyTo,
      headers: { 'X-DY-Planner-Codigo': solicitud.codigo },
      footerNote: 'Podés responder en el portal o directamente a este correo manteniendo el código en el asunto.',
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

  if (extList.length > 0) {
    results.externalEmail = await sendEmail({
      to: extList,
      subject: `[DY Planner] [${solicitud.codigo}] ${solicitud.titulo}`,
      title: `Actualización sobre ${solicitud.codigo}`,
      subtitle: solicitud.titulo,
      bodyHtml,
      replyTo,
      headers: { 'X-DY-Planner-Codigo': solicitud.codigo },
      footerNote: `Podés responder directamente este correo (conservando [${solicitud.codigo}] en el asunto) y tu respuesta quedará registrada automáticamente en el historial del caso.`,
      solicitudId: solicitud.id,
      novedadId: novedad.id,
      repo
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

function buildEmailApprovalUrl(rawToken, accion) {
  const base = (process.env.APP_PUBLIC_URL || 'http://localhost:5173').replace(/\/+$/, '');
  return `${base}/aprobar-email?token=${encodeURIComponent(rawToken)}&accion=${encodeURIComponent(accion)}`;
}

async function notifyOnAutorizadoresAssigned({ repo, solicitud, autorizadoresConToken = [], asignadoPor }) {
  if (!solicitud || autorizadoresConToken.length === 0) {
    return { notified: false };
  }

  const modoTexto = solicitud.modo_aprobacion === 'todos'
    ? 'todos los responsables deben aprobar'
    : 'al menos uno de los responsables debe aprobar';
  const nombresList = autorizadoresConToken.map((a) => `${a.nombre} (${a.email})`);
  const portalUrl = buildPortalUrl(solicitud.id);

  // 1. Notificar al solicitante
  const solEmail = solicitud.solicitante_email ? String(solicitud.solicitante_email).trim().toLowerCase() : null;
  let solicitanteEmailRes = null;
  let solicitantePushRes = null;
  if (solEmail) {
    const bodySolicitante = `
      <p>Tu solicitud <strong>${escapeHtml(solicitud.codigo)}</strong> requiere autorización antes de avanzar en su gestión.</p>
      <p><strong>Modalidad:</strong> ${escapeHtml(modoTexto)}.</p>
      <p><strong>Responsables asignados:</strong></p>
      <ul>${nombresList.map((n) => `<li>${escapeHtml(n)}</li>`).join('')}</ul>
      <p style="font-size:13px;color:#475569;">Asignado por ${escapeHtml(asignadoPor?.nombre || asignadoPor?.email || 'Sistemas')}.</p>
    `;
    solicitanteEmailRes = await sendEmail({
      to: [solEmail],
      subject: `[DY Planner] [${solicitud.codigo}] Tu solicitud requiere autorización`,
      title: `Autorización requerida · ${solicitud.codigo}`,
      subtitle: solicitud.titulo,
      bodyHtml: bodySolicitante,
      ctaUrl: portalUrl,
      ctaLabel: 'Ver Seguimiento',
      solicitudId: solicitud.id,
      repo
    });
    solicitantePushRes = await sendPushToEmails({
      repo,
      emails: [solEmail],
      title: `Autorización requerida · ${solicitud.codigo}`,
      body: `Deben autorizar: ${autorizadoresConToken.map((a) => a.nombre).join(', ')}`,
      url: `/tracking/${solicitud.id}`,
      solicitudId: solicitud.id
    });
  }

  // 2. Notificar a cada autorizador con botones Aprobar / Desaprobar en el cuerpo del email
  const autResults = [];
  for (const aut of autorizadoresConToken) {
    if (!aut.email || !aut.rawToken) continue;
    const approveUrl = buildEmailApprovalUrl(aut.rawToken, 'aprobar');
    const rejectUrl = buildEmailApprovalUrl(aut.rawToken, 'rechazar');

    const bodyAut = `
      <p>Hola <strong>${escapeHtml(aut.nombre)}</strong>, fuiste designado/a para autorizar la siguiente solicitud en <strong>DY Planner</strong>:</p>
      <ul>
        <li><strong>Código:</strong> ${escapeHtml(solicitud.codigo)}</li>
        <li><strong>Título:</strong> ${escapeHtml(solicitud.titulo)}</li>
        <li><strong>Solicitante:</strong> ${escapeHtml(solicitud.solicitante_nombre || solicitud.solicitante_email)}</li>
        <li><strong>Prioridad solicitante:</strong> ${escapeHtml(capitalizeLabel(solicitud.prioridad_usuario))}</li>
        <li><strong>Modalidad:</strong> ${escapeHtml(modoTexto)}</li>
      </ul>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;padding:12px 14px;border-radius:10px;margin:12px 0;">
        ${formatRichTextToSafeHtml(solicitud.descripcion).slice(0, 2000)}
      </div>
      <div style="margin:22px 0;display:flex;gap:12px;flex-wrap:wrap;">
        <a href="${escapeHtml(approveUrl)}" style="background:#059669;color:#ffffff;padding:11px 20px;border-radius:999px;text-decoration:none;font-weight:700;display:inline-block;margin-right:10px;">✓ Aprobar solicitud</a>
        <a href="${escapeHtml(rejectUrl)}" style="background:#dc2626;color:#ffffff;padding:11px 20px;border-radius:999px;text-decoration:none;font-weight:700;display:inline-block;">✕ Desaprobar</a>
      </div>
      <p style="font-size:12px;color:#64748b;">Los botones abren una pantalla de confirmación (al desaprobar se solicita motivo obligatorio).</p>
    `;

    const emailRes = await sendEmail({
      to: [aut.email],
      subject: `[DY Planner] [${solicitud.codigo}] Pendiente de tu autorización: ${solicitud.titulo}`,
      title: `Solicitud pendiente de autorización`,
      subtitle: `${solicitud.codigo} · ${solicitud.titulo}`,
      bodyHtml: bodyAut,
      ctaUrl: aut.es_externo ? null : portalUrl,
      ctaLabel: aut.es_externo ? null : 'Abrir ficha en DY Planner',
      solicitudId: solicitud.id,
      repo
    });

    const pushRes = await sendPushToEmails({
      repo,
      emails: [aut.email],
      title: `Pendiente de tu aprobación · ${solicitud.codigo}`,
      body: solicitud.titulo,
      url: `/tracking/${solicitud.id}`,
      solicitudId: solicitud.id
    });

    autResults.push({ email: aut.email, emailSent: Boolean(emailRes?.sent), pushSent: Boolean(pushRes?.sent) });
  }

  return {
    notified: true,
    solicitante: { email: solicitanteEmailRes, push: solicitantePushRes },
    autorizadores: autResults
  };
}

async function notifyOnAutorizadorDecision({ repo, solicitud, autorizadorNombre, approved, comentario }) {
  if (!solicitud) return { notified: false };
  const recipientList = await resolveStakeholderEmails(repo, solicitud);
  if (solicitud.asignado_email && !recipientList.includes(solicitud.asignado_email.toLowerCase())) {
    recipientList.push(solicitud.asignado_email.toLowerCase());
  }
  const portalUrl = buildPortalUrl(solicitud.id);
  const verbo = approved ? 'aprobó' : 'rechazó';
  const estadoFinal = solicitud.estado_aprobacion === 'aprobada'
    ? 'Aprobada'
    : solicitud.estado_aprobacion === 'rechazada'
      ? 'Rechazada'
      : 'Pendiente de otros autorizadores';

  const bodyHtml = `
    <p><strong>${escapeHtml(autorizadorNombre)}</strong> ${verbo} la solicitud <strong>${escapeHtml(solicitud.codigo)}</strong>.</p>
    <ul>
      <li><strong>Resultado actual de aprobación:</strong> ${escapeHtml(estadoFinal)}</li>
      ${comentario ? `<li><strong>${approved ? 'Comentario' : 'Motivo'}:</strong> ${escapeHtml(comentario)}</li>` : ''}
    </ul>
  `;

  const email = recipientList.length > 0
    ? await sendEmail({
        to: recipientList,
        subject: `[DY Planner] [${solicitud.codigo}] ${autorizadorNombre} ${verbo} la solicitud`,
        title: `Decisión de autorización · ${solicitud.codigo}`,
        subtitle: solicitud.titulo,
        bodyHtml,
        ctaUrl: portalUrl,
        ctaLabel: 'Ver Seguimiento',
        solicitudId: solicitud.id,
        repo
      })
    : null;

  const push = recipientList.length > 0
    ? await sendPushToEmails({
        repo,
        emails: recipientList,
        title: `${solicitud.codigo}: ${autorizadorNombre} ${verbo}`,
        body: estadoFinal,
        url: `/tracking/${solicitud.id}`,
        solicitudId: solicitud.id
      })
    : null;

  return { notified: true, recipients: recipientList, email, push };
}

async function notifyOnSolicitudReopened({ repo, solicitud, autor, comentario = '', solicitarNuevaAprobacion = false }) {
  if (!solicitud) return { notified: false };
  const recipientList = await resolveStakeholderEmails(repo, solicitud);
  if (solicitud.asignado_email && !recipientList.includes(solicitud.asignado_email.toLowerCase())) {
    recipientList.push(solicitud.asignado_email.toLowerCase());
  }
  const portalUrl = buildPortalUrl(solicitud.id);
  const bodyHtml = `
    <p>El equipo de Sistemas (<strong>${escapeHtml(autor?.nombre || autor?.email || 'Sistemas')}</strong>) reabrió la solicitud <strong>${escapeHtml(solicitud.codigo)}</strong>.</p>
    <ul>
      <li><strong>Nuevo estado:</strong> ${escapeHtml(solicitud.estado_nombre)}</li>
      ${solicitarNuevaAprobacion ? '<li><strong>Aprobación:</strong> Se volvió a solicitar autorización a los responsables asignados.</li>' : ''}
      ${comentario ? `<li><strong>Motivo / nota:</strong> ${escapeHtml(comentario)}</li>` : ''}
    </ul>
  `;

  const email = recipientList.length > 0
    ? await sendEmail({
        to: recipientList,
        subject: `[DY Planner] [${solicitud.codigo}] Solicitud reabierta`,
        title: `Solicitud reabierta · ${solicitud.codigo}`,
        subtitle: solicitud.titulo,
        bodyHtml,
        ctaUrl: portalUrl,
        ctaLabel: 'Ver Seguimiento',
        solicitudId: solicitud.id,
        repo
      })
    : null;

  const push = recipientList.length > 0
    ? await sendPushToEmails({
        repo,
        emails: recipientList,
        title: `Solicitud reabierta: ${solicitud.codigo}`,
        body: comentario ? comentario.slice(0, 140) : solicitud.titulo,
        url: `/tracking/${solicitud.id}`,
        solicitudId: solicitud.id
      })
    : null;

  const teams = await sendTeamsMessage({
    title: `Solicitud reabierta · ${solicitud.codigo}`,
    subtitle: solicitud.titulo,
    facts: [
      { title: 'Reabierta por', value: autor?.nombre || autor?.email },
      { title: 'Nuevo estado', value: solicitud.estado_nombre },
      ...(solicitarNuevaAprobacion ? [{ title: 'Aprobación', value: 'Se solicitó nueva autorización' }] : [])
    ],
    summaryText: comentario || 'El caso vuelve a estar abierto para su gestión.',
    actionUrl: portalUrl,
    solicitudId: solicitud.id,
    repo
  });

  return { notified: true, recipients: recipientList, email, push, teams };
}

module.exports = {
  buildPortalUrl,
  formatRichTextToSafeHtml,
  resolveStakeholderEmails,
  notifyOnSolicitudCreated,
  notifyOnRespuestaNovedad,
  notifyOnSolicitudUpdated,
  notifyOnAutorizadoresAssigned,
  notifyOnAutorizadorDecision,
  notifyOnSolicitudReopened
};
