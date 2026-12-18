import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Lock } from 'lucide-react';
import { plannerApi } from '../services/api';
import { useDialog } from '../config/DialogContext';
import { PriorityBadge, NivelBadge } from '../components/Badges';

export function KanbanPage() {
  const { showAlert } = useDialog();
  const [board, setBoard] = useState({ columnas: [] });
  const [catalogos, setCatalogos] = useState(null);
  const [sprintId, setSprintId] = useState('');
  const [asignadoId, setAsignadoId] = useState('');
  const [q, setQ] = useState('');
  const [draggedId, setDraggedId] = useState(null);

  const loadBoard = useCallback(async () => {
    const [data, cats] = await Promise.all([
      plannerApi.getKanban({ sprint_id: sprintId, asignado_a_id: asignadoId, q }),
      catalogos ? Promise.resolve(catalogos) : plannerApi.getCatalogos()
    ]);
    setBoard(data);
    if (!catalogos) setCatalogos(cats);
  }, [sprintId, asignadoId, q, catalogos]);

  useEffect(() => {
    loadBoard();
  }, [loadBoard]);

  const moveCard = async (solicitudId, estadoDestinoId) => {
    try {
      await plannerApi.moverKanban({ solicitud_id: solicitudId, estado_destino_id: estadoDestinoId });
      await loadBoard();
    } catch (err) {
      await showAlert({
        title: 'Movimiento no permitido por el workflow',
        message: err?.response?.data?.error || err.message,
        variant: 'warning'
      });
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Tablero Kanban</h1>
          <p className="page-subtitle">
            Visualización ágil por estado de workflow para soporte y proyectos
          </p>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="filter-bar" style={{ marginBottom: 0 }}>
          <input
            type="search"
            className="form-control"
            style={{ maxWidth: 240 }}
            placeholder="Filtrar tarjeta..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <select className="form-control" style={{ maxWidth: 220 }} value={sprintId} onChange={(e) => setSprintId(e.target.value)}>
            <option value="">Todos los Sprints</option>
            {(catalogos?.sprints || []).map((sp) => (
              <option key={sp.id} value={sp.id}>{sp.nombre} ({sp.estado})</option>
            ))}
          </select>
          <select className="form-control" style={{ maxWidth: 210 }} value={asignadoId} onChange={(e) => setAsignadoId(e.target.value)}>
            <option value="">Todos los técnicos</option>
            {(catalogos?.tecnicos || []).map((t) => (
              <option key={t.id} value={t.id}>{t.nombre}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="kanban-board" data-testid="kanban-board">
        {(board.columnas || []).map((col, colIdx) => {
          const nextCol = board.columnas[colIdx + 1];
          return (
            <div
              key={col.id}
              className="kanban-column"
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (draggedId) {
                  moveCard(draggedId, col.id);
                  setDraggedId(null);
                }
              }}
            >
              <div className="kanban-col-header" style={{ borderBottomColor: col.color_hex }}>
                <span>{col.nombre}</span>
                <span className="badge badge-muted">{col.items.length}</span>
              </div>

              {col.items.map((card) => (
                <div
                  key={card.id}
                  className="kanban-card"
                  draggable
                  onDragStart={() => setDraggedId(card.id)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <Link to={`/solicitudes/${card.id}`} style={{ fontWeight: 800, fontSize: '0.84rem', color: 'var(--primary)' }}>
                      {card.codigo}
                    </Link>
                    <NivelBadge nivel={card.nivel_jerarquia} />
                  </div>
                  <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{card.titulo}</div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <PriorityBadge value={card.prioridad_sistemas || card.prioridad_usuario} />
                    {card.esta_bloqueada && (
                      <span className="badge badge-critica"><Lock size={11} /> Bloqueada</span>
                    )}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                    <span>{card.asignado_nombre || 'Sin asignar'}</span>
                    {nextCol && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => moveCard(card.id, nextCol.id)}
                        title={`Mover a ${nextCol.nombre}`}
                      >
                        <ArrowRight size={13} /> {nextCol.nombre}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
