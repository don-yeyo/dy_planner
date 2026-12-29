import { useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { subscribeLoading, getLoadingSnapshot } from '../services/loadingTracker';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';

export function GlobalLoadingModal() {
  const { visible, message, subtitle } = useSyncExternalStore(
    subscribeLoading,
    getLoadingSnapshot,
    getLoadingSnapshot
  );

  useBodyScrollLock(visible);

  if (!visible || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="global-loading-overlay"
      role="alertdialog"
      aria-modal="true"
      aria-busy="true"
      aria-live="assertive"
      data-testid="global-loading-modal"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="global-loading-card">
        <div className="global-loading-spinner" aria-hidden="true" />
        <div className="global-loading-title">{message}</div>
        <div className="global-loading-subtitle">{subtitle}</div>
      </div>
    </div>,
    document.body
  );
}
