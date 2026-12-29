import { useState, useEffect } from 'react';
import { Modal } from './Modal';

export function PromptModal({
  isOpen,
  onClose,
  onSubmit,
  title = 'Ingresar detalle',
  message = '',
  notice = '',
  placeholder = 'Escribí aquí...',
  confirmText = 'Aceptar',
  variant = 'primary',
  required = false
}) {
  const [value, setValue] = useState('');

  useEffect(() => {
    if (isOpen) setValue('');
  }, [isOpen]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (required && !value.trim()) return;
    onSubmit(value.trim());
  };

  const btnClass = variant === 'danger'
    ? 'btn-danger'
    : variant === 'success'
      ? 'btn-success'
      : variant === 'warning'
        ? 'btn-secondary'
        : 'btn-primary';

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title}>
      <form onSubmit={handleSubmit}>
        {message && <p style={{ marginTop: 0, marginBottom: 8, fontSize: '0.9rem', color: 'var(--text-muted)' }}>{message}</p>}
        {notice && (
          <div
            className="alert-box alert-info"
            style={{ marginBottom: 8, padding: '6px 10px', fontSize: '0.8rem' }}
            data-testid="prompt-modal-notice"
          >
            <span>{notice}</span>
          </div>
        )}
        <textarea
          className="form-control"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={placeholder}
          required={required}
          rows={3}
        />
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className={`btn ${btnClass}`}>
            {confirmText}
          </button>
        </div>
      </form>
    </Modal>
  );
}
