import { useState, useEffect } from 'react';
import { RotateCcw } from 'lucide-react';
import { Modal } from './Modal';
import { plannerApi } from '../services/api';
import { useDialog } from '../config/DialogContext';

export function ReabrirSolicitudModal({ solicitud, isOpen, onClose, onReopened }) {
  const { showAlert } = useDialog();
  const [comentario, setComentario] = useState('');
  const [solicitarNueva, setSolicitarNueva] = useState(false);
  const [saving, setSaving] = useState(false);

  const hasAutorizadores = Boolean(
    solicitud && ((solicitud.autorizadores || []).length > 0 || solicitud.requiere_aprobacion)
  );

  useEffect(() => {
    if (isOpen) {
      setComentario('');
      setSolicitarNueva(false);
    }
  }, [isOpen, solicitud?.id]);

  if (!solicitud) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await plannerApi.reabrirSolicitud(solicitud.id, {
        comentario: comentario.trim(),
        solicitar_nueva_aprobacion: hasAutorizadores ? solicitarNueva : false
      });
      await showAlert({
        title: 'Solicitud reabierta',
        message: solicitarNueva && hasAutorizadores
          ? `${solicitud.codigo} fue reabierta y se reenvió el pedido de autorización.`
          : `${solicitud.codigo} fue reabierta y volvió a quedar activa para su gestión.`,
        variant: 'success'
      });
      await onReopened?.(updated);
      onClose?.();
    } catch (err) {
      await showAlert({
        title: 'No se pudo reabrir',
        message: err?.response?.data?.error || err.message,
        variant: 'error'
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Reabrir ${solicitud.codigo}`}
      size="md"
    >
      <form onSubmit={handleSubmit} data-testid="reabrir-solicitud-form">
        <p style={{ marginTop: 0, fontSize: '0.88rem', color: 'var(--text-muted)' }}>
          La solicitud <strong>{solicitud.titulo}</strong> se encuentra rechazada. Al reabrirla volverá a estado abierto y se notificará al solicitante.
        </p>

        <div className="form-field" style={{ marginBottom: 12 }}>
          <label className="form-label" htmlFor="reabrir-comentario">
            Motivo o comentario de reapertura (opcional)
          </label>
          <textarea
            id="reabrir-comentario"
            className="form-control"
            rows={3}
            value={comentario}
            onChange={(e) => setComentario(e.target.value)}
            placeholder="Explicá brevemente por qué se reabre el caso..."
          />
        </div>

        {hasAutorizadores && (
          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 8,
              padding: '10px 12px',
              borderRadius: 10,
              background: 'var(--surface-hover)',
              fontSize: '0.84rem',
              cursor: 'pointer',
              marginBottom: 14
            }}
          >
            <input
              type="checkbox"
              checked={solicitarNueva}
              onChange={(e) => setSolicitarNueva(e.target.checked)}
              data-testid="reabrir-solicitar-nueva-aprobacion"
              style={{ marginTop: 2 }}
            />
            <span>
              <strong>Volver a solicitar aprobación a los autorizadores</strong>
              <span style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 2 }}>
                Si lo activás, los autorizadores volverán a estado pendiente y recibirán nuevos enlaces por correo. Si lo dejás desmarcado, queda habilitada directamente para Sistemas.
              </span>
            </span>
          </label>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={saving}
            data-testid="reabrir-submit-btn"
          >
            <RotateCcw size={14} /> {saving ? 'Reabriendo...' : 'Reabrir solicitud'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
