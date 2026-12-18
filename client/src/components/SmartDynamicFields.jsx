export function SmartDynamicFields({ schema = [], values = {}, onChange }) {
  if (!Array.isArray(schema) || schema.length === 0) return null;

  const handleField = (key, val) => {
    onChange({
      ...values,
      [key]: val
    });
  };

  return (
    <div
      style={{
        background: 'var(--surface-hover)',
        border: '1px solid var(--border)',
        borderRadius: 14,
        padding: 14,
        marginTop: 12,
        marginBottom: 12
      }}
      data-testid="smart-dynamic-fields"
    >
      <div style={{ fontWeight: 700, fontSize: '0.86rem', marginBottom: 10 }}>
        Información específica del tipo seleccionado
      </div>
      <div className="form-grid">
        {schema.map((field) => {
          const val = values[field.key] ?? '';
          return (
            <div key={field.key} className="form-field">
              <label className="form-label" htmlFor={`dyn-${field.key}`}>
                {field.label} {field.required ? '*' : ''}
              </label>
              {field.type === 'select' ? (
                <select
                  id={`dyn-${field.key}`}
                  className="form-control"
                  value={val}
                  required={Boolean(field.required)}
                  onChange={(e) => handleField(field.key, e.target.value)}
                >
                  <option value="">Seleccionar...</option>
                  {(field.options || []).map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              ) : field.type === 'textarea' ? (
                <textarea
                  id={`dyn-${field.key}`}
                  className="form-control"
                  value={val}
                  required={Boolean(field.required)}
                  placeholder={field.placeholder || ''}
                  onChange={(e) => handleField(field.key, e.target.value)}
                />
              ) : (
                <input
                  id={`dyn-${field.key}`}
                  type={field.type || 'text'}
                  className="form-control"
                  value={val}
                  required={Boolean(field.required)}
                  placeholder={field.placeholder || ''}
                  onChange={(e) => handleField(field.key, e.target.value)}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
