import { useEffect } from 'react';

let openOverlayCount = 0;

/**
 * Bloquea el scroll del documento (html y body) mientras algún overlay
 * (Drawer o Modal) permanezca abierto, soportando múltiples overlays anidados.
 */
export function useBodyScrollLock(isOpen) {
  useEffect(() => {
    if (!isOpen) return undefined;
    openOverlayCount += 1;
    if (openOverlayCount === 1) {
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
    }
    return () => {
      openOverlayCount = Math.max(0, openOverlayCount - 1);
      if (openOverlayCount === 0) {
        document.documentElement.style.overflow = '';
        document.body.style.overflow = '';
      }
    };
  }, [isOpen]);
}
