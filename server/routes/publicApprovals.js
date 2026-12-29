'use strict';

const express = require('express');
const { validateBody } = require('../middleware/validate');
const { emailApprovalRespondSchema } = require('../validations/schemas');
const { getRepository } = require('../repositories');
const { runNotificationTask } = require('../utils/notificationRunner');
const { notifyOnAutorizadorDecision } = require('../services/notificationOrchestrator');
const { readAttachmentBinary } = require('../services/attachmentService');

const router = express.Router();

// Endpoint público de SOLO LECTURA: verifica un enlace firmado sin ejecutar la acción
router.get('/verificar', async (req, res, next) => {
  try {
    const token = String(req.query.token || '').trim();
    if (!token || token.length < 16) {
      return res.status(400).json({ error: 'Enlace de autorización inválido.' });
    }
    const repo = getRepository();
    const info = await repo.getAutorizadorByToken(token);
    if (!info) {
      return res.status(404).json({ error: 'El enlace de autorización no existe o fue reemplazado.' });
    }
    return res.json({
      valido: !info.expirado && !info.usado && info.solicitud.estado_aprobacion === 'pendiente',
      expirado: Boolean(info.expirado),
      usado: Boolean(info.usado),
      estado_autorizador: info.autorizador.estado,
      autorizador: {
        nombre: info.autorizador.nombre,
        email: info.autorizador.email
      },
      solicitud: {
        id: info.solicitud.id,
        codigo: info.solicitud.codigo,
        titulo: info.solicitud.titulo,
        descripcion: info.solicitud.descripcion,
        solicitante_nombre: info.solicitud.solicitante_nombre,
        area_nombre: info.solicitud.area_nombre,
        prioridad_usuario: info.solicitud.prioridad_usuario,
        estado_aprobacion: info.solicitud.estado_aprobacion,
        modo_aprobacion: info.solicitud.modo_aprobacion || 'cualquiera',
        creado_en: info.solicitud.creado_en
      }
    });
  } catch (err) {
    return next(err);
  }
});

// Confirma la aprobación o el rechazo (motivo obligatorio en rechazo)
router.post('/responder', validateBody(emailApprovalRespondSchema), async (req, res, next) => {
  try {
    const repo = getRepository();
    const { token, accion, comentario } = req.body;
    const approved = accion === 'aprobar';

    const result = await repo.respondAutorizadorDecision({
      token,
      approved,
      comentario: comentario.trim()
    });
    if (!result) {
      return res.status(404).json({ error: 'El enlace de autorización no existe o fue reemplazado.' });
    }

    await runNotificationTask(() =>
      notifyOnAutorizadorDecision({
        repo,
        solicitud: result.solicitud,
        autorizadorNombre: result.autorizador.nombre || result.autorizador.email,
        approved,
        comentario: comentario.trim()
      })
    );

    return res.json({
      ok: true,
      accion,
      estado_autorizador: result.autorizador.estado,
      estado_aprobacion_solicitud: result.solicitud.estado_aprobacion,
      solicitud: {
        id: result.solicitud.id,
        codigo: result.solicitud.codigo,
        titulo: result.solicitud.titulo,
        estado_nombre: result.solicitud.estado_nombre,
        estado_aprobacion: result.solicitud.estado_aprobacion
      }
    });
  } catch (err) {
    return next(err);
  }
});

// Endpoint público acotado para mostrar capturas inline dentro de la vista de aprobación por email
router.get('/adjunto/:adjuntoId', async (req, res, next) => {
  try {
    const token = String(req.query.token || '').trim();
    if (!token || token.length < 16) {
      return res.status(400).json({ error: 'Token de autorización inválido.' });
    }
    const repo = getRepository();
    const info = await repo.getAutorizadorByToken(token);
    if (!info) {
      return res.status(404).json({ error: 'El enlace de autorización no existe o fue reemplazado.' });
    }
    const adj = await repo.getAdjuntoById(req.params.adjuntoId);
    if (!adj) {
      return res.status(404).json({ error: 'Imagen no encontrada.' });
    }
    if (Number(adj.solicitud_id) !== Number(info.solicitud.id)) {
      return res.status(403).json({ error: 'No tenés permiso para ver este adjunto.' });
    }
    if (!String(adj.mime_type || '').startsWith('image/')) {
      return res.status(403).json({ error: 'Solo se permite previsualizar imágenes mediante este enlace.' });
    }
    const buffer = await readAttachmentBinary(adj);
    if (!buffer) {
      return res.status(404).json({ error: 'Contenido de la imagen no disponible.' });
    }
    res.setHeader('Content-Type', adj.mime_type);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.send(buffer);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
