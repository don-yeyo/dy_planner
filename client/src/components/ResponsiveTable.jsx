import { useState, useMemo } from 'react';
import { ArrowUpDown } from 'lucide-react';

/**
 * Grilla responsiva con filtros configurables, ordenamiento y
 * conversión automática a tarjetas apilables (label + valor) en mobile <= 768px.
 */
export function ResponsiveTable({
  data = [],
  columns = [],
  filters = null,
  onRowClick = null,
  emptyMessage = 'No hay registros para mostrar.',
  keyField = 'id'
}) {
  const [sortConfig, setSortConfig] = useState({ key: null, dir: 'asc' });

  const sortedData = useMemo(() => {
    if (!sortConfig.key) return data;
    const col = columns.find((c) => c.key === sortConfig.key);
    const copied = [...data];
    copied.sort((a, b) => {
      const va = col?.sortValue ? col.sortValue(a) : a[sortConfig.key];
      const vb = col?.sortValue ? col.sortValue(b) : b[sortConfig.key];
      const sa = String(va ?? '').toLowerCase();
      const sb = String(vb ?? '').toLowerCase();
      if (sa < sb) return sortConfig.dir === 'asc' ? -1 : 1;
      if (sa > sb) return sortConfig.dir === 'asc' ? 1 : -1;
      return 0;
    });
    return copied;
  }, [data, sortConfig, columns]);

  const toggleSort = (key) => {
    setSortConfig((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: 'asc' }
    );
  };

  return (
    <div>
      {filters && <div className="filter-bar">{filters}</div>}

      {sortedData.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
          {emptyMessage}
        </div>
      ) : (
        <>
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  {columns.map((col) => (
                    <th key={col.key} className={col.hideMobile ? 'hide-mobile' : ''}>
                      {col.sortable ? (
                        <button
                          type="button"
                          onClick={() => toggleSort(col.key)}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: 'inherit',
                            font: 'inherit',
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            cursor: 'pointer',
                            padding: 0
                          }}
                        >
                          {col.label}
                          <ArrowUpDown size={13} />
                        </button>
                      ) : (
                        col.label
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sortedData.map((row) => (
                  <tr
                    key={row[keyField]}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    style={onRowClick ? { cursor: 'pointer' } : undefined}
                  >
                    {columns.map((col) => (
                      <td key={col.key} className={col.hideMobile ? 'hide-mobile' : ''}>
                        {col.render ? col.render(row) : row[col.key]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mobile-cards-list" data-testid="responsive-mobile-cards">
            {sortedData.map((row) => (
              <div
                key={row[keyField]}
                className="mobile-data-card"
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                style={onRowClick ? { cursor: 'pointer' } : undefined}
              >
                {columns.map((col) => (
                  <div key={col.key} className="mobile-card-row">
                    <span className="mobile-card-label">{col.label}</span>
                    <div className="mobile-card-value">
                      {col.render ? col.render(row) : (row[col.key] ?? '-')}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
