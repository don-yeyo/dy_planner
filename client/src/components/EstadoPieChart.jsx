function describeArc(cx, cy, r, startAngle, endAngle) {
  const startRad = ((startAngle - 90) * Math.PI) / 180;
  const endRad = ((endAngle - 90) * Math.PI) / 180;
  const x1 = cx + r * Math.cos(startRad);
  const y1 = cy + r * Math.sin(startRad);
  const x2 = cx + r * Math.cos(endRad);
  const y2 = cy + r * Math.sin(endRad);
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;
}

export function EstadoPieChart({ data = [] }) {
  const valid = (Array.isArray(data) ? data : []).filter((d) => Number(d.cantidad) > 0);
  const total = valid.reduce((acc, d) => acc + Number(d.cantidad), 0);

  if (valid.length === 0 || total === 0) {
    return <p style={{ color: 'var(--text-muted)', margin: 0 }}>Sin registros.</p>;
  }

  let currentAngle = 0;
  const slices = valid.map((item) => {
    const qty = Number(item.cantidad);
    const pct = (qty / total) * 100;
    const sweep = (qty / total) * 360;
    const slice = {
      ...item,
      qty,
      pct: Math.round(pct * 10) / 10,
      startAngle: currentAngle,
      endAngle: currentAngle + sweep,
      color: item.color || '#0d2c5c'
    };
    currentAngle += sweep;
    return slice;
  });

  return (
    <div className="pie-chart-layout" data-testid="estado-pie-chart">
      <div className="pie-chart-svg-wrap">
        <svg viewBox="0 0 220 220" width="210" height="210" role="img" aria-label="Gráfico de torta de distribución por estado">
          {slices.length === 1 ? (
            <circle cx="110" cy="110" r="96" fill={slices[0].color}>
              <title>{`${slices[0].nombre}: ${slices[0].qty} (100%)`}</title>
            </circle>
          ) : (
            slices.map((s) => (
              <path
                key={s.nombre}
                d={describeArc(110, 110, 96, s.startAngle, s.endAngle)}
                fill={s.color}
                stroke="var(--surface)"
                strokeWidth="2"
              >
                <title>{`${s.nombre}: ${s.qty} (${s.pct}%)`}</title>
              </path>
            ))
          )}
          <circle cx="110" cy="110" r="46" fill="var(--surface)" />
          <text
            x="110"
            y="105"
            textAnchor="middle"
            fill="var(--text-strong)"
            fontSize="24"
            fontWeight="800"
          >
            {total}
          </text>
          <text
            x="110"
            y="124"
            textAnchor="middle"
            fill="var(--text-muted)"
            fontSize="11"
            fontWeight="600"
          >
            TOTAL
          </text>
        </svg>
      </div>

      <div className="pie-chart-legend">
        {slices.map((s) => (
          <div key={s.nombre} className="pie-legend-row">
            <span className="pie-legend-dot" style={{ backgroundColor: s.color }} />
            <span className="pie-legend-label">{s.nombre}</span>
            <strong className="pie-legend-value">{s.qty}</strong>
            <span className="pie-legend-pct">{s.pct}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}
