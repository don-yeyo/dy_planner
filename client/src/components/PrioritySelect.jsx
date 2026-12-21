const PRIORITY_COLORS = {
  critica: { bg: 'rgba(228, 5, 33, 0.14)', border: 'rgba(228, 5, 33, 0.45)', dot: '#e40521' },
  alta: { bg: 'rgba(245, 158, 11, 0.18)', border: 'rgba(217, 119, 6, 0.45)', dot: '#d97706' },
  media: { bg: 'rgba(2, 132, 199, 0.14)', border: 'rgba(2, 132, 199, 0.45)', dot: '#0284c7' },
  baja: { bg: 'rgba(16, 185, 129, 0.15)', border: 'rgba(5, 150, 105, 0.45)', dot: '#059669' }
};

export function PrioritySelect({
  value = '',
  onChange,
  id,
  name,
  ariaLabel = 'Prioridad',
  allowEmpty = false,
  emptyLabel = 'Sin definir',
  compact = false,
  autoFocus = false,
  disabled = false,
  required = false,
  onBlur,
  onClick,
  className = '',
  style = {}
}) {
  const palette = PRIORITY_COLORS[value] || null;
  const cls = [
    'priority-select',
    value ? `priority-select-${value}` : 'priority-select-empty',
    compact ? 'priority-select-compact' : '',
    className
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <select
      id={id}
      name={name}
      aria-label={ariaLabel}
      className={cls}
      value={value || ''}
      autoFocus={autoFocus}
      disabled={disabled}
      required={required}
      onBlur={onBlur}
      onClick={onClick}
      onChange={(e) => onChange?.(e.target.value)}
      style={{
        borderColor: palette ? palette.border : undefined,
        ...style
      }}
    >
      {allowEmpty && <option value="">{emptyLabel}</option>}
      <option value="baja">● Baja</option>
      <option value="media">● Media</option>
      <option value="alta">● Alta</option>
      <option value="critica">● Crítica</option>
    </select>
  );
}
