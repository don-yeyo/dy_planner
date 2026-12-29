export function PriorityBadge({ value, prefix = '' }) {
  if (!value) return <span className="badge badge-muted">{prefix ? `${prefix}: Sin definir` : 'Sin definir'}</span>;
  const cls = `badge badge-${value}`;
  const label = value.charAt(0).toUpperCase() + value.slice(1);
  return <span className={cls}>{prefix ? `${prefix}: ${label}` : label}</span>;
}

export function EstadoBadge({ nombre, color = '#64748b' }) {
  return (
    <span
      className="badge"
      style={{
        backgroundColor: `${color}22`,
        color,
        border: `1px solid ${color}44`
      }}
    >
      {nombre || 'Sin estado'}
    </span>
  );
}

export function NivelBadge({ nivel }) {
  const labels = {
    epica: 'Épica',
    tarea: 'Tarea',
    subtarea: 'Subtarea',
    solicitud: 'Solicitud'
  };
  return <span className="badge badge-muted">{labels[nivel] || nivel}</span>;
}

export function AprobacionBadge({ estado }) {
  if (!estado || estado === 'no_requerida') return null;
  const styles = {
    pendiente: { bg: 'rgba(245, 158, 11, 0.16)', color: '#b45309', text: 'Pend. Aprobación' },
    aprobada: { bg: 'rgba(16, 185, 129, 0.16)', color: '#047857', text: 'Aprobada' },
    rechazada: { bg: 'rgba(228, 5, 33, 0.15)', color: '#e40521', text: 'Rechazada' }
  };
  const cfg = styles[estado] || styles.pendiente;
  return (
    <span className="badge" style={{ background: cfg.bg, color: cfg.color }}>
      {cfg.text}
    </span>
  );
}

export function TeamBadge({ equipo, highlightOther = false }) {
  if (!equipo || equipo === 'sin_clasificar') {
    return (
      <span
        className="badge"
        title="Pendiente de clasificación por el equipo de Sistemas"
        style={{
          background: 'rgba(100, 116, 139, 0.16)',
          color: '#475569',
          border: '1px dashed #64748b'
        }}
      >
        Sin clasificar
      </span>
    );
  }
  const isHw = equipo === 'hardware';
  const shortLabel = isHw ? 'Técnico' : 'Desarrollo';
  const longLabel = isHw ? 'Hardware, Redes e Infraestructura' : 'Software y Consultoría';
  const bg = highlightOther
    ? 'rgba(245, 158, 11, 0.22)'
    : (isHw ? 'rgba(14, 165, 233, 0.16)' : 'rgba(99, 102, 241, 0.16)');
  const color = highlightOther
    ? '#b45309'
    : (isHw ? '#0369a1' : '#4338ca');
  return (
    <span
      className="badge"
      title={highlightOther ? `Dirigida a otro equipo: ${longLabel}` : longLabel}
      style={{
        background: bg,
        color,
        border: highlightOther ? '1px dashed #b45309' : `1px solid ${color}33`
      }}
    >
      {highlightOther ? `Otro eq.: ${shortLabel}` : shortLabel}
    </span>
  );
}

export function ModalidadBadge({ modalidad }) {
  if (!modalidad) return null;
  const isProyecto = modalidad === 'proyecto';
  return (
    <span
      className="badge"
      title={isProyecto ? 'Clasificada como Proyecto' : 'Clasificada como Soporte / Ayuda'}
      style={{
        background: isProyecto ? 'rgba(124, 58, 237, 0.14)' : 'rgba(16, 185, 129, 0.14)',
        color: isProyecto ? '#6d28d9' : '#047857',
        border: `1px solid ${isProyecto ? 'rgba(124, 58, 237, 0.3)' : 'rgba(16, 185, 129, 0.3)'}`
      }}
    >
      {isProyecto ? 'Proyecto' : 'Soporte'}
    </span>
  );
}
