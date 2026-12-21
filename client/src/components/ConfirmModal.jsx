import { useEffect, useState } from 'react';
import { Modal } from './Modal';

export function ConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  title = 'Confirmar acción',
  message,
  warningNote = '',
  checkboxLabel = '',
  confirmText = 'Confirmar',
  cancelText = 'Cancelar',
  variant = 'primary',
  loading = false
}) {
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (isOpen) setChecked(false);
  }, [isOpen, checkboxLabel]);

  const btnClass = variant === 'danger' ? 'btn-danger' : variant === 'warning' ? 'btn-secondary' : 'btn-primary';
  const requiresCheck = Boolean(checkboxLabel);
  const confirmDisabled = loading || (requiresCheck && !checked);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} loading={loading}>
      <p style={{ margin: 0, whiteSpace: 'pre-line', fontSize: '0.93rem' }}>{message}</p>
      {warningNote && (
        <div
          className="alert-box alert-danger"
          style={{ marginTop: 12, fontSize: '0.84rem', whiteSpace: 'pre-line' }}
        >
          <span>{warningNote}</span>
        </div>
      )}
      {requiresCheck && (
        <label
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 8,
            marginTop: 12,
            padding: '10px 12px',
            borderRadius: 10,
            border: '1px solid var(--border)',
            background: 'var(--surface-hover)',
            fontSize: '0.85rem',
            fontWeight: 600,
            cursor: 'pointer'
          }}
        >
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
            style={{ marginTop: 2 }}
            data-testid="confirm-modal-checkbox"
          />
          <span>{checkboxLabel}</span>
        </label>
      )}
      <div className="modal-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
          {cancelText}
        </button>
        <button type="button" className={`btn ${btnClass}`} onClick={onConfirm} disabled={confirmDisabled}>
          {loading ? 'Procesando...' : confirmText}
        </button>
      </div>
    </Modal>
  );
}
