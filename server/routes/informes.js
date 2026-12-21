'use strict';

const express = require('express');
const { requireAuth, requireSystemsTeam, requireManagementViewer, resolveEffectiveTeam } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { enviarInformeSchema } = require('../validations/schemas');
const { getRepository } = require('../repositories');
const {
  generateAvancesReport,
  generateGerencialReport,
  toCsv,
  dispatchReport
} = require('../services/reportService');

const router = express.Router();

function defaultDateRange() {
  const hoy = new Date();
  const hace30 = new Date(Date.now() - 30 * 86400 * 1000);
  return {
    desde: hace30.toISOString().slice(0, 10),
    hasta: hoy.toISOString().slice(0, 10)
  };
}

router.get('/avances', requireAuth, requireManagementViewer, async (req, res, next) => {
  try {
    const def = defaultDateRange();
    const desde = req.query.desde || def.desde;
    const hasta = req.query.hasta || def.hasta;
    const equipo_sistemas = resolveEffectiveTeam(req.currentUser, req.query.equipo_sistemas);
    const report = await generateAvancesReport(getRepository(), {
      desde,
      hasta,
      equipo_sistemas,
      solicitud_id: req.query.solicitud_id || null,
      area_id: req.query.area_id || null,
      asignado_a_id: req.query.asignado_a_id || null
    });
    res.json(report);
  } catch (err) {
    next(err);
  }
});

router.get('/gerencial', requireAuth, requireManagementViewer, async (req, res, next) => {
  try {
    const def = defaultDateRange();
    const desde = req.query.desde || def.desde;
    const hasta = req.query.hasta || def.hasta;
    const equipo_sistemas = resolveEffectiveTeam(req.currentUser, req.query.equipo_sistemas);
    const report = await generateGerencialReport(getRepository(), { desde, hasta, equipo_sistemas });
    res.json(report);
  } catch (err) {
    next(err);
  }
});

router.get('/export-csv', requireAuth, requireManagementViewer, async (req, res, next) => {
  try {
    const def = defaultDateRange();
    const desde = req.query.desde || def.desde;
    const hasta = req.query.hasta || def.hasta;
    const equipo_sistemas = resolveEffectiveTeam(req.currentUser, req.query.equipo_sistemas);
    const report = await generateAvancesReport(getRepository(), {
      desde,
      hasta,
      equipo_sistemas,
      solicitud_id: req.query.solicitud_id || null,
      area_id: req.query.area_id || null,
      asignado_a_id: req.query.asignado_a_id || null
    });

    const csv = toCsv(report.detalle, [
      { key: 'fecha', label: 'Fecha' },
      { key: 'solicitud_codigo', label: 'Código' },
      { key: 'solicitud_titulo', label: 'Título' },
      { key: 'estado_nombre', label: 'Estado' },
      { key: 'area_nombre', label: 'Área' },
      { key: 'asignado_nombre', label: 'Asignado' },
      { key: 'autor_nombre', label: 'Autor Novedad' },
      { key: 'tipo_novedad', label: 'Tipo Novedad' },
      { key: 'horas_hombre', label: 'Horas' },
      { key: 'contenido', label: 'Detalle' }
    ]);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="informe-avances-${desde}-a-${hasta}.csv"`);
    res.send(`\uFEFF${csv}`);
  } catch (err) {
    next(err);
  }
});

router.post('/enviar', requireAuth, requireSystemsTeam, validateBody(enviarInformeSchema), async (req, res, next) => {
  try {
    const result = await dispatchReport({
      repo: getRepository(),
      ...req.body
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
