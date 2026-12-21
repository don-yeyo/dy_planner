import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PlusCircle, Columns3, CheckCircle2, AlertTriangle, Clock } from 'lucide-react';
import { plannerApi } from '../services/api';
import { useAuth } from '../config/AuthContext';
import { EstadoBadge, PriorityBadge, NivelBadge } from '../components/Badges';
import { EstadoPieChart } from '../components/EstadoPieChart';
import { formatHumanDate } from '../utils/dates';

function computeRangeDates(preset) {
  const now = new Date();
  const hasta = now.toISOString().slice(0, 10);
  const start = new Date(now.getTime());
  if (preset === '1w') start.setDate(start.getDate() - 7);
  else if (preset === '1m') start.setMonth(start.getMonth() - 1);
  else if (preset === '3m') start.setMonth(start.getMonth() - 3);
  else if (preset === '6m') start.setMonth(start.getMonth() - 6);
  else start.setFullYear(start.getFullYear() - 1);
  return { desde: start.toISOString().slice(0, 10), hasta };
}

export function DashboardPage() {
  const { user, canViewManagement, activeTeam } = useAuth();
  const navigate = useNavigate();
  const defaultRange = useMemo(() => computeRangeDates('1y'), []);
  const [rangePreset, setRangePreset] = useState('1y');
  const [customDesde, setCustomDesde] = useState(defaultRange.desde);
  const [customHasta, setCustomHasta] = useState(defaultRange.hasta);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const effectiveRange = useMemo(() => {
    if (rangePreset === 'custom') return { desde: customDesde, hasta: customHasta };
    return computeRangeDates(rangePreset);
  }, [rangePreset, customDesde, customHasta]);

  useEffect(() => {
    if (!effectiveRange.desde || !effectiveRange.hasta) return;
    let active = true;
    setLoading((prev) => (data ? prev : true));
    const params = {
      desde: effectiveRange.desde,
      hasta: effectiveRange.hasta,
      ...(activeTeam && activeTeam !== 'todos' ? { equipo_sistemas: activeTeam } : {})
    };
    plannerApi.getDashboard(params)
      .then((res) => { if (active) setData(res); })
      .catch(() => { if (active) setData(null); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTeam, effectiveRange.desde, effectiveRange.hasta]);

  if (loading && !data) return <div className="card">Cargando tablero de inicio...</div>;
  if (!data) return <div className="card">No se pudo cargar el dashboard.</div>;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Hola, {user?.nombre}</h1>
          <p className="page-subtitle">
            Resumen de solicitudes del {formatHumanDate(effectiveRange.desde)} al {formatHumanDate(effectiveRange.hasta)}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            className="form-control"
            style={{ width: 'auto', minWidth: 165 }}
            aria-label="Rango de fechas del Dashboard"
            data-testid="dashboard-range-select"
            value={rangePreset}
            onChange={(e) => {
              const next = e.target.value;
              setRangePreset(next);
              if (next !== 'custom') {
                const computed = computeRangeDates(next);
                setCustomDesde(computed.desde);
                setCustomHasta(computed.hasta);
              }
            }}
          >
            <option value="1w">Última semana</option>
            <option value="1m">Último mes</option>
            <option value="3m">Último trimestre</option>
            <option value="6m">Último semestre</option>
            <option value="1y">Último año</option>
            <option value="custom">Fechas específicas</option>
          </select>
          {rangePreset === 'custom' && (
            <>
              <input
                type="date"
                className="form-control"
                style={{ width: 'auto' }}
                aria-label="Fecha desde"
                value={customDesde}
                onChange={(e) => setCustomDesde(e.target.value)}
              />
              <input
                type="date"
                className="form-control"
                style={{ width: 'auto' }}
                aria-label="Fecha hasta"
                value={customHasta}
                onChange={(e) => setCustomHasta(e.target.value)}
              />
            </>
          )}
          <Link to="/nueva-solicitud" className="btn btn-primary">
            <PlusCircle size={17} /> Nueva Solicitud
          </Link>
          {canViewManagement && (
            <Link to="/kanban" className="btn btn-secondary">
              <Columns3 size={17} /> Ir al Kanban
            </Link>
          )}
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">Solicitudes visibles</span>
          <span className="kpi-value">{data.kpis.total_visibles}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Activas en curso</span>
          <span className="kpi-value" style={{ color: '#2563eb' }}>{data.kpis.activas}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Pend. aprobación</span>
          <span className="kpi-value" style={{ color: '#f59e0b' }}>{data.kpis.pendientes_aprobacion}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Bloqueadas</span>
          <span className="kpi-value" style={{ color: '#e40521' }}>{data.kpis.bloqueadas}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Resueltas</span>
          <span className="kpi-value" style={{ color: '#10b981' }}>{data.kpis.resueltas}</span>
        </div>
      </div>

      {data.sprint_activo && (
        <div className="card" style={{ marginBottom: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 8 }}>
            <div>
              <strong>Sprint Activo:</strong> {data.sprint_activo.nombre} ({formatHumanDate(data.sprint_activo.fecha_inicio)} al {formatHumanDate(data.sprint_activo.fecha_fin)})
            </div>
            <span className="badge badge-media">
              {data.sprint_activo.completadas} / {data.sprint_activo.total_items} ítems cerrados
            </span>
          </div>
          <div className="progress-track">
            <div
              className="progress-fill"
              style={{
                width: `${data.sprint_activo.total_items > 0 ? Math.round((data.sprint_activo.completadas / data.sprint_activo.total_items) * 100) : 0}%`
              }}
            />
          </div>
        </div>
      )}

      <div className="grid-2" style={{ marginBottom: 18 }}>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Distribución por Estado</h3>
          <EstadoPieChart data={data.por_estado || []} />
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0 }}>Categorías y Carga del Equipo</h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
            {(data.por_categoria || []).map((cat) => (
              <span key={cat.categoria} className="badge badge-muted">
                {cat.categoria.toUpperCase()}: {cat.cantidad}
              </span>
            ))}
          </div>
          <h4 style={{ marginBottom: 8, fontSize: '0.9rem' }}>Solicitudes activas por integrante</h4>
          {(data.carga_tecnicos || []).length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.86rem' }}>Sin asignaciones activas visibles.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {data.carga_tecnicos.map((t) => (
                <div key={t.tecnico} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 10px', borderRadius: 10, background: 'var(--surface-hover)' }}>
                  <span>{t.tecnico}</span>
                  <strong>{t.activas}</strong>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Clock size={18} /> Solicitudes Recientes
          </h3>
          {(data.recientes || []).map((s) => (
            <div
              key={s.id}
              onClick={() => navigate(`/solicitudes/${s.id}`)}
              style={{
                padding: '10px 12px',
                borderRadius: 12,
                border: '1px solid var(--border)',
                marginBottom: 8,
                cursor: 'pointer',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>{s.codigo} · {s.titulo}</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  {s.tipo_nombre} · {s.solicitante_nombre}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, flexShrink: 0, alignItems: 'center' }}>
                <NivelBadge nivel={s.nivel_jerarquia} />
                <EstadoBadge nombre={s.estado_nombre} color={s.estado_color} />
              </div>
            </div>
          ))}
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            {data.pendientes_aprobacion_lista?.length > 0 ? <AlertTriangle size={18} color="#f59e0b" /> : <CheckCircle2 size={18} color="#10b981" />}
            Aprobaciones Pendientes & Novedades
          </h3>
          {(data.pendientes_aprobacion_lista || []).map((s) => (
            <div
              key={`ap-${s.id}`}
              onClick={() => navigate(`/solicitudes/${s.id}`)}
              className="alert-box alert-warning"
              style={{ marginBottom: 10, cursor: 'pointer', justifyContent: 'space-between' }}
            >
              <div>
                <strong>{s.codigo}</strong> · {s.titulo}
                <div style={{ fontSize: '0.76rem' }}>Solicitante: {s.solicitante_nombre} ({s.area_nombre || 'Sin área'})</div>
              </div>
              <PriorityBadge value={s.prioridad_usuario} />
            </div>
          ))}

          {(data.actividad_reciente || []).slice(0, 4).map((n) => (
            <div key={n.id} className="timeline-item" style={{ marginBottom: 8 }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 700 }}>
                {n.solicitud_codigo} · {n.autor_nombre} ({n.tipo_novedad})
              </div>
              <div style={{ fontSize: '0.84rem' }}>{String(n.contenido).slice(0, 120)}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
