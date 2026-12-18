import { CheckCircle2, Info, AlertTriangle, XCircle } from 'lucide-react';
import { Modal } from './Modal';

const ICONS = {
  info: <Info size={22} color="#0284c7" />,
  success: <CheckCircle2 size={22} color="#10b981" />,
  warning: <AlertTriangle size={22} color="#f59e0b" />,
  error: <XCircle size={22} color="#e40521" />
};

export function AlertModal({ isOpen, onClose, title = 'Aviso', message, variant = 'info' }) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <div style={{ flexShrink: 0, marginTop: 2 }}>{ICONS[variant] || ICONS.info}</div>
        <p style={{ margin: 0, whiteSpace: 'pre-line', fontSize: '0.93rem' }}>{message}</p>
      </div>
      <div className="modal-actions">
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Entendido
        </button>
      </div>
    </Modal>
  );
}
