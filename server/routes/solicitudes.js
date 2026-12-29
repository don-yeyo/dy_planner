'use strict';

const express = require('express');
const { requireAuth, requireSystemsTeam } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const {
  createSolicitudSchema,
  updateSolicitudSchema,
  aprobacionSchema,
  reabrirSolicitudSchema,
  setAutorizadoresSchema,
  aprobarSistemasSchema,
  deleteSolicitudSchema,
  clonarSchema,
  createRelacionSchema,
  createNovedadSchema,
  updateNovedadSchema,
  createChecklistItemSchema,
  updateChecklistItemSchema
} = require('../validations/schemas');
const { getRepository } = require('../repositories');
const {
  notifyOnSolicitudCreated,
  notifyOnRespuestaNovedad,
  notifyOnSolicitudUpdated,
  notifyOnAutorizadoresAssigned,
  notifyOnSolicitudReopened
} = require('../services/notificationOrchestrator');
const { storeAttachmentBinary, readAttachmentBinary } = require('../services/attachmentService');
const { runNotificationTask } = require('../utils/notificationRunner');
const multer = require('multer');

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: Number(process.env.UPLOAD_MAX_SIZE_MB || 10) * 1024 * 1024,
    files: 10
  }
});

const uploadChunk = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 4 * 1024 * 1024,
    files: 1
  }
});

const UPLOAD_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

async function buildAttachmentPolicy(repo, solicitud) {
  const allowedExt = await repo.getConfigValue('adjuntos.extensiones_permitidas');
  const forbiddenExt = await repo.getConfigValue('adjuntos.extensiones_bloqueadas');
  const maxMbObj = await repo.getConfigValue('adjuntos.tamano_max_mb');
  return {
    allowedExtensions: Array.isArray(allowedExt) ? allowedExt : undefined,
    forbiddenExtensions: Array.isArray(forbiddenExt) ? forbiddenExt : undefined,
    maxSizeMb: maxMbObj?.valor || undefined,
    solicitudCodigo: solicitud.codigo
  };
}

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const repo = getRepository();
    const items = await repo.listSolicitudes(req.query, req.currentUser);
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireAuth, validateBody(createSolicitudSchema), async (req, res, next) => {
  try {
    const repo = getRepository();
    const { solicitud, notificadores } = await repo.createSolicitud(req.body, req.currentUser);
    const notificaciones = await runNotificationTask(() => notifyOnSolicitudCreated({ repo, solicitud, notificadores }));
    res.status(201).json({ solicitud, notificaciones });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const repo = getRepository();
    const item = await repo.getSolicitudById(req.params.id, req.currentUser);
    if (!item) return res.status(404).json({ error: 'Solicitud no encontrada.' });
    res.json({ solicitud: item });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', requireAuth, validateBody(updateSolicitudSchema), async (req, res, next) => {
  try {
    const repo = getRepository();
    const existing = await repo.getSolicitudById(req.params.id, req.currentUser);
    if (!existing) return res.status(404).json({ error: 'Solicitud no encontrada.' });

    if (!req.currentUser.es_equipo_sistemas && existing.solicitante_id !== req.currentUser.id) {
      return res.status(403).json({ error: 'Solo el equipo responsable o el solicitante pueden editar la solicitud.' });
    }

    const updated = await repo.updateSolicitud(req.params.id, req.body, req.currentUser);
    const notificaciones = await runNotificationTask(() =>
      notifyOnSolicitudUpdated({
        repo,
        before: existing,
        after: updated,
        autor: req.currentUser
      })
    );
    res.json({ solicitud: updated, notificaciones });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/aprobar', requireAuth, validateBody(aprobacionSchema), async (req, res, next) => {
  try {
    const repo = getRepository();
    const existing = await repo.getSolicitudById(req.params.id, req.currentUser);
    if (!existing) return res.status(404).json({ error: 'Solicitud no encontrada.' });
    const updated = await repo.approveSolicitud(req.params.id, true, req.body.comentario, req.currentUser);
    res.json({ solicitud: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/rechazar', requireAuth, validateBody(aprobacionSchema), async (req, res, next) => {
  try {
    const repo = getRepository();
    const existing = await repo.getSolicitudById(req.params.id, req.currentUser);
    if (!existing) return res.status(404).json({ error: 'Solicitud no encontrada.' });
    const updated = await repo.approveSolicitud(req.params.id, false, req.body.comentario, req.currentUser);
    res.json({ solicitud: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/reabrir', requireAuth, requireSystemsTeam, validateBody(reabrirSolicitudSchema), async (req, res, next) => {
  try {
    const repo = getRepository();
    const existing = await repo.getSolicitudById(req.params.id, req.currentUser);
    if (!existing) return res.status(404).json({ error: 'Solicitud no encontrada.' });
    const result = await repo.reabrirSolicitud(req.params.id, req.body, req.currentUser);
    if (!result) return res.status(404).json({ error: 'Solicitud no encontrada.' });

    const notificaciones = await runNotificationTask(async () => {
      const notifAut = result.autorizadoresConToken?.length > 0
        ? await notifyOnAutorizadoresAssigned({
            repo,
            solicitud: result.solicitud,
            autorizadoresConToken: result.autorizadoresConToken,
            asignadoPor: req.currentUser
          })
        : null;
      const notifReopen = await notifyOnSolicitudReopened({
        repo,
        solicitud: result.solicitud,
        autor: req.currentUser,
        comentario: req.body.comentario || '',
        solicitarNuevaAprobacion: Boolean(req.body.solicitar_nueva_aprobacion && result.autorizadoresConToken?.length > 0)
      });
      return { reopen: notifReopen, autorizadores: notifAut };
    });

    res.json({ solicitud: result.solicitud, notificaciones });
  } catch (err) {
    next(err);
  }
});

router.put('/:id/autorizadores', requireAuth, requireSystemsTeam, validateBody(setAutorizadoresSchema), async (req, res, next) => {
  try {
    const repo = getRepository();
    const existing = await repo.getSolicitudById(req.params.id, req.currentUser);
    if (!existing) return res.status(404).json({ error: 'Solicitud no encontrada.' });
    const result = await repo.setSolicitudAutorizadores(req.params.id, req.body, req.currentUser);
    const notificaciones = result.autorizadoresConToken.length > 0
      ? await runNotificationTask(() =>
          notifyOnAutorizadoresAssigned({
            repo,
            solicitud: result.solicitud,
            autorizadoresConToken: result.autorizadoresConToken,
            asignadoPor: req.currentUser
          })
        )
      : { notified: false };
    res.json({ solicitud: result.solicitud, notificaciones });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/aprobar-sistemas', requireAuth, requireSystemsTeam, validateBody(aprobarSistemasSchema), async (req, res, next) => {
  try {
    const repo = getRepository();
    const existing = await repo.getSolicitudById(req.params.id, req.currentUser);
    if (!existing) return res.status(404).json({ error: 'Solicitud no encontrada.' });
    const updated = await repo.approveSolicitudBySystems(req.params.id, req.body, req.currentUser);
    const notificaciones = await runNotificationTask(() =>
      notifyOnSolicitudUpdated({
        repo,
        before: existing,
        after: updated,
        autor: req.currentUser
      })
    );
    res.json({ solicitud: updated, notificaciones });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/delete-info', requireAuth, requireSystemsTeam, async (req, res, next) => {
  try {
    const info = await getRepository().getSolicitudDeleteInfo(req.params.id, req.currentUser);
    if (!info) return res.status(404).json({ error: 'Ítem no encontrado.' });
    res.json(info);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireAuth, requireSystemsTeam, async (req, res, next) => {
  try {
    const parsed = deleteSolicitudSchema.safeParse(req.body || {});
    const confirmSubtareas = Boolean(
      parsed.success ? parsed.data.confirm_subtareas : (req.query.confirm_subtareas === '1' || req.query.confirm_subtareas === 'true')
    );
    const result = await getRepository().deleteSolicitud(
      req.params.id,
      { confirm_subtareas: confirmSubtareas || req.query.confirm_subtareas === '1' || req.query.confirm_subtareas === 'true' },
      req.currentUser
    );
    if (!result) return res.status(404).json({ error: 'Ítem no encontrado.' });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/clonar', requireAuth, validateBody(clonarSchema), async (req, res, next) => {
  try {
    const repo = getRepository();
    const cloned = await repo.cloneSolicitud(req.params.id, req.body, req.currentUser);
    if (!cloned) return res.status(404).json({ error: 'Solicitud original no encontrada.' });
    res.status(201).json({ solicitud: cloned });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/relaciones', requireAuth, requireSystemsTeam, validateBody(createRelacionSchema), async (req, res, next) => {
  try {
    const repo = getRepository();
    const relacion = await repo.addRelacion(req.params.id, req.body.solicitud_destino_id, req.body.tipo_relacion, req.currentUser);
    res.status(201).json({ relacion });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id/relaciones/:relId', requireAuth, requireSystemsTeam, async (req, res, next) => {
  try {
    const repo = getRepository();
    const deleted = await repo.deleteRelacion(req.params.relId);
    if (!deleted) return res.status(404).json({ error: 'Relación no encontrada.' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Checklist rápido independiente de las subtareas completas
router.post('/:id/checklist', requireAuth, requireSystemsTeam, validateBody(createChecklistItemSchema), async (req, res, next) => {
  try {
    const repo = getRepository();
    const item = await repo.addChecklistItem(req.params.id, req.body, req.currentUser);
    if (!item) return res.status(404).json({ error: 'Tarea o subtarea no encontrada.' });
    res.status(201).json({ item });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/checklist/:itemId', requireAuth, requireSystemsTeam, validateBody(updateChecklistItemSchema), async (req, res, next) => {
  try {
    const repo = getRepository();
    const item = await repo.updateChecklistItem(req.params.id, req.params.itemId, req.body, req.currentUser);
    if (!item) return res.status(404).json({ error: 'Ítem de checklist no encontrado.' });
    res.json({ item });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id/checklist/:itemId', requireAuth, requireSystemsTeam, async (req, res, next) => {
  try {
    const repo = getRepository();
    const ok = await repo.deleteChecklistItem(req.params.id, req.params.itemId, req.currentUser);
    if (!ok) return res.status(404).json({ error: 'Ítem de checklist no encontrado.' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/novedades', requireAuth, validateBody(createNovedadSchema), async (req, res, next) => {
  try {
    const repo = getRepository();
    const solicitud = await repo.getSolicitudById(req.params.id, req.currentUser);
    if (!solicitud) return res.status(404).json({ error: 'Solicitud no encontrada.' });

    if (req.body.tipo_novedad === 'respuesta_sistemas' && !req.currentUser.es_equipo_sistemas) {
      return res.status(403).json({ error: 'Solo el equipo responsable puede registrar respuestas oficiales del área.' });
    }

    const novedad = await repo.addNovedad(req.params.id, req.body, req.currentUser);
    const notifResult = await runNotificationTask(async () => {
      const resNotif = await notifyOnRespuestaNovedad({
        repo,
        solicitud,
        novedad,
        autor: req.currentUser,
        destinatariosExternos: req.body.destinatarios_externos || []
      });
      if (resNotif?.email?.sent || resNotif?.teams?.sent) {
        await repo.markNovedadNotification(novedad.id, {
          emailSent: Boolean(resNotif.email?.sent),
          teamsSent: Boolean(resNotif.teams?.sent)
        });
      }
      return resNotif;
    });

    res.status(201).json({ novedad, notificaciones: notifResult });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/novedades/:novedadId', requireAuth, validateBody(updateNovedadSchema), async (req, res, next) => {
  try {
    const repo = getRepository();
    const solicitud = await repo.getSolicitudById(req.params.id, req.currentUser);
    if (!solicitud) return res.status(404).json({ error: 'Solicitud no encontrada.' });
    const updated = await repo.updateNovedad(req.params.id, req.params.novedadId, req.body, req.currentUser);
    if (!updated) return res.status(404).json({ error: 'Comentario no encontrado.' });
    res.json({ novedad: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/adjuntos', requireAuth, upload.array('files', 10), async (req, res, next) => {
  try {
    const repo = getRepository();
    const solicitud = await repo.getSolicitudById(req.params.id, req.currentUser);
    if (!solicitud) return res.status(404).json({ error: 'Solicitud no encontrada.' });

    const files = Array.isArray(req.files) ? req.files : [];
    if (files.length === 0) {
      return res.status(400).json({ error: 'No se recibieron archivos para adjuntar.' });
    }

    const policy = await buildAttachmentPolicy(repo, solicitud);

    const novedadId = req.body?.novedad_id ? Number(req.body.novedad_id) : null;
    const esInline = req.body?.es_inline === '1' || req.body?.es_inline === 'true' || req.body?.es_inline === true;
    const saved = [];
    for (const file of files) {
      const stored = await storeAttachmentBinary(file, policy);
      const record = await repo.addAdjunto({
        solicitud_id: solicitud.id,
        novedad_id: novedadId,
        es_inline: esInline,
        ...stored
      }, req.currentUser);
      saved.push(record);
    }

    res.status(201).json({ adjuntos: saved });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/adjuntos/chunk', requireAuth, uploadChunk.single('chunk'), async (req, res, next) => {
  try {
    const repo = getRepository();
    const solicitud = await repo.getSolicitudById(req.params.id, req.currentUser);
    if (!solicitud) return res.status(404).json({ error: 'Solicitud no encontrada.' });

    const uploadId = String(req.body?.upload_id || '').trim();
    const chunkIndex = Number(req.body?.chunk_index);
    const totalChunks = Number(req.body?.total_chunks);

    if (!UPLOAD_ID_REGEX.test(uploadId)) {
      return res.status(400).json({ error: 'Identificador de carga inválido.' });
    }
    if (!Number.isInteger(totalChunks) || totalChunks < 1 || totalChunks > 20) {
      return res.status(400).json({ error: 'Cantidad total de bloques inválida (1 a 20).' });
    }
    if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= totalChunks) {
      return res.status(400).json({ error: 'Índice de bloque inválido.' });
    }
    if (!req.file?.buffer || req.file.buffer.length === 0) {
      return res.status(400).json({ error: 'No se recibió contenido para el bloque.' });
    }

    await repo.saveUploadChunk({
      upload_id: uploadId,
      solicitud_id: solicitud.id,
      usuario_id: req.currentUser.id,
      chunk_index: chunkIndex,
      total_chunks: totalChunks,
      buffer: req.file.buffer
    });

    return res.json({ ok: true, upload_id: uploadId, chunk_index: chunkIndex, total_chunks: totalChunks });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/adjuntos/complete', requireAuth, async (req, res, next) => {
  const uploadId = String(req.body?.upload_id || '').trim();
  const repo = getRepository();
  let shouldCleanup = false;
  try {
    const solicitud = await repo.getSolicitudById(req.params.id, req.currentUser);
    if (!solicitud) return res.status(404).json({ error: 'Solicitud no encontrada.' });

    const filename = String(req.body?.filename || '').trim();
    const mimeType = String(req.body?.mime_type || 'application/octet-stream').trim();
    const totalChunks = Number(req.body?.total_chunks);

    if (!UPLOAD_ID_REGEX.test(uploadId)) {
      return res.status(400).json({ error: 'Identificador de carga inválido.' });
    }
    shouldCleanup = true;
    if (!filename) {
      return res.status(400).json({ error: 'Nombre de archivo requerido.' });
    }
    if (!Number.isInteger(totalChunks) || totalChunks < 1 || totalChunks > 20) {
      return res.status(400).json({ error: 'Cantidad total de bloques inválida (1 a 20).' });
    }

    const chunks = await repo.getUploadChunks({
      upload_id: uploadId,
      solicitud_id: solicitud.id,
      usuario_id: req.currentUser.id
    });
    if (chunks.length !== totalChunks || chunks.some((c, idx) => Number(c.chunk_index) !== idx)) {
      return res.status(400).json({ error: 'La carga por bloques está incompleta. Volvé a intentar subir el archivo.' });
    }

    const fullBuffer = Buffer.concat(
      chunks.map((c) => (Buffer.isBuffer(c.contenido) ? c.contenido : Buffer.from(c.contenido)))
    );

    const policy = await buildAttachmentPolicy(repo, solicitud);
    const stored = await storeAttachmentBinary(
      { originalname: filename, mimetype: mimeType, buffer: fullBuffer },
      policy
    );

    const novedadId = req.body?.novedad_id ? Number(req.body.novedad_id) : null;
    const esInline = req.body?.es_inline === '1' || req.body?.es_inline === 'true' || req.body?.es_inline === true;
    const record = await repo.addAdjunto({
      solicitud_id: solicitud.id,
      novedad_id: novedadId,
      es_inline: esInline,
      ...stored
    }, req.currentUser);

    return res.status(201).json({ adjuntos: [record] });
  } catch (err) {
    return next(err);
  } finally {
    if (shouldCleanup && UPLOAD_ID_REGEX.test(uploadId)) {
      await repo.deleteUploadChunks(uploadId).catch(() => {});
    }
  }
});

router.get('/adjuntos/:adjuntoId/download', requireAuth, async (req, res, next) => {
  try {
    const repo = getRepository();
    const adj = await repo.getAdjuntoById(req.params.adjuntoId);
    if (!adj) return res.status(404).json({ error: 'Adjunto no encontrado.' });

    // Verifica permiso sobre la solicitud padre
    await repo.getSolicitudById(adj.solicitud_id, req.currentUser);
    const buffer = await readAttachmentBinary(adj);
    if (!buffer) return res.status(404).json({ error: 'Contenido del archivo no disponible.' });

    res.setHeader('Content-Type', adj.mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(adj.nombre_original)}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buffer);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
