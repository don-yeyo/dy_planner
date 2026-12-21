import { useState, useRef, useEffect, useMemo } from 'react';
import { Search, Plus, X } from 'lucide-react';

function normalizeText(str = '') {
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export function AreaLookup({
  areas = [],
  areaId = '',
  areaNombre = '',
  onChange,
  placeholder = 'Buscá un área o escribí una nueva...',
  required = true,
  inputId = 'area-lookup-input'
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    const onDocMouseDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, []);

  const normalizedQuery = normalizeText(areaNombre);

  const filteredAreas = useMemo(() => {
    if (!normalizedQuery) return areas;
    return areas.filter(
      (a) =>
        normalizeText(a.nombre).includes(normalizedQuery) ||
        normalizeText(a.codigo).includes(normalizedQuery)
    );
  }, [areas, normalizedQuery]);

  const exactMatch = useMemo(
    () => areas.find((a) => normalizeText(a.nombre) === normalizedQuery) || null,
    [areas, normalizedQuery]
  );

  const handleInputChange = (val) => {
    const match = areas.find((a) => normalizeText(a.nombre) === normalizeText(val));
    onChange({
      areaId: match ? String(match.id) : '',
      areaNombre: val
    });
    setOpen(true);
  };

  const handleSelectArea = (area) => {
    onChange({ areaId: String(area.id), areaNombre: area.nombre });
    setOpen(false);
  };

  const handleUseNew = () => {
    onChange({ areaId: '', areaNombre: areaNombre.trim() });
    setOpen(false);
  };

  return (
    <div className="lookup-wrap" ref={wrapRef}>
      <div className="lookup-input-box">
        <Search size={15} className="lookup-icon" />
        <input
          id={inputId}
          type="text"
          className="form-control lookup-input"
          value={areaNombre}
          placeholder={placeholder}
          autoComplete="off"
          required={required}
          aria-autocomplete="list"
          aria-expanded={open}
          onFocus={() => setOpen(true)}
          onChange={(e) => handleInputChange(e.target.value)}
        />
        {areaNombre && (
          <button
            type="button"
            className="lookup-clear-btn"
            aria-label="Limpiar área"
            onClick={() => {
              onChange({ areaId: '', areaNombre: '' });
              setOpen(true);
            }}
          >
            <X size={14} />
          </button>
        )}
      </div>

      {open && (
        <div className="lookup-dropdown" role="listbox" data-testid="area-lookup-dropdown">
          {filteredAreas.map((area) => {
            const selected = String(area.id) === String(areaId);
            return (
              <button
                key={area.id}
                type="button"
                role="option"
                aria-selected={selected}
                className={`lookup-option ${selected ? 'selected' : ''}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelectArea(area);
                }}
              >
                <span>{area.nombre}</span>
                {area.codigo && <span className="lookup-code">{area.codigo}</span>}
              </button>
            );
          })}

          {areaNombre.trim().length >= 2 && !exactMatch && (
            <button
              type="button"
              className="lookup-option lookup-option-new"
              onMouseDown={(e) => {
                e.preventDefault();
                handleUseNew();
              }}
            >
              <Plus size={14} />
              <span>Usar nueva área: &ldquo;{areaNombre.trim()}&rdquo;</span>
            </button>
          )}

          {filteredAreas.length === 0 && areaNombre.trim().length < 2 && (
            <div className="lookup-empty">Escribí al menos 2 caracteres para crear un área nueva.</div>
          )}
        </div>
      )}
    </div>
  );
}
