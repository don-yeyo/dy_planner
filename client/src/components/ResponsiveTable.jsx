import { Fragment, useState, useMemo } from 'react';
import { ArrowUpDown, ChevronRight, ChevronDown } from 'lucide-react';

/**
 * Grilla responsiva con filtros configurables, ordenamiento, acordeón opcional y
 * conversión automática a tarjetas apilables (label + valor) en mobile <= 768px.
 */
export function ResponsiveTable({
  data = [],
  columns = [],
  filters = null,
  onRowClick = null,
  emptyMessage = 'No hay registros para mostrar.',
  keyField = 'id',
  expandable = false,
  expandedIds = null,
  onToggleExpand = null,
  renderExpandedRow = null,
  alwaysRenderSubRow = false,
  indentSubRowByFirstCol = false,
  tableClassName = ''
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

  const useAccordion = Boolean(expandable && !alwaysRenderSubRow);
  const handleRowInteraction = (row) => {
    if (useAccordion && onToggleExpand) {
      onToggleExpand(row);
    } else if (onRowClick) {
      onRowClick(row);
    }
  };

  const isClickable = Boolean((useAccordion && onToggleExpand) || onRowClick);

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
            <table className={`data-table ${tableClassName}`.trim()}>
              <thead>
                <tr>
                  {useAccordion && <th style={{ width: 34 }} aria-label="Expandir" />}
                  {columns.map((col) => (
                    <th key={col.key} className={col.hideMobile ? 'hide-mobile' : ''} style={col.thStyle}>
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
                            padding: 0,
                            textAlign: 'left',
                            lineHeight: 1.2
                          }}
                        >
                          <span>{col.label}</span>
                          <ArrowUpDown size={12} style={{ flexShrink: 0 }} />
                        </button>
                      ) : (
                        col.label
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sortedData.map((row) => {
                  const rowKey = row[keyField];
                  const isExpanded = Boolean(useAccordion && expandedIds?.has?.(rowKey));
                  const showSubRow = Boolean(renderExpandedRow && (alwaysRenderSubRow || isExpanded));
                  return (
                    <Fragment key={rowKey}>
                      <tr
                        onClick={isClickable ? () => handleRowInteraction(row) : undefined}
                        style={isClickable ? { cursor: 'pointer' } : undefined}
                        className={isExpanded ? 'accordion-row-open' : undefined}
                      >
                        {useAccordion && (
                          <td style={{ width: 34, paddingRight: 4 }}>
                            <button
                              type="button"
                              className="icon-btn"
                              style={{ width: 26, height: 26, borderRadius: 8 }}
                              aria-label={isExpanded ? 'Contraer novedades' : 'Expandir novedades'}
                              aria-expanded={isExpanded}
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleExpand?.(row);
                              }}
                            >
                              {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                            </button>
                          </td>
                        )}
                        {columns.map((col) => (
                          <td key={col.key} className={col.hideMobile ? 'hide-mobile' : ''} style={col.tdStyle}>
                            {col.render ? col.render(row) : row[col.key]}
                          </td>
                        ))}
                      </tr>
                      {showSubRow && alwaysRenderSubRow && (
                        <tr className="nested-comments-row" data-testid={`nested-comments-${rowKey}`}>
                          {indentSubRowByFirstCol && columns.length > 1 ? (
                            <>
                              <td className="nested-indent-cell" />
                              <td colSpan={columns.length - 1} className="nested-comments-cell">
                                <div className="nested-comments-connector">
                                  {renderExpandedRow(row)}
                                </div>
                              </td>
                            </>
                          ) : (
                            <td colSpan={columns.length} className="nested-comments-cell">
                              {renderExpandedRow(row)}
                            </td>
                          )}
                        </tr>
                      )}
                      {showSubRow && !alwaysRenderSubRow && (
                        <tr className="accordion-detail-row" data-testid={`accordion-detail-${rowKey}`}>
                          <td colSpan={columns.length + (useAccordion ? 1 : 0)}>
                            {renderExpandedRow(row)}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mobile-cards-list" data-testid="responsive-mobile-cards">
            {sortedData.map((row) => {
              const rowKey = row[keyField];
              const isExpanded = Boolean(useAccordion && expandedIds?.has?.(rowKey));
              const showSubRow = Boolean(renderExpandedRow && (alwaysRenderSubRow || isExpanded));
              return (
                <div
                  key={rowKey}
                  className="mobile-data-card"
                  onClick={isClickable ? () => handleRowInteraction(row) : undefined}
                  style={isClickable ? { cursor: 'pointer' } : undefined}
                >
                  {columns.map((col) => (
                    <div key={col.key} className="mobile-card-row">
                      <span className="mobile-card-label">{col.label}</span>
                      <div className="mobile-card-value">
                        {col.render ? col.render(row) : (row[col.key] ?? '-')}
                      </div>
                    </div>
                  ))}
                  {useAccordion && (
                    <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 4 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleExpand?.(row);
                        }}
                      >
                        {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        {isExpanded ? 'Ocultar novedades' : 'Ver novedades'}
                      </button>
                    </div>
                  )}
                  {showSubRow && (
                    <div
                      className={alwaysRenderSubRow ? 'mobile-nested-comments' : 'mobile-accordion-content'}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {renderExpandedRow(row)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
