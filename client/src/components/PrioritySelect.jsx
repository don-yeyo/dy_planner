import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Check } from 'lucide-react';

const OPTIONS = [
  { value: 'baja', label: 'Baja' },
  { value: 'media', label: 'Media' },
  { value: 'alta', label: 'Alta' },
  { value: 'critica', label: 'Crítica' }
];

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
  onBlur,
  onClick,
  className = '',
  style = {}
}) {
  const [open, setOpen] = useState(Boolean(autoFocus));
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const handleOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
        onBlur?.();
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        onBlur?.();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open, onBlur]);

  const currentOpt = OPTIONS.find((o) => o.value === value);
  const allOptions = allowEmpty ? [{ value: '', label: emptyLabel }, ...OPTIONS] : OPTIONS;

  const badgeCls = value ? `badge badge-${value}` : 'badge badge-muted';

  return (
    <div
      ref={wrapRef}
      className={`priority-select-wrap ${compact ? 'compact' : ''} ${className}`}
      style={style}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.(e);
      }}
    >
      {name && <input type="hidden" name={name} value={value || ''} />}
      <button
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        className={`priority-select-trigger priority-select ${value ? `priority-select-${value}` : 'priority-select-empty'} ${compact ? 'priority-select-compact' : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          if (!disabled) setOpen((prev) => !prev);
        }}
      >
        <span className={badgeCls} style={{ pointerEvents: 'none' }}>
          {currentOpt ? currentOpt.label : emptyLabel}
        </span>
        <ChevronDown size={compact ? 12 : 14} style={{ opacity: 0.75, flexShrink: 0 }} />
      </button>

      {open && (
        <div
          className="priority-select-menu"
          role="listbox"
          aria-label={ariaLabel}
          data-testid={id ? `${id}-listbox` : 'priority-select-listbox'}
        >
          {allOptions.map((opt) => {
            const isSelected = (value || '') === opt.value;
            const optBadgeCls = opt.value ? `badge badge-${opt.value}` : 'badge badge-muted';
            return (
              <button
                key={opt.value || 'empty'}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={`priority-select-option ${isSelected ? 'selected' : ''}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onChange?.(opt.value);
                  setOpen(false);
                  onBlur?.();
                }}
              >
                <span className={optBadgeCls}>{opt.label}</span>
                {isSelected && <Check size={13} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
