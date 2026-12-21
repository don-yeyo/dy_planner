import { useEffect, useState, useCallback } from 'react';
import { Download, Mail, Printer } from 'lucide-react';
import { plannerApi } from '../services/api';
import { useAuth } from '../config/AuthContext';
import { useDialog } from '../config/DialogContext';
import { ResponsiveTable } from '../components/ResponsiveTable';

export function InformesPage() {
  const { isSystemsTeam, activeTeam } = useAuth();
  const { showAlert } = useDialog();
  const [tab, setTab] = useState('avances');

  const today = new Date().toISOString().slice(0, 10);
  const thirtyAgo = new Date(Date.now() - 30 * 86400 * 1000).toISOString().slice(0, 10);

  const [desde, setDesde] = useState(thirtyAgo);
  const [hasta, setHasta] = useState(today);
  const [avances, setAvances] = useState(null);
  const [gerencial, setGerencial] = useState(null);

  const loadReports = useCallback(async () => {
    const teamParam = activeTeam && activeTeam !== 'todos' ? activeTeam : undefined;
    const params = { desde, hasta, ...(teamParam ? { equipo_sistemas: teamParam } : {}) };
    const [av, ger] = await Promise.all([
      plannerApi.getInformeAvances(params),
      plannerApi.getInformeGerencial(params)
    ]);
    setAvances(av);
    setGerencial(ger);
  }, [desde, hasta, activeTeam]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleExportCsv = async () => {
    const teamParam = activeTeam && activeTeam !== 'todos' ? activeTeam : undefined;
    const res = await plannerApi.exportInformeCsv({ desde, hasta, ...(teamParam ? { equipo_sistemas: teamParam } : {}) });
    const url = URL.createObjectURL(res.data);
    const link = document.createElement('a');
    link.href = url;
    link.download = `informe-avances-${desde}-a-${hasta}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleEnviar = async () => {
    try {
      const res = await plannerApi.enviarInforme({ tipo: tab, desde, hasta, enviar_teams: true });
      await showAlert({
        title: 'Informe procesado',
        message: `Destinatarios configurados: ${(res.destinatarios || []).join(', ') || 'ninguno'}.\nEstado Email: ${res.email?.status || '-'}\nEstado Teams: ${res.teams?.status || '-'}`,
        variant: 'info'
      });
    } catch (err) {
      await showAlert({ title: 'Error', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  const avanceColumns = [
    { key: 'fecha', label: 'Fecha', sortable: true },
    { key: 'solicitud_codigo', label: 'Código', sortable: true, render: (r) => <strong>{r.solicitud_codigo}</strong> },
    { key: 'solicitud_titulo', label: 'Tarea / Solicitud' },
    { key: 'autor_nombre', label: 'Autor', sortable: true },
    { key: 'horas_hombre', label: 'HH', render: (r) => `${r.horas_hombre} hs` },
    { key: 'contenido', label: 'Avance registrado' }
  ];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Informes de Avances y Gerencia</h1>
          <p className="page-subtitle">
            Reportes basados en novedades por rango de fechas, KPIs ejecutivos y despacho automático
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} className="no-print">
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleExportCsv}>
            <Download size={15} /> Exportar CSV
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.print()}>
            <Printer size={15} /> Imprimir / PDF
          </button>
          {isSystemsTeam && (
            <button type="button" className="btn btn-primary btn-sm" onClick={handleEnviar}>
              <Mail size={15} /> Enviar a Destinatarios Configurados
            </button>
          )}
        </div>
      </div>

      <div className="card no-print" style={{ marginBottom: 16 }}>
        <div className="filter-bar" style={{ marginBottom: 0 }}>
          <div className="form-field">
            <label className="form-label">Desde</label>
            <input type="date" className="form-control" value={desde} onChange={(e) => setDesde(e.target.value)} />
          </div>
          <div className="form-field">
            <label className="form-label">Hasta</label>
            <input type="date" className="form-control" value={hasta} onChange={(e) => setHasta(e.target.value)} />
          </div>
        </div>
      </div>

      <div className="tabs-bar">
        <button type="button" className={`tab-btn ${tab === 'avances' ? 'active' : ''}`} onClick={() => setTab('avances')}>
          Informe de Avances (Novedades)
        </button>
        <button type="button" className={`tab-btn ${tab === 'gerencial' ? 'active' : ''}`} onClick={() => setTab('gerencial')}>
          Informe Gerencial
        </button>
      </div>

      {tab === 'avances' && avances && (
        <div>
          <div className="kpi-grid">
            <div className="kpi-card">
              <span className="kpi-label">Novedades en rango</span>
              <span className="kpi-value">{avances.resumen.total_novedades}</span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Tareas con avance</span>
              <span className="kpi-value">{avances.resumen.total_solicitudes_con_avance}</span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Horas hombre</span>
              <span className="kpi-value">{avances.resumen.total_horas_hombre} hs</span>
            </div>
          </div>

          <div className="card">
            <ResponsiveTable data={avances.detalle} columns={avanceColumns} keyField="novedad_id" />
          </div>
        </div>
      )}

      {tab === 'gerencial' && gerencial && (
        <div>
          <div className="kpi-grid">
            <div className="kpi-card">
              <span className="kpi-label">Ingresadas período</span>
              <span className="kpi-value">{gerencial.kpis.ingresadas}</span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Resueltas</span>
              <span className="kpi-value" style={{ color: '#10b981' }}>{gerencial.kpis.resueltas}</span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Soporte / Proyectos</span>
              <span className="kpi-value">{gerencial.kpis.soporte_count} / {gerencial.kpis.proyecto_count}</span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Horas invertidas</span>
              <span className="kpi-value">{gerencial.kpis.horas_periodo} hs</span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Cumplimiento Objetivos</span>
              <span className="kpi-value">{gerencial.kpis.promedio_objetivos}%</span>
            </div>
          </div>

          <div className="grid-2">
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Demanda por Área</h3>
              {gerencial.por_area.map((a) => (
                <div key={a.area} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 10px', borderBottom: '1px solid var(--border)' }}>
                  <span>{a.area}</span>
                  <strong>{a.total} ingresadas ({a.activas} activas)</strong>
                </div>
              ))}
            </div>
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Estado de Objetivos del Equipo</h3>
              {gerencial.objetivos_equipo.map((o) => {
                const ownersLabel = (o.propietarios?.length ? o.propietarios.map((p) => p.nombre).join(', ') : o.usuario_nombre) || 'Equipo';
                return (
                  <div key={o.id} style={{ marginBottom: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem' }}>
                      <span><strong>{ownersLabel}:</strong> {o.titulo}</span>
                      <strong>{o.progreso_porcentaje}%</strong>
                    </div>
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${o.progreso_porcentaje}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
