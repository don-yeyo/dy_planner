import { Modal } from './Modal';

export function ConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  title = 'Confirmar acción',
  message,
  confirmText = 'Confirmar',
  cancelText = 'Cancelar',
  variant = 'primary',
  loading = false
}) {
  const btnClass = variant === 'danger' ? 'btn-danger' : variant === 'warning' ? 'btn-secondary' : 'btn-primary';

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} loading={loading}>
      <p style={{ margin: 0, whiteSpace: 'pre-line', fontSize: '0.93rem' }}>{message}</p>
      <div className="modal-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
          {cancelText}
        </button>
        <button type="button" className={`btn ${btnClass}`} onClick={onConfirm} disabled={loading}>
          {loading ? 'Procesando...' : confirmText}
        </button>
      </div>
    </Modal>
  );
}
