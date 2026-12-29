import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, X, ImageOff } from 'lucide-react';
import { plannerApi } from '../services/api';

export function InlineAttachmentImage({
  adjuntoId,
  alt = 'Captura adjunta',
  emailApprovalToken = null,
  compact = false
}) {
  const [objectUrl, setObjectUrl] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    let active = true;
    let localUrl = null;
    setLoading(true);
    setFailed(false);

    const request = emailApprovalToken
      ? plannerApi.downloadEmailApprovalAdjunto(adjuntoId, emailApprovalToken)
      : plannerApi.downloadAdjunto(adjuntoId);

    request
      .then((res) => {
        if (!active) return;
        localUrl = URL.createObjectURL(res.data);
        setObjectUrl(localUrl);
      })
      .catch(() => {
        if (!active) return;
        setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (localUrl) URL.revokeObjectURL(localUrl);
    };
  }, [adjuntoId, emailApprovalToken]);

  useEffect(() => {
    if (!lightboxOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen]);

  const handleDownload = (e) => {
    e.stopPropagation();
    if (!objectUrl) return;
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = alt || `captura-${adjuntoId}.png`;
    link.click();
  };

  if (loading) {
    return (
      <span className={`inline-attachment-skeleton ${compact ? 'compact' : ''}`} aria-label="Cargando captura...">
        Cargando captura...
      </span>
    );
  }

  if (failed || !objectUrl) {
    return (
      <span className="inline-attachment-error" role="img" aria-label={`No se pudo cargar ${alt}`}>
        <ImageOff size={14} /> No se pudo cargar la captura ({alt})
      </span>
    );
  }

  return (
    <>
      <button
        type="button"
        className={`inline-attachment-trigger ${compact ? 'compact' : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          setLightboxOpen(true);
        }}
        title="Clic para ampliar captura"
        data-testid={`inline-img-${adjuntoId}`}
      >
        <img
          src={objectUrl}
          alt={alt}
          className={compact ? 'inline-attachment-compact' : 'inline-attachment-img'}
        />
      </button>

      {lightboxOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="lightbox-overlay"
          role="dialog"
          aria-modal="true"
          aria-label={alt}
          onClick={() => setLightboxOpen(false)}
          data-testid="image-lightbox"
        >
          <div className="lightbox-toolbar" onClick={(e) => e.stopPropagation()}>
            <span className="lightbox-title">{alt}</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleDownload}
              >
                <Download size={14} /> Descargar
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setLightboxOpen(false)}
                aria-label="Cerrar vista ampliada"
              >
                <X size={16} />
              </button>
            </div>
          </div>
          <div className="lightbox-content" onClick={(e) => e.stopPropagation()}>
            <img src={objectUrl} alt={alt} className="lightbox-img" />
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
