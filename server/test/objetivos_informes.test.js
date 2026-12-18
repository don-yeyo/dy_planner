'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { MemoryRepository } = require('../repositories/memoryRepository');
const { generateAvancesReport, generateGerencialReport } = require('../services/reportService');
const { getObjetivoEstados } = require('../config/objetivos');

test('Objetivos continuos con múltiples propietarios, novedades, estados configurables, finalización e informes', async () => {
  const repo = new MemoryRepository();
  const gabriel = await repo.findUserByEmail('gabriel@donyeyo.com.ar');
  const martin = await repo.findUserByEmail('dev@donyeyo.com.ar');
  const actorGabriel = { ...gabriel, es_equipo_sistemas: true };

  // Estados configurables por env var
  const estados = getObjetivoEstados();
  assert.ok(estados.includes('Standby'));
  assert.ok(estados.includes('Completado'));

  // Filtrado por no finalizados al mes/año (2027-01 incluye objetivos continuos iniciados en 2026-12 sin fecha_fin)
  const objsEnero2027 = await repo.listObjetivos({
    propietario_id: gabriel.id,
    anio: 2027,
    mes: 1,
    estado_cierre: 'no_finalizados'
  });
  assert.ok(objsEnero2027.length >= 2);
  assert.ok(objsEnero2027.some((o) => o.propietarios.length >= 2));

  // Crear nuevo objetivo con múltiples propietarios y fecha_inicio editable
  const nuevoObj = await repo.createObjetivo({
    propietarios_ids: [gabriel.id, martin.id],
    fecha_inicio: '2026-12-10',
    titulo: 'Reducir incidentes recurrentes de etiquetas',
    peso_porcentaje: 25,
    estado: 'Standby'
  }, actorGabriel);

  assert.equal(nuevoObj.propietarios.length, 2);
  assert.equal(nuevoObj.estado, 'Standby');
  assert.equal(nuevoObj.fecha_inicio, '2026-12-10');

  // Editar título, fecha de inicio y agregar log de novedades
  const editado = await repo.updateObjetivo(nuevoObj.id, {
    titulo: 'Reducir incidentes de etiquetas en Línea 2',
    fecha_inicio: '2026-12-12',
    estado: 'En Progreso'
  }, actorGabriel);
  assert.equal(editado.titulo, 'Reducir incidentes de etiquetas en Línea 2');
  assert.equal(editado.fecha_inicio, '2026-12-12');

  const { objetivo: conNovedad } = await repo.addObjetivoNovedad(nuevoObj.id, {
    contenido: 'Reemplazado sensor de gap en impresora Zebra.',
    progreso_porcentaje: 60
  }, actorGabriel);
  assert.equal(conNovedad.novedades.length, 1);
  assert.equal(conNovedad.progreso_porcentaje, 60);

  // Vincular solicitud y luego finalizar en 2026-12-18
  await repo.linkSolicitudToObjetivo(nuevoObj.id, 3);
  const finalizado = await repo.updateObjetivo(nuevoObj.id, {
    fecha_fin: '2026-12-18',
    estado: 'Completado',
    progreso_porcentaje: 100
  }, actorGabriel);
  assert.equal(finalizado.fecha_fin, '2026-12-18');
  assert.ok(finalizado.vinculadas.some((v) => v.id === 3));

  // Al consultar no_finalizados al 2026-12, el finalizado en 2026-12-18 ya no aparece; sí aparece en finalizados
  const activosDic = await repo.listObjetivos({ anio: 2026, mes: 12, estado_cierre: 'no_finalizados' });
  assert.equal(activosDic.some((o) => o.id === nuevoObj.id), false);

  const cerradosDic = await repo.listObjetivos({ anio: 2026, mes: 12, estado_cierre: 'finalizados' });
  assert.equal(cerradosDic.some((o) => o.id === nuevoObj.id), true);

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
