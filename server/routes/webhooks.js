'use strict';

const crypto = require('node:crypto');
const express = require('express');
const { validateBody } = require('../middleware/validate');
const { inboundEmailReplySchema } = require('../validations/schemas');
const { getRepository } = require('../repositories');
const { stripHtmlToText } = require('../utils/richHtmlSanitizer');
const { storeAttachmentBinary } = require('../services/attachmentService');
const { sendPushToEmails } = require('../services/pushService');
const { runNotificationTask } = require('../utils/notificationRunner');

const router = express.Router();

const CODIGO_REGEX = /\b([A-Z]{2,6}-\d{3,6}|SOL-\d{4}-\d{3,6})\b/i;

function verifyWebhookSecret(req, res, next) {
  const expected = String(process.env.EMAIL_INBOUND_WEBHOOK_SECRET || '').trim();
  if (!expected || expected.length < 16) {
    return res.status(503).json({
      error: 'EMAIL_INBOUND_WEBHOOK_SECRET no está configurada en el servidor.'
    });
  }
  const provided = String(req.headers['x-webhook-secret'] || '').trim();
  if (!provided) {
    return res.status(401).json({ error: 'Falta la cabecera X-Webhook-Secret.' });
  }
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: 'Secreto de webhook inválido.' });
  }
  return next();
}

function stripEmailQuotedReply(rawText = '') {
  const lines = String(rawText || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (
      /^El .+ escribió:\s*$/i.test(trimmed) ||
      /^On .+ wrote:\s*$/i.test(trimmed) ||
      /^-{3,}\s*(Original Message|Mensaje original)\s*-{3,}$/i.test(trimmed) ||
      /^(De|From):\s+.+/i.test(trimmed) ||
      /^(Enviado el|Sent):\s+.+/i.test(trimmed) ||
      /^_{5,}$/.test(trimmed)
    ) {
      break;
    }
    if (trimmed.startsWith('>')) continue;
    out.push(line);
  }
  return out.join('\n').trim();
}

function extractSolicitudCodigo({ codigo, subject }) {
  if (codigo && CODIGO_REGEX.test(codigo)) {
    return codigo.match(CODIGO_REGEX)[1].toUpperCase();
  }
  if (subject && CODIGO_REGEX.test(subject)) {
    return subject.match(CODIGO_REGEX)[1].toUpperCase();
  }
  return null;
}

router.post('/email-reply', verifyWebhookSecret, validateBody(inboundEmailReplySchema), async (req, res, next) => {
  try {
    const repo = getRepository();
    const {
      from_email,
      from_name,
      subject,
      codigo,
      body_text,
      body_html,
      attachments = []
    } = req.body;

    const resolvedCodigo = extractSolicitudCodigo({ codigo, subject });
    if (!resolvedCodigo) {
      return res.status(400).json({
        error: 'No se encontró un código de solicitud válido (ej. DY-0015) en el asunto o campo codigo.'
      });
    }

    const solicitud = await repo.findSolicitudByCodigo(resolvedCodigo);
    if (!solicitud) {
      return res.status(404).json({ error: `Solicitud ${resolvedCodigo} no encontrada.` });
    }

    const rawBody = body_text && body_text.trim()
      ? body_text
      : stripHtmlToText(body_html || '');
    const cleanReply = stripEmailQuotedReply(rawBody);
    if (!cleanReply) {
      return res.status(400).json({ error: 'El cuerpo de la respuesta está vacío tras limpiar el historial citado.' });
    }

    const allowedDomain = String(process.env.ALLOWED_EMAIL_DOMAIN || '').trim().toLowerCase();
    const cleanEmail = from_email.trim().toLowerCase();
    let autor = await repo.findUserByEmail(cleanEmail);
    if (!autor) {
      const esExterno = Boolean(allowedDomain && !cleanEmail.endsWith(`@${allowedDomain}`));
      autor = await repo.createUser(
        {
          email: cleanEmail,
          nombre: from_name.trim() || cleanEmail.split('@')[0],
          area_id: null,
          cargo: esExterno ? 'Contacto externo' : 'Colaborador',
          es_externo: esExterno,
          roles: ['solicitante'],
          activo: true
        },
        cleanEmail
      );
    }

    const contenido = `**[Respuesta vía email · ${cleanEmail}]**\n${cleanReply}`;
    const novedad = await repo.addNovedad(
      solicitud.id,
      {
        tipo_novedad: 'mensaje_usuario',
        visibilidad: 'publica',
        contenido,
        horas_hombre: 0,
        notificar_email: false
      },
      { ...autor, es_equipo_sistemas: Boolean(autor.roles?.some((r) => ['sysadmin', 'software', 'hardware'].includes(r))) }
    );

    const savedAdjuntos = [];
    if (attachments.length > 0) {
      const maxMbCfg = await repo.getConfigValue('adjuntos.tamano_max_mb');
      const allowedCfg = await repo.getConfigValue('adjuntos.extensiones_permitidas');
      const blockedCfg = await repo.getConfigValue('adjuntos.extensiones_bloqueadas');
      const policy = {
        maxMb: Number(maxMbCfg?.valor ?? process.env.UPLOAD_MAX_SIZE_MB ?? 10),
        allowedExtensions: Array.isArray(allowedCfg) ? allowedCfg : undefined,
        blockedExtensions: Array.isArray(blockedCfg) ? blockedCfg : undefined,
        solicitudCodigo: solicitud.codigo
      };

      for (const att of attachments) {
        try {
          const b64 = String(att.content_base64 || '').replace(/^data:[^;]+;base64,/, '');
          const buffer = Buffer.from(b64, 'base64');
          const stored = await storeAttachmentBinary(
            { originalname: att.filename, mimetype: att.content_type, buffer, size: buffer.length },
            policy
          );
          const rec = await repo.addAdjunto(
            { solicitud_id: solicitud.id, novedad_id: novedad.id, ...stored },
            autor
          );
          savedAdjuntos.push(rec);
        } catch {
          // Omitir adjuntos peligrosos o corruptos sin perder la respuesta de texto
        }
      }
    }

    await runNotificationTask(async () => {
      if (solicitud.asignado_email) {
        await sendPushToEmails({
          repo,
          emails: [solicitud.asignado_email],
          title: `Respuesta por email en ${solicitud.codigo}`,
          body: `${autor.nombre}: ${cleanReply.slice(0, 120)}`,
          url: `/solicitudes/${solicitud.id}`,
          solicitudId: solicitud.id,
          novedadId: novedad.id
        });
      }
    });

    return res.status(201).json({
      ok: true,
      solicitud_codigo: solicitud.codigo,
      novedad_id: novedad.id,
      adjuntos_guardados: savedAdjuntos.length
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
module.exports.stripEmailQuotedReply = stripEmailQuotedReply;
module.exports.extractSolicitudCodigo = extractSolicitudCodigo;
