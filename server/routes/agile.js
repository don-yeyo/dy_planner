'use strict';

const express = require('express');
const { requireAuth, requireSystemsTeam, requireManagementViewer } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const {
  createSprintSchema,
  updateSprintSchema,
  moverKanbanSchema,
  reorderKanbanSchema,
  reorderBacklogSchema,
  createObjetivoSchema,
  updateObjetivoSchema,
  createObjetivoNovedadSchema,
  vincularObjetivoSchema
} = require('../validations/schemas');
const { getRepository } = require('../repositories');

const router = express.Router();

// --- Sprints ---
router.get('/sprints', requireAuth, async (req, res, next) => {
  try {
    const sprints = await getRepository().listSprints({
      equipo_sistemas: req.query.equipo_sistemas || null
    }, req.currentUser);
    res.json({ items: sprints });
  } catch (err) {
    next(err);
  }
});

router.post('/sprints', requireAuth, requireSystemsTeam, validateBody(createSprintSchema), async (req, res, next) => {
  try {
    const sprint = await getRepository().createSprint(req.body, req.currentUser);
    res.status(201).json({ sprint });
  } catch (err) {
    next(err);
  }
});

router.patch('/sprints/:id', requireAuth, requireSystemsTeam, validateBody(updateSprintSchema), async (req, res, next) => {
  try {
    const sprint = await getRepository().updateSprint(req.params.id, req.body, req.currentUser);
    if (!sprint) return res.status(404).json({ error: 'Sprint no encontrado.' });
    res.json({ sprint });
  } catch (err) {
    next(err);
  }
});

router.post('/sprints/:id/iniciar', requireAuth, requireSystemsTeam, async (req, res, next) => {
  try {
    const sprint = await getRepository().updateSprint(req.params.id, { estado: 'activo' }, req.currentUser);
    if (!sprint) return res.status(404).json({ error: 'Sprint no encontrado.' });
    res.json({ sprint });
  } catch (err) {
    next(err);
  }
});

router.post('/sprints/:id/cerrar', requireAuth, requireSystemsTeam, async (req, res, next) => {
  try {
    const sprint = await getRepository().updateSprint(req.params.id, { estado: 'cerrado' }, req.currentUser);
    if (!sprint) return res.status(404).json({ error: 'Sprint no encontrado.' });
    res.json({ sprint });
  } catch (err) {
    next(err);
  }
});

// --- Kanban ---
router.get('/kanban', requireAuth, requireManagementViewer, async (req, res, next) => {
  try {
    const board = await getRepository().getKanbanData({
      sprint_id: req.query.sprint_id || null,
      tipo_solicitud_id: req.query.tipo_solicitud_id || null,
      asignado_a_id: req.query.asignado_a_id || null,
      equipo_sistemas: req.query.equipo_sistemas || null,
      incluir_epicas: req.query.incluir_epicas === '1' || req.query.incluir_epicas === 'true',
      q: req.query.q || ''
    }, req.currentUser);
    res.json(board);
  } catch (err) {
    next(err);
  }
});

router.patch('/kanban/mover', requireAuth, requireSystemsTeam, validateBody(moverKanbanSchema), async (req, res, next) => {
  try {
    const updated = await getRepository().updateSolicitud(
      req.body.solicitud_id,
      { estado_id: req.body.estado_destino_id, orden_kanban: req.body.orden_kanban },
      req.currentUser
    );
    if (!updated) return res.status(404).json({ error: 'Tarjeta no encontrada.' });
    res.json({ solicitud: updated });
  } catch (err) {
    next(err);
  }
});

router.patch('/kanban/reordenar', requireAuth, requireSystemsTeam, validateBody(reorderKanbanSchema), async (req, res, next) => {
  try {
    const result = await getRepository().reorderKanbanColumn(req.body, req.currentUser);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.patch('/backlog/reordenar', requireAuth, requireSystemsTeam, validateBody(reorderBacklogSchema), async (req, res, next) => {
  try {
    const result = await getRepository().reorderBacklogGroup(req.body, req.currentUser);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// --- Objetivos ---
router.get('/objetivos', requireAuth, requireManagementViewer, async (req, res, next) => {
  try {
    const items = await getRepository().listObjetivos({
      usuario_id: req.query.usuario_id || null,
      propietario_id: req.query.propietario_id || null,
      equipo_sistemas: req.query.equipo_sistemas || null,
      anio: req.query.anio || null,
      mes: req.query.mes || null,
      estado: req.query.estado || null,
      estado_cierre: req.query.estado_cierre || null,
      q: req.query.q || ''
    }, req.currentUser);
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.post('/objetivos', requireAuth, requireSystemsTeam, validateBody(createObjetivoSchema), async (req, res, next) => {
  try {
    const objetivo = await getRepository().createObjetivo(req.body, req.currentUser);
    res.status(201).json({ objetivo });
  } catch (err) {
    next(err);
  }
});

router.patch('/objetivos/:id', requireAuth, requireSystemsTeam, validateBody(updateObjetivoSchema), async (req, res, next) => {
  try {
    const objetivo = await getRepository().updateObjetivo(req.params.id, req.body, req.currentUser);
    if (!objetivo) return res.status(404).json({ error: 'Objetivo no encontrado.' });
    res.json({ objetivo });
  } catch (err) {
    next(err);
  }
});

router.post('/objetivos/:id/novedades', requireAuth, requireSystemsTeam, validateBody(createObjetivoNovedadSchema), async (req, res, next) => {
  try {
    const result = await getRepository().addObjetivoNovedad(req.params.id, req.body, req.currentUser);
    if (!result) return res.status(404).json({ error: 'Objetivo no encontrado.' });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

router.delete('/objetivos/:id', requireAuth, requireSystemsTeam, async (req, res, next) => {
  try {
    const ok = await getRepository().deleteObjetivo(req.params.id, req.currentUser);
    if (!ok) return res.status(404).json({ error: 'Objetivo no encontrado.' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/objetivos/:id/vincular', requireAuth, requireSystemsTeam, validateBody(vincularObjetivoSchema), async (req, res, next) => {
  try {
    const ok = await getRepository().linkSolicitudToObjetivo(req.params.id, req.body.solicitud_id);
    if (!ok) return res.status(404).json({ error: 'Objetivo o solicitud no encontrada.' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/objetivos/:id/vincular/:solicitudId', requireAuth, requireSystemsTeam, async (req, res, next) => {
  try {
    await getRepository().unlinkSolicitudFromObjetivo(req.params.id, req.params.solicitudId);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
