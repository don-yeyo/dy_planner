import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Link2, Download, Check, X, Info } from 'lucide-react';
import { plannerApi } from '../services/api';
import { useAuth } from '../config/AuthContext';
import { useDialog } from '../config/DialogContext';
import { EstadoBadge, PriorityBadge, AprobacionBadge } from '../components/Badges';
import { UserAvatar } from '../components/UserAvatar';
import { CommentThread } from '../components/CommentThread';
import { formatHumanDateTime } from '../utils/dates';
import { RichTextContent } from '../components/RichTextContent';
import { AutorizadoresPanel } from '../components/AutorizadoresPanel';
import { RelacionesList } from '../components/RelacionesList';

export function SolicitudTrackingPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, isSystemsTeam, isGerencia, isLeader, refreshProfile } = useAuth();
  const { showAlert, showPrompt } = useDialog();

  const [sol, setSol] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    try {
      const detail = await plannerApi.getSolicitud(id);
      setSol(detail);
    } catch (err) {
      await showAlert({
        title: 'No disponible',
        message: err?.response?.data?.error || 'No se pudo cargar la solicitud.',
        variant: 'error'
      });
      navigate('/');
    } finally {
      setLoading(false);
    }
  }, [id, navigate, showAlert]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleCopyLink = async () => {
    const url = `${window.location.origin}/tracking/${id}`;
    try {
      await navigator.clipboard.writeText(url);
      await showAlert({
        title: 'Enlace copiado',
        message: `Enlace directo de tracking:\n${url}`,
        variant: 'success'
      });
    } catch {
      await showAlert({
        title: 'Enlace directo',
        message: url,
        variant: 'info'
      });
    }
  };

  const handleDownload = async (adj) => {
    try {
      const res = await plannerApi.downloadAdjunto(adj.id);
      const url = URL.createObjectURL(res.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = adj.nombre_original;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      await showAlert({ title: 'Error', message: 'No se pudo descargar el adjunto.', variant: 'error' });
    }
  };

  const handleAprobar = async (aprobar) => {
    const comentario = await showPrompt({
      title: aprobar ? `Aprobar ${sol.codigo}` : `Rechazar ${sol.codigo}`,
      message: aprobar ? 'Comentario opcional:' : 'Indicá el motivo de rechazo:',
      required: !aprobar
    });
    if (comentario === null) return;
    try {
      if (aprobar) await plannerApi.aprobarSolicitud(sol.id, comentario);
      else await plannerApi.rechazarSolicitud(sol.id, comentario);
      await Promise.all([loadDetail(), refreshProfile?.()]);
    } catch (err) {
      await showAlert({ title: 'Error', message: err?.response?.data?.error || err.message, variant: 'error' });
    }
  };

  if (loading || !sol) {
    return <div className="tracking-shell"><div className="card">Cargando seguimiento...</div></div>;
  }

  const initialAttachments = (sol.adjuntos || []).filter((a) => !a.novedad_id && !a.es_inline);

  const isPendingAutorizador = Boolean(
    sol && (sol.autorizadores || []).some((a) => Number(a.usuario_id) === Number(user?.id) && a.estado === 'pendiente')
  );
  const myDecidedAutorizador = sol
    ? (sol.autorizadores || []).find((a) => Number(a.usuario_id) === Number(user?.id) && a.estado !== 'pendiente')
    : null;
  const externalAlreadyDecided = Boolean(
    !isSystemsTeam &&
    sol &&
    ['aprobada', 'rechazada'].includes(sol.estado_aprobacion) &&
    (isLeader || isGerencia || Number(sol.aprobado_por_id) === Number(user?.id) || Boolean(myDecidedAutorizador))
  );
  const decidedStateLabel =
    (myDecidedAutorizador?.estado || sol?.estado_aprobacion) === 'aprobada' ? 'Aprobada' : 'Rechazada';

  const handleAlreadyDecidedAlert = async () => {
    await showAlert({
      title: 'Estado ya determinado',
      message: `Ya determinaste un estado (${decidedStateLabel}) para esta solicitud. Si necesitás cambiar tu decisión, comunicate con el equipo de Sistemas para reabrir el caso.`,
      variant: 'info'
    });
  };

  return (
    <div className="tracking-shell" data-testid="tracking-page">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <Link to="/" className="btn btn-secondary btn-sm">
          <ArrowLeft size={14} /> Volver
        </Link>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {sol.estado_aprobacion === 'pendiente' && (isLeader || isSystemsTeam || isGerencia || isPendingAutorizador) && (
            <>
              <button type="button" className="btn btn-success btn-sm" onClick={() => handleAprobar(true)}>
                <Check size={14} /> Aprobar
              </button>
              <button type="button" className="btn btn-danger btn-sm" onClick={() => handleAprobar(false)}>
                <X size={14} /> Rechazar
              </button>
            </>
          )}
          {externalAlreadyDecided && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              data-testid="btn-estado-ya-decidido"
              onClick={handleAlreadyDecidedAlert}
            >
              <Info size={14} /> Cambiar estado
            </button>
          )}
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopyLink}>
            <Link2 size={14} /> Copiar enlace
          </button>
        </div>
      </div>

      {externalAlreadyDecided && (
        <div className="alert-box alert-info" data-testid="banner-estado-ya-decidido">
          <Info size={18} />
          <span>
            Ya determinaste un estado (<strong>{decidedStateLabel}</strong>) para esta solicitud. Si necesitás cambiar tu decisión, comunicate con el equipo de Sistemas para reabrir el caso.
          </span>
        </div>
      )}

      <div className="card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
          <span style={{ fontWeight: 800, color: 'var(--primary)', fontSize: '0.95rem' }}>{sol.codigo}</span>
          <EstadoBadge nombre={sol.estado_nombre} color={sol.estado_color} />
          <AprobacionBadge estado={sol.estado_aprobacion} />
        </div>

        <h1 className="page-title" style={{ marginBottom: 8 }}>{sol.titulo}</h1>
        <div style={{ marginTop: 0, marginBottom: 12, fontSize: '0.92rem' }}>
          <RichTextContent text={sol.descripcion} />
        </div>

        <div className="tracking-meta-grid">
          <div className="tracking-meta-box">
            <div className="tracking-meta-label">Área</div>
            <strong>{sol.area_nombre || 'General'}</strong>
          </div>
          <div className="tracking-meta-box">
            <div className="tracking-meta-label">Prioridad Solicitante</div>
            <PriorityBadge value={sol.prioridad_usuario} />
          </div>
          <div className="tracking-meta-box">
            <div className="tracking-meta-label">Prioridad Sistemas</div>
            <PriorityBadge value={sol.prioridad_sistemas} />
          </div>
          <div className="tracking-meta-box">
            <div className="tracking-meta-label">Asignado</div>
            <UserAvatar name={sol.asignado_nombre} size={20} />
          </div>
          <div className="tracking-meta-box">
            <div className="tracking-meta-label">Fecha ingreso</div>
            <span>{formatHumanDateTime(sol.creado_en)}</span>
          </div>
          <div className="tracking-meta-box">
            <div className="tracking-meta-label">Última mod.</div>
            <span>{formatHumanDateTime(sol.actualizado_en)}</span>
          </div>
        </div>

        {(sol.relaciones || []).length > 0 && (
          <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px dashed var(--border)' }}>
            <div className="tracking-meta-label" style={{ marginBottom: 6 }}>Relaciones y Bloqueos</div>
            <RelacionesList relaciones={sol.relaciones} isSystemsTeam={isSystemsTeam} canEdit={false} />
          </div>
        )}

        {(sol.autorizadores || []).length > 0 && (
          <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px dashed var(--border)' }}>
            <AutorizadoresPanel solicitud={sol} canEdit={false} />
          </div>
        )}

        {initialAttachments.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <div className="tracking-meta-label" style={{ marginBottom: 6 }}>Adjuntos de la solicitud</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {initialAttachments.map((adj) => (
                <button
                  key={adj.id}
                  type="button"
                  className="comment-attachment-chip"
                  onClick={() => handleDownload(adj)}
                >
                  <Download size={12} /> {adj.nombre_original}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="card">
        <CommentThread
          solicitudId={sol.id}
          novedades={sol.novedades || []}
          totalCount={(sol.novedades || []).length}
          allLoaded
          onCommentAdded={loadDetail}
          isSystemsTeam={isSystemsTeam}
        />
      </div>
    </div>
  );
}
