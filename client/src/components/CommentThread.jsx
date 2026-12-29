import { useEffect, useMemo, useRef, useState } from 'react';
import { Paperclip, Send, Lock, Download, X, History, Pencil, Check } from 'lucide-react';
import { plannerApi } from '../services/api';
import { useAuth } from '../config/AuthContext';
import { useDialog } from '../config/DialogContext';
import { formatHumanDateTime } from '../utils/dates';
import { RichTextContent } from './RichTextContent';
import { RichTextEditor } from './RichTextEditor';
import { InlineAttachmentImage } from './InlineAttachmentImage';
import { uploadAndReplaceInlineImagesForNovedad } from '../utils/clipboardImage';
import { uploadFilesSequentially, formatUploadError, getUploadMaxSizeMb } from '../utils/attachmentUpload';
import { hasRichContent, stripHtmlToText } from '../utils/richHtml';
import { beginLoading, updateLoading, endLoading } from '../services/loadingTracker';
import { buildAuthorColorMap, getCommentBorderColor } from '../utils/authorColors';
import {
  NOVEDAD_TIPO_EVENT,
  getStoredSystemsNovedadTipo,
  saveStoredSystemsNovedadTipo,
  confirmPublicNovedadIfNeeded
} from '../utils/novedadTipoPrefs';

const SYSTEM_NOV_TYPES = new Set(['sistema', 'cambio_estado', 'aprobacion']);
const EDIT_WINDOW_MS = 6 * 60 * 60 * 1000;

function canEditComment(nov, currentUserId) {
  if (!nov || !currentUserId) return false;
  if (SYSTEM_NOV_TYPES.has(nov.tipo_novedad)) return false;
  if (Number(nov.autor_id) !== Number(currentUserId)) return false;
  const createdMs = new Date(nov.creado_en).getTime();
  if (!Number.isFinite(createdMs)) return false;
  return Date.now() - createdMs <= EDIT_WINDOW_MS;
}

function isCommentEdited(nov) {
  if (nov.editado) return true;
  if (!nov.actualizado_en || !nov.creado_en) return false;
  return new Date(nov.actualizado_en).getTime() - new Date(nov.creado_en).getTime() > 1500;
}

export function CommentThread({
  solicitudId,
  novedades = [],
  totalCount = 0,
  allLoaded = false,
  loadingOlder = false,
  onLoadOlder = null,
  onCommentAdded = null,
  isSystemsTeam = false,
  compact = false
}) {
  const { user } = useAuth();
  const { showAlert, showConfirm } = useDialog();
  const fileInputRef = useRef(null);

  const [text, setText] = useState('');
  const [inlineImages, setInlineImages] = useState([]);
  const [tipoNovedad, setTipoNovedad] = useState(() =>
    isSystemsTeam ? getStoredSystemsNovedadTipo('respuesta_sistemas') : 'mensaje_usuario'
  );
  const [files, setFiles] = useState([]);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!isSystemsTeam) {
      setTipoNovedad('mensaje_usuario');
      return undefined;
    }
    setTipoNovedad(getStoredSystemsNovedadTipo('respuesta_sistemas'));
    const onTipoChanged = (e) => {
      if (e?.detail) setTipoNovedad(e.detail);
    };
    window.addEventListener(NOVEDAD_TIPO_EVENT, onTipoChanged);
    return () => window.removeEventListener(NOVEDAD_TIPO_EVENT, onTipoChanged);
  }, [isSystemsTeam]);

  const [editingNovId, setEditingNovId] = useState(null);
  const [editingText, setEditingText] = useState('');
  const [editingInlineImages, setEditingInlineImages] = useState([]);
  const [savingEdit, setSavingEdit] = useState(false);

  const handleSaveEdit = async (novId) => {
    const hasText = hasRichContent(editingText);
    const hasImgs = editingInlineImages.length > 0 && /data-inline-key="/i.test(editingText);
    if (!hasText && !hasImgs) return;
    setSavingEdit(true);
    const loaderId = beginLoading('Actualizando comentario...', { immediate: true });
    try {
      const initial = stripHtmlToText(editingText).length > 0 ? editingText.trim() : '<p>Captura adjunta.</p>';
      await plannerApi.updateNovedad(solicitudId, novId, { contenido: initial });
      if (hasImgs) {
        updateLoading(loaderId, { message: 'Subiendo capturas...' });
        await uploadAndReplaceInlineImagesForNovedad({
          solicitudId,
          novedadId: novId,
          html: editingText,
          inlineImages: editingInlineImages,
          api: plannerApi
        });
      }
      setEditingNovId(null);
      setEditingText('');
      setEditingInlineImages([]);
      endLoading(loaderId);
      await onCommentAdded?.();
    } catch (err) {
      endLoading(loaderId);
      await showAlert({
        title: 'No se pudo editar el comentario',
        message: err?.response?.data?.error || err.message,
        variant: 'warning'
      });
    } finally {
      endLoading(loaderId);
      setSavingEdit(false);
    }
  };

  const hiddenCount = Math.max(0, Number(totalCount || 0) - novedades.length);
  const authorColorMap = useMemo(() => buildAuthorColorMap(novedades), [novedades]);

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

  const handleFileChange = async (e) => {
    const incoming = Array.from(e.target.files || []);
    e.target.value = '';
    if (incoming.length === 0) return;
    const maxMb = getUploadMaxSizeMb();
    const valid = [];
    for (const file of incoming) {
      if (file.size > maxMb * 1024 * 1024) {
        await showAlert({
          title: 'Archivo demasiado grande',
          message: `"${file.name}" supera el límite de ${maxMb} MB.`,
          variant: 'warning'
        });
        continue;
      }
      valid.push(file);
    }
    if (valid.length > 0) {
      setFiles((prev) => [...prev, ...valid].slice(0, 5));
    }
  };

  const handleRemoveFile = (idx) => {
    setFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  const hasComposerContent =
    hasRichContent(text) ||
    (inlineImages.length > 0 && /data-inline-key="/i.test(text)) ||
    files.length > 0;

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    if (!hasComposerContent || sending) return;

    const confirmed = await confirmPublicNovedadIfNeeded({
      isSystemsTeam,
      tipoNovedad,
      showConfirm
    });
    if (!confirmed) return;

    const hasText = stripHtmlToText(text).length > 0 || /<table\b/i.test(text);
    const hasImgs = inlineImages.length > 0 && /data-inline-key="/i.test(text);

    setSending(true);
    const loaderId = beginLoading('Enviando comentario...', { immediate: true });
    try {
      const contenido = hasText
        ? text.trim()
        : hasImgs
          ? '<p>Captura adjunta.</p>'
          : `(Archivo adjunto: ${files.map((f) => f.name).join(', ')})`;
      const effectiveTipo = isSystemsTeam ? tipoNovedad : 'mensaje_usuario';
      const { novedad } = await plannerApi.addNovedad(solicitudId, {
        tipo_novedad: effectiveTipo,
        visibilidad: effectiveTipo === 'nota_interna' ? 'interna' : 'publica',
        contenido,
        horas_hombre: 0
      });

      if (hasImgs && novedad?.id) {
        updateLoading(loaderId, { message: 'Subiendo capturas de pantalla...' });
        await uploadAndReplaceInlineImagesForNovedad({
          solicitudId,
          novedadId: novedad.id,
          html: text,
          inlineImages,
          api: plannerApi
        });
      }

      if (files.length > 0 && novedad?.id) {
        await uploadFilesSequentially({
          solicitudId,
          files,
          novedadId: novedad.id,
          api: plannerApi,
          onStatus: (message) => updateLoading(loaderId, { message })
        });
      }

      setText('');
      setInlineImages([]);
      setFiles([]);
      endLoading(loaderId);
      await onCommentAdded?.();
    } catch (err) {
      endLoading(loaderId);
      await showAlert({
        title: 'Error al enviar comentario',
        message: formatUploadError(err),
        variant: 'error'
      });
    } finally {
      endLoading(loaderId);
      setSending(false);
    }
  };

  return (
    <div
      className={`comment-thread ${compact ? 'comment-thread-compact' : ''}`}
      onClick={(e) => e.stopPropagation()}
      data-testid={`comment-thread-${solicitudId}`}
    >
      {!allLoaded && hiddenCount > 0 && onLoadOlder && (
        <button
          type="button"
          className="comment-load-older-btn"
          disabled={loadingOlder}
          onClick={onLoadOlder}
          data-testid={`load-older-${solicitudId}`}
        >
          <History size={13} />
          {loadingOlder
            ? 'Cargando novedades anteriores...'
            : `Ver novedades anteriores (${hiddenCount})`}
        </button>
      )}

      {novedades.length > 0 && (
        <div className="comment-list">
          {novedades.map((nov) => {
            const borderColor = getCommentBorderColor(nov, authorColorMap);
            const visibleAdjuntos = (nov.adjuntos || []).filter((a) => !a.es_inline);
            return (
              <div
                key={nov.id}
                className={`comment-item ${nov.visibilidad === 'interna' ? 'internal' : ''}`}
                style={borderColor ? { borderLeftColor: borderColor } : undefined}
                data-testid={`comment-item-${nov.id}`}
              >
                <div className="comment-item-header">
                  <span className="comment-author">
                    {nov.autor_nombre}
                    {nov.visibilidad === 'interna' && (
                      <span className="badge badge-alta" style={{ marginLeft: 6, fontSize: '0.68rem', padding: '1px 6px' }}>
                        <Lock size={10} /> Privada
                      </span>
                    )}
                  </span>
                  <span className="comment-date" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <span>
                      {formatHumanDateTime(nov.creado_en)}
                      {isCommentEdited(nov) && <span className="comment-edited-tag">(editado)</span>}
                    </span>
                    {canEditComment(nov, user?.id) && editingNovId !== nov.id && (
                      <button
                        type="button"
                        className="comment-edit-btn"
                        data-testid={`edit-comment-${nov.id}`}
                        onClick={() => {
                          setEditingNovId(nov.id);
                          setEditingText(nov.contenido || '');
                          setEditingInlineImages([]);
                        }}
                        title="Editar comentario (disponible hasta 6 hs)"
                      >
                        <Pencil size={11} /> Editar
                      </button>
                    )}
                  </span>
                </div>

                {editingNovId === nov.id ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                    <RichTextEditor
                      id={`edit-comment-rte-${nov.id}`}
                      compact
                      enableImagePaste
                      minHeight={72}
                      ariaLabel="Editar comentario"
                      value={editingText}
                      onChange={setEditingText}
                      onInlineImagesChange={setEditingInlineImages}
                      onCtrlEnter={() => handleSaveEdit(nov.id)}
                    />
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', alignItems: 'center' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setEditingNovId(null);
                          setEditingInlineImages([]);
                        }}
                        disabled={savingEdit}
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        data-testid={`save-edit-comment-${nov.id}`}
                        onClick={() => handleSaveEdit(nov.id)}
                        disabled={savingEdit || !hasRichContent(editingText)}
                      >
                        <Check size={13} /> {savingEdit ? 'Guardando...' : 'Guardar'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="comment-body">
                    <RichTextContent text={nov.contenido} />
                  </div>
                )}

                {nov.url_referencia && (
                  <div style={{ marginTop: 4, fontSize: '0.78rem' }}>
                    <a href={nov.url_referencia} target="_blank" rel="noreferrer" style={{ color: '#2563eb' }}>
                      {nov.url_referencia}
                    </a>
                  </div>
                )}

                {visibleAdjuntos.length > 0 && (
                  <div className="comment-attachments">
                    {visibleAdjuntos.map((adj) => {
                      const isImg = String(adj.mime_type || '').startsWith('image/');
                      return isImg ? (
                        <div key={adj.id} className="comment-attachment-image-wrap">
                          <InlineAttachmentImage
                            adjuntoId={adj.id}
                            alt={adj.nombre_original}
                            compact
                          />
                          <button
                            type="button"
                            className="comment-attachment-chip"
                            onClick={() => handleDownload(adj)}
                            title={`Descargar ${adj.nombre_original}`}
                          >
                            <Download size={12} />
                            <span>{adj.nombre_original}</span>
                          </button>
                        </div>
                      ) : (
                        <button
                          key={adj.id}
                          type="button"
                          className="comment-attachment-chip"
                          onClick={() => handleDownload(adj)}
                          title={`Descargar ${adj.nombre_original}`}
                        >
                          <Download size={12} />
                          <span>{adj.nombre_original}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <form className="comment-chat-composer" onSubmit={handleSubmit}>
        {files.length > 0 && (
          <div className="comment-pending-files">
            {files.map((f, idx) => (
              <span key={`${f.name}-${idx}`} className="comment-attachment-chip pending">
                <Paperclip size={11} />
                <span>{f.name}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveFile(idx)}
                  aria-label={`Quitar ${f.name}`}
                  className="comment-chip-remove"
                >
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>
        )}

        <RichTextEditor
          id={`comment-editor-${solicitudId}`}
          compact
          enableImagePaste
          minHeight={compact ? 68 : 96}
          ariaLabel="Escribir comentario"
          placeholder="Escribí un comentario o pegá una captura (Ctrl+V)..."
          value={text}
          onChange={setText}
          onInlineImagesChange={setInlineImages}
          onCtrlEnter={() => handleSubmit()}
        />

        <div className="comment-chat-toolbar">
          <div className="comment-chat-tools">
            <button
              type="button"
              className="comment-tool-btn"
              title="Adjuntar archivos"
              aria-label="Adjuntar archivo"
              onClick={() => fileInputRef.current?.click()}
            >
              <Paperclip size={14} />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              hidden
              onChange={handleFileChange}
            />

            {isSystemsTeam && (
              <select
                className="comment-type-select"
                value={tipoNovedad}
                onChange={(e) => {
                  const val = e.target.value;
                  setTipoNovedad(val);
                  saveStoredSystemsNovedadTipo(val);
                }}
                aria-label="Tipo de comentario"
              >
                <option value="respuesta_sistemas">Respuesta (notifica)</option>
                <option value="avance">Avance (notifica)</option>
                <option value="nota_interna">Nota privada</option>
              </select>
            )}
          </div>

          <button
            type="submit"
            className="btn btn-primary btn-sm"
            disabled={sending || !hasComposerContent}
            data-testid={`send-comment-${solicitudId}`}
          >
            <Send size={13} />
            {sending ? 'Enviando...' : 'Enviar'}
          </button>
        </div>
      </form>
    </div>
  );
}
