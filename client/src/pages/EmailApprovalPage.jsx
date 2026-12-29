import { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { CheckCircle2, XCircle, AlertTriangle, Loader2 } from 'lucide-react';
import { plannerApi } from '../services/api';
import { RichTextContent } from '../components/RichTextContent';
import { PriorityBadge } from '../components/Badges';

export function EmailApprovalPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const initialAction = searchParams.get('accion') === 'rechazar' ? 'rechazar' : 'aprobar';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState(null);
  const [accion, setAccion] = useState(initialAction);
  const [comentario, setComentario] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [doneResult, setDoneResult] = useState(null);

  useEffect(() => {
    if (!token) {
      setError('Falta el token de autorización en el enlace.');
      setLoading(false);
      return;
    }
    let active = true;
    plannerApi.verifyEmailApproval(token)
      .then((data) => {
        if (!active) return;
        setInfo(data);
      })
      .catch((err) => {
        if (!active) return;
        setError(err?.response?.data?.error || 'El enlace de autorización no es válido.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [token]);

  const handleConfirm = async (e) => {
    e.preventDefault();
    if (accion === 'rechazar' && comentario.trim().length < 3) {
      setError('Indicá el motivo de la desaprobación (mínimo 3 caracteres).');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const res = await plannerApi.respondEmailApproval({
        token,
        accion,
        comentario: comentario.trim()
      });
      setDoneResult(res);
    } catch (err) {
      setError(err?.response?.data?.error || 'No se pudo registrar tu decisión.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, background: 'var(--background)' }}>
      <div className="card" style={{ width: '100%', maxWidth: 620 }} data-testid="email-approval-page">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16, borderBottom: '1px solid var(--border)', paddingBottom: 12 }}>
          <img src="/logo.png" alt="Don Yeyo" style={{ width: 36, height: 36, borderRadius: 8 }} />
          <div>
            <div style={{ fontWeight: 800, color: 'var(--text-strong)' }}>DY Planner · Autorización de Solicitud</div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Don Yeyo S.A.</div>
          </div>
        </div>

        {loading && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '20px 0', color: 'var(--text-muted)' }}>
            <Loader2 size={18} className="spin" /> Validando enlace de autorización...
          </div>
        )}

        {!loading && doneResult && (
          <div data-testid="email-approval-done">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10, color: doneResult.accion === 'aprobar' ? '#047857' : '#b91c1c' }}>
              {doneResult.accion === 'aprobar' ? <CheckCircle2 size={24} /> : <XCircle size={24} />}
              <h2 style={{ margin: 0, fontSize: '1.15rem' }}>
                {doneResult.accion === 'aprobar' ? 'Solicitud aprobada' : 'Solicitud desaprobada'}
              </h2>
            </div>
            <p style={{ marginTop: 0 }}>
              Tu decisión sobre <strong>{doneResult.solicitud?.codigo} · {doneResult.solicitud?.titulo}</strong> fue registrada correctamente.
            </p>
            <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
              Estado de aprobación actual: <strong>{doneResult.estado_aprobacion_solicitud}</strong>.
            </p>
            <Link to="/" className="btn btn-secondary btn-sm">Ir al portal</Link>
          </div>
        )}

        {!loading && !doneResult && !info && error && (
          <div className="alert-box alert-warning">
            <AlertTriangle size={18} />
            <span>{error}</span>
          </div>
        )}

        {!loading && !doneResult && info && (
          <>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: 4 }}>
                Hola <strong>{info.autorizador?.nombre}</strong> ({info.autorizador?.email})
              </div>
              <h2 style={{ margin: '0 0 6px', fontSize: '1.2rem' }}>
                {info.solicitud?.codigo} · {info.solicitud?.titulo}
              </h2>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: '0.82rem', marginBottom: 10 }}>
                <span><strong>Solicitante:</strong> {info.solicitud?.solicitante_nombre}</span>
                <PriorityBadge value={info.solicitud?.prioridad_usuario} prefix="Prioridad" />
                <span className="badge badge-muted">
                  {info.solicitud?.modo_aprobacion === 'todos' ? 'Todos deben aprobar' : 'Al menos uno debe aprobar'}
                </span>
              </div>
              <div style={{ padding: 12, borderRadius: 10, background: 'var(--surface-hover)', fontSize: '0.88rem', maxHeight: 280, overflowY: 'auto' }}>
                <RichTextContent text={info.solicitud?.descripcion} emailApprovalToken={token} />
              </div>
            </div>

            {!info.valido ? (
              <div className="alert-box alert-info" data-testid="email-already-decided-notice">
                <AlertTriangle size={18} />
                <span>
                  {info.usado
                    ? `Ya determinaste un estado (${info.estado_autorizador === 'aprobada' ? 'Aprobada' : 'Rechazada'}) para esta solicitud. Si cambiaste de opinión y necesitás modificarlo, comunicate con el equipo de Sistemas para reabrir el caso.`
                    : info.expirado
                      ? 'Este enlace de autorización expiró. Solicitá al equipo de Sistemas que reenvíe la notificación.'
                      : `Esta solicitud ya tiene un estado determinado (${info.solicitud?.estado_aprobacion === 'aprobada' ? 'Aprobada' : info.solicitud?.estado_aprobacion === 'rechazada' ? 'Rechazada' : info.solicitud?.estado_aprobacion}). Si necesitás modificarlo, comunicate con el equipo de Sistemas para reabrir el caso.`}
                </span>
              </div>
            ) : (
              <form onSubmit={handleConfirm}>
                <div style={{ display: 'flex', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={`btn ${accion === 'aprobar' ? 'btn-success' : 'btn-secondary'}`}
                    onClick={() => { setAccion('aprobar'); setError(''); }}
                    data-testid="email-select-approve"
                  >
                    <CheckCircle2 size={16} /> Aprobar solicitud
                  </button>
                  <button
                    type="button"
                    className={`btn ${accion === 'rechazar' ? 'btn-danger' : 'btn-secondary'}`}
                    onClick={() => { setAccion('rechazar'); setError(''); }}
                    data-testid="email-select-reject"
                  >
                    <XCircle size={16} /> Desaprobar
                  </button>
                </div>

                <div className="form-field" style={{ marginBottom: 12 }}>
                  <label className="form-label" htmlFor="email-approval-comment">
                    {accion === 'rechazar' ? 'Motivo de la desaprobación * (obligatorio)' : 'Comentario (opcional)'}
                  </label>
                  <textarea
                    id="email-approval-comment"
                    className="form-control"
                    rows={3}
                    value={comentario}
                    onChange={(e) => setComentario(e.target.value)}
                    placeholder={accion === 'rechazar' ? 'Explicá brevemente el motivo del rechazo...' : 'Podés agregar una nota para el solicitante y Sistemas...'}
                    required={accion === 'rechazar'}
                  />
                </div>

                {error && (
                  <div style={{ color: 'var(--alert-danger-text)', fontSize: '0.84rem', marginBottom: 10 }}>
                    {error}
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="submit"
                    className={`btn ${accion === 'aprobar' ? 'btn-success' : 'btn-danger'}`}
                    disabled={submitting}
                    data-testid="email-approval-submit"
                  >
                    {submitting
                      ? 'Confirmando...'
                      : accion === 'aprobar'
                        ? 'Confirmar aprobación'
                        : 'Confirmar desaprobación'}
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}
