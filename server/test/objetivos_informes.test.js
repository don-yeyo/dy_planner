'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { MemoryRepository } = require('../repositories/memoryRepository');
const { generateAvancesReport, generateGerencialReport } = require('../services/reportService');

test('Objetivos mensuales vinculados a épicas/tareas e informes por rango de fechas', async () => {
  const repo = new MemoryRepository();
  const gabriel = await repo.findUserByEmail('gabriel@donyeyo.com.ar');
  const actorGabriel = { ...gabriel, es_equipo_sistemas: true };

  // Objetivos de Enero 2027 para Gabriel
  const objsEnero2027 = await repo.listObjetivos({ usuario_id: gabriel.id, anio: 2027, mes: 1 });
  assert.ok(objsEnero2027.length >= 2);

  // Crear nuevo objetivo y vincular una solicitud
  const nuevoObj = await repo.createObjetivo({
    usuario_id: gabriel.id,
    anio: 2027,
    mes: 1,
    titulo: 'Reducir incidentes recurrentes de etiquetas',
    peso_porcentaje: 25
  }, actorGabriel);

  await repo.linkSolicitudToObjetivo(nuevoObj.id, 3);
  const reloaded = (await repo.listObjetivos({ usuario_id: gabriel.id, anio: 2027, mes: 1 }))
    .find((o) => o.id === nuevoObj.id);
  assert.ok(reloaded.vinculadas.some((v) => v.id === 3));

  // Informes en rango de fechas incluyendo hoy
  const hoy = new Date().toISOString().slice(0, 10);
  const haceUnDia = new Date(Date.now() - 86400 * 1000).toISOString().slice(0, 10);

  const avances = await generateAvancesReport(repo, { desde: haceUnDia, hasta: hoy });
  assert.ok(avances.resumen.total_novedades >= 1);
  assert.ok(avances.resumen.total_horas_hombre > 0);

  const gerencial = await generateGerencialReport(repo, { desde: haceUnDia, hasta: hoy });
  assert.ok(gerencial.kpis.ingresadas >= 1);
  assert.ok(Array.isArray(gerencial.por_area));
});
