export function SmartDynamicFields({ schema = [], values = {}, onChange }) {
  if (!Array.isArray(schema) || schema.length === 0) return null;

  const handleField = (key, val) => {
    onChange({
      ...values,
      [key]: val
    });
  };

  return (
    <div style={{ marginTop: 14 }} data-testid="smart-dynamic-fields">
      <div className="form-grid">
        {schema.map((field) => {
          const val = values[field.key] ?? '';
          const isLongText = field.type === 'textarea';
          return (
            <div key={field.key} className={`form-field ${isLongText ? 'form-field-full' : ''}`}>
              <label className="form-label" htmlFor={`dyn-${field.key}`}>
                {field.label}
              </label>
              {field.type === 'select' ? (
                <select
                  id={`dyn-${field.key}`}
                  className="form-control"
                  value={val}
                  onChange={(e) => handleField(field.key, e.target.value)}
                >
                  <option value="">Seleccionar...</option>
                  {(field.options || []).map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              ) : isLongText ? (
                <textarea
                  id={`dyn-${field.key}`}
                  className="form-control"
                  rows={3}
                  value={val}
                  placeholder={field.placeholder || ''}
                  onChange={(e) => handleField(field.key, e.target.value)}
                />
              ) : (
                <input
                  id={`dyn-${field.key}`}
                  type={field.type || 'text'}
                  className="form-control"
                  value={val}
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
