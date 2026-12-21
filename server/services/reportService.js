'use strict';

const { sendEmail, escapeHtml } = require('./mailerService');
const { sendTeamsMessage } = require('./teamsService');

async function generateAvancesReport(repo, { desde, hasta, equipo_sistemas = null, solicitud_id = null, area_id = null, asignado_a_id = null }) {
  const rows = await repo.getAvancesReportData({ desde, hasta, equipo_sistemas, solicitud_id, area_id, asignado_a_id });

  const totalHoras = rows.reduce((acc, r) => acc + Number(r.horas_hombre || 0), 0);
  const porSolicitudMap = new Map();

  for (const row of rows) {
    if (!porSolicitudMap.has(row.solicitud_id)) {
      porSolicitudMap.set(row.solicitud_id, {
        solicitud_id: row.solicitud_id,
        codigo: row.solicitud_codigo,
        titulo: row.solicitud_titulo,
        nivel_jerarquia: row.nivel_jerarquia,
        estado_nombre: row.estado_nombre,
        area_nombre: row.area_nombre,
        asignado_nombre: row.asignado_nombre,
        total_horas: 0,
        cantidad_novedades: 0,
        novedades: []
      });
    }
    const group = porSolicitudMap.get(row.solicitud_id);
    group.total_horas = Number((group.total_horas + Number(row.horas_hombre || 0)).toFixed(1));
    group.cantidad_novedades += 1;
    group.novedades.push(row);
  }

  return {
    periodo: { desde, hasta },
    resumen: {
      total_novedades: rows.length,
      total_solicitudes_con_avance: porSolicitudMap.size,
      total_horas_hombre: Number(totalHoras.toFixed(1))
    },
    por_solicitud: Array.from(porSolicitudMap.values()),
    detalle: rows
  };
}

async function generateGerencialReport(repo, { desde, hasta, equipo_sistemas = null }) {
  const data = await repo.getGerencialReportData({ desde, hasta, equipo_sistemas });
  return {
    periodo: { desde, hasta },
    ...data
  };
}

function toCsv(rows, columns) {
  const escapeCsv = (val) => {
    const str = String(val ?? '');
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const header = columns.map((c) => escapeCsv(c.label)).join(',');
  const lines = rows.map((row) => columns.map((c) => escapeCsv(row[c.key])).join(','));
  return [header, ...lines].join('\r\n');
}

async function dispatchReport({ repo, tipo, desde, hasta, equipo_sistemas = null, solicitud_id, area_id, asignado_a_id, destinatarios, enviar_teams }) {
  const configuredEmails = await repo.getConfigValue('informes.emails_destinatarios_periodicos');
  const targets = Array.isArray(destinatarios) && destinatarios.length > 0
    ? destinatarios
    : (Array.isArray(configuredEmails) ? configuredEmails : []);

  let subject;
  let title;
  let bodyHtml;
  let teamsSummary;
  let facts;

  if (tipo === 'avances') {
    const report = await generateAvancesReport(repo, { desde, hasta, equipo_sistemas, solicitud_id, area_id, asignado_a_id });
    subject = `[DY Planner] Informe de Avances (${desde} al ${hasta})`;
    title = 'Informe de Avances de Tareas y Solicitudes';
    const itemsHtml = report.por_solicitud
      .slice(0, 20)
      .map((g) => `<li><strong>${escapeHtml(g.codigo)}</strong> - ${escapeHtml(g.titulo)} (${g.cantidad_novedades} novedades · ${g.total_horas} hs)</li>`)
      .join('');
    bodyHtml = `
      <p>Período analizado: <strong>${escapeHtml(desde)}</strong> al <strong>${escapeHtml(hasta)}</strong></p>
      <ul>
        <li>Total de novedades de avance: <strong>${report.resumen.total_novedades}</strong></li>
        <li>Solicitudes/Tareas intervenidas: <strong>${report.resumen.total_solicitudes_con_avance}</strong></li>
        <li>Horas hombre registradas: <strong>${report.resumen.total_horas_hombre} hs</strong></li>
      </ul>
      ${itemsHtml ? `<h4>Detalle por tarea</h4><ul>${itemsHtml}</ul>` : '<p>No se registraron novedades en el período seleccionado.</p>'}
    `;
    teamsSummary = `${report.resumen.total_novedades} novedades en ${report.resumen.total_solicitudes_con_avance} tareas (${report.resumen.total_horas_hombre} hs).`;
    facts = [
      { title: 'Período', value: `${desde} al ${hasta}` },
      { title: 'Novedades', value: report.resumen.total_novedades },
      { title: 'Horas', value: `${report.resumen.total_horas_hombre} hs` }
    ];
  } else {
    const report = await generateGerencialReport(repo, { desde, hasta, equipo_sistemas });
    subject = `[DY Planner] Informe Gerencial (${desde} al ${hasta})`;
    title = 'Informe Gerencial — Solicitudes y Proyectos';
    bodyHtml = `
      <p>Período ejecutivo: <strong>${escapeHtml(desde)}</strong> al <strong>${escapeHtml(hasta)}</strong></p>
      <ul>
        <li>Solicitudes ingresadas: <strong>${report.kpis.ingresadas}</strong></li>
        <li>Solicitudes resueltas: <strong>${report.kpis.resueltas}</strong></li>
        <li>Activas / En curso: <strong>${report.kpis.activas}</strong></li>
        <li>Críticas o vencidas SLA: <strong>${report.kpis.sla_vencidas}</strong></li>
        <li>Horas invertidas totales: <strong>${report.kpis.horas_periodo} hs</strong></li>
        <li>Cumplimiento promedio objetivos del equipo: <strong>${report.kpis.promedio_objetivos}%</strong></li>
      </ul>
    `;
    teamsSummary = `Ingresadas: ${report.kpis.ingresadas} | Resueltas: ${report.kpis.resueltas} | Activas: ${report.kpis.activas} | Horas: ${report.kpis.horas_periodo} hs`;
    facts = [
      { title: 'Período', value: `${desde} al ${hasta}` },
      { title: 'Ingresadas / Resueltas', value: `${report.kpis.ingresadas} / ${report.kpis.resueltas}` },
      { title: 'Objetivos', value: `${report.kpis.promedio_objetivos}%` }
    ];
  }

  const emailResult = await sendEmail({
    to: targets,
    subject,
    title,
    subtitle: `Período ${desde} al ${hasta}`,
    bodyHtml,
    ctaUrl: `${(process.env.APP_PUBLIC_URL || 'http://localhost:5173').replace(/\/+$/, '')}/informes`,
    ctaLabel: 'Abrir Informes en DY Planner',
    repo
  });

  let teamsResult = null;
  if (enviar_teams) {
    teamsResult = await sendTeamsMessage({
      title,
      subtitle: `Período ${desde} al ${hasta}`,
      facts,
      summaryText: teamsSummary,
      actionUrl: `${(process.env.APP_PUBLIC_URL || 'http://localhost:5173').replace(/\/+$/, '')}/informes`,
      repo
    });
  }

  return {
    destinatarios: targets,
    email: emailResult,
    teams: teamsResult
  };
}

module.exports = {
  generateAvancesReport,
  generateGerencialReport,
  toCsv,
  dispatchReport
};
