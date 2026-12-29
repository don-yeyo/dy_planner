import { Link } from 'react-router-dom';
import { Link2, Lock, Trash2 } from 'lucide-react';
import { EstadoBadge } from './Badges';

const REL_LABELS = {
  bloquea: 'Bloquea a',
  es_bloqueada_por: 'Bloqueada por',
  relacionada_con: 'Relacionada con',
  duplica: 'Duplica a',
  duplicada_por: 'Duplicada por',
  clonada_de: 'Clonada de',
  clonada_en: 'Clonada en'
};

export function RelacionesList({
  relaciones = [],
  isSystemsTeam = false,
  canEdit = false,
  compact = false,
  onDelete = null
}) {
  if (!Array.isArray(relaciones) || relaciones.length === 0) return null;

  if (compact) {
    return (
      <div
        style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}
        onClick={(e) => e.stopPropagation()}
        data-testid="relaciones-compact-list"
      >
        {relaciones.map((r) => {
          const label = REL_LABELS[r.tipo_relacion] || String(r.tipo_relacion || '').replace(/_/g, ' ');
          const isBlock = r.tipo_relacion === 'es_bloqueada_por' || r.tipo_relacion === 'bloquea';
          const canOpen = r.puede_ver_destino !== false;
          const targetPath = isSystemsTeam
            ? `/solicitudes/${r.solicitud_destino_id}`
            : `/tracking/${r.solicitud_destino_id}`;

          return canOpen ? (
            <Link
              key={r.id}
              to={targetPath}
              className={`badge ${isBlock ? 'badge-alta' : 'badge-muted'}`}
              style={{ textDecoration: 'none', fontSize: '0.67rem', padding: '1px 6px', gap: 4 }}
              title={`${label}: ${r.destino_codigo} · ${r.destino_titulo || ''}`}
            >
              {isBlock ? <Lock size={10} /> : <Link2 size={10} />}
              {label}: {r.destino_codigo}
            </Link>
          ) : (
            <span
              key={r.id}
              className={`badge ${isBlock ? 'badge-alta' : 'badge-muted'}`}
              style={{ fontSize: '0.67rem', padding: '1px 6px', gap: 4 }}
              title={`${label}: ${r.destino_codigo} · ${r.destino_titulo || ''} (${r.destino_estado_nombre || ''})`}
              data-testid="relacion-info-only"
            >
              {isBlock ? <Lock size={10} /> : <Link2 size={10} />}
              {label}: {r.destino_codigo}
            </span>
          );
        })}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }} data-testid="relaciones-list">
      {relaciones.map((r) => {
        const label = REL_LABELS[r.tipo_relacion] || String(r.tipo_relacion || '').replace(/_/g, ' ');
        const isBlock = r.tipo_relacion === 'es_bloqueada_por' || r.tipo_relacion === 'bloquea';
        const canOpen = r.puede_ver_destino !== false;
        const targetPath = isSystemsTeam
          ? `/solicitudes/${r.solicitud_destino_id}`
          : `/tracking/${r.solicitud_destino_id}`;

        return (
          <div
            key={r.id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap',
              padding: '7px 10px',
              borderRadius: 10,
              background: 'var(--surface-hover)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
              <span className={`badge ${isBlock ? 'badge-alta' : 'badge-muted'}`} style={{ gap: 4 }}>
                {isBlock ? <Lock size={11} /> : <Link2 size={11} />}
                {label}
              </span>
              {canOpen ? (
                <Link to={targetPath} style={{ fontWeight: 600, color: 'var(--primary)', textDecoration: 'none' }}>
                  {r.destino_codigo} · {r.destino_titulo}
                </Link>
              ) : (
                <span style={{ fontWeight: 600, color: 'var(--text)' }} data-testid="relacion-info-only">
                  {r.destino_codigo} · {r.destino_titulo}
                </span>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              {r.destino_estado_nombre && (
                <EstadoBadge nombre={r.destino_estado_nombre} color={r.destino_estado_color} />
              )}
              {canEdit && onDelete && (
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 28, height: 28 }}
                  onClick={() => onDelete(r)}
                  aria-label="Eliminar relación"
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
