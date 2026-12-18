import { useState, useEffect } from 'react';
import { Modal } from './Modal';

export function PromptModal({
  isOpen,
  onClose,
  onSubmit,
  title = 'Ingresar detalle',
  message = '',
  placeholder = 'Escribí aquí...',
  confirmText = 'Aceptar',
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

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title}>
      <form onSubmit={handleSubmit}>
        {message && <p style={{ marginTop: 0, fontSize: '0.9rem', color: 'var(--text-muted)' }}>{message}</p>}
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
          <button type="submit" className="btn btn-primary">
            {confirmText}
          </button>
        </div>
      </form>
    </Modal>
  );
}
