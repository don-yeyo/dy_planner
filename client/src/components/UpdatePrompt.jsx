import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Modal } from './Modal';

export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker
  } = useRegisterSW();

  useEffect(() => {
    if (import.meta.env.VITE_ENABLE_VERSION_CHECK !== 'true') return undefined;
    const intervalMs = Number(import.meta.env.VITE_VERSION_CHECK_INTERVAL || 300000);
    const checkVersion = async () => {
      try {
        await fetch('/api/system/version', { cache: 'no-store' });
      } catch {
        // Ignorar errores transitorios de red
      }
    };
    const id = setInterval(checkVersion, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkVersion();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  return (
    <Modal
      isOpen={Boolean(needRefresh)}
      onClose={() => setNeedRefresh(false)}
      title="Nueva versión disponible"
    >
      <p style={{ margin: 0 }}>
        Hay una actualización lista de <strong>DY Planner</strong>. ¿Querés aplicarla ahora?
      </p>
      <div className="modal-actions">
        <button type="button" className="btn btn-secondary" onClick={() => setNeedRefresh(false)}>
          Más tarde
        </button>
        <button type="button" className="btn btn-primary" onClick={() => updateServiceWorker(true)}>
          Actualizar ahora
        </button>
      </div>
    </Modal>
  );
}
