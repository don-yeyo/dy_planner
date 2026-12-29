import { useMemo, useRef, useState } from 'react';
import { Bold, Underline, Paperclip, Send, Lock, Download, X, History, Pencil, Check } from 'lucide-react';
import { plannerApi } from '../services/api';
import { useAuth } from '../config/AuthContext';
import { useDialog } from '../config/DialogContext';
import { formatHumanDateTime } from '../utils/dates';
import { RichTextContent } from './RichTextContent';
import { InlineAttachmentImage } from './InlineAttachmentImage';
import { extractClipboardImages, compressClipboardImage } from '../utils/clipboardImage';
import { beginLoading, updateLoading, endLoading } from '../services/loadingTracker';
import { buildAuthorColorMap, getCommentBorderColor } from '../utils/authorColors';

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

function wrapSelection(textarea, marker, currentValue, onChange) {
  if (!textarea) {
    onChange(`${currentValue}${marker}texto${marker}`);
    return;
  }
  const start = textarea.selectionStart ?? currentValue.length;
  const end = textarea.selectionEnd ?? currentValue.length;
  const selected = currentValue.slice(start, end);
  const replacement = selected
    ? `${marker}${selected}${marker}`
    : `${marker}${marker}`;
  const next = `${currentValue.slice(0, start)}${replacement}${currentValue.slice(end)}`;
  onChange(next);

  requestAnimationFrame(() => {
    textarea.focus();
    const cursorPos = selected
      ? start + replacement.length
      : start + marker.length;
    textarea.setSelectionRange(cursorPos, cursorPos);
  });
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
  const { showAlert } = useDialog();
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);
  const editTextareaRef = useRef(null);

  const [text, setText] = useState('');
  const [tipoNovedad, setTipoNovedad] = useState(isSystemsTeam ? 'respuesta_sistemas' : 'mensaje_usuario');
  const [files, setFiles] = useState([]);
  const [sending, setSending] = useState(false);

  const [editingNovId, setEditingNovId] = useState(null);
  const [editingText, setEditingText] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const handleSaveEdit = async (novId) => {
    const clean = editingText.trim();
    if (!clean) return;
    setSavingEdit(true);
    try {
      await plannerApi.updateNovedad(solicitudId, novId, { contenido: clean });
      setEditingNovId(null);
      setEditingText('');
      await onCommentAdded?.();
    } catch (err) {
      await showAlert({
        title: 'No se pudo editar el comentario',
        message: err?.response?.data?.error || err.message,
        variant: 'warning'
      });
    } finally {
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

  const handleFileChange = (e) => {
    const incoming = Array.from(e.target.files || []);
    if (incoming.length > 0) {
      setFiles((prev) => [...prev, ...incoming].slice(0, 5));
    }
    e.target.value = '';
  };

  const handlePaste = async (e) => {
    const pastedImages = extractClipboardImages(e.clipboardData);
    if (pastedImages.length === 0) return;
    e.preventDefault();
    const compressed = [];
    for (const imgFile of pastedImages) {
      compressed.push(await compressClipboardImage(imgFile));
    }
    setFiles((prev) => [...prev, ...compressed].slice(0, 5));
  };

  const handleRemoveFile = (idx) => {
    setFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    const clean = text.trim();
    if (!clean && files.length === 0) return;

    setSending(true);
    const loaderId = beginLoading('Enviando comentario...', { immediate: true });
    try {
      const contenido = clean || `(Archivo adjunto: ${files.map((f) => f.name).join(', ')})`;
      const effectiveTipo = isSystemsTeam ? tipoNovedad : 'mensaje_usuario';
      const { novedad } = await plannerApi.addNovedad(solicitudId, {
        tipo_novedad: effectiveTipo,
        visibilidad: effectiveTipo === 'nota_interna' ? 'interna' : 'publica',
        contenido,
        horas_hombre: 0
      });

      if (files.length > 0) {
        updateLoading(loaderId, { message: 'Subiendo archivos adjuntos...' });
        const fd = new FormData();
        fd.append('novedad_id', String(novedad.id));
        files.forEach((f) => fd.append('files', f));
        await plannerApi.uploadAdjuntos(solicitudId, fd);
      }

      setText('');
      setFiles([]);
      endLoading(loaderId);
      await onCommentAdded?.();
    } catch (err) {
      endLoading(loaderId);
      await showAlert({
        title: 'Error al enviar comentario',
        message: err?.response?.data?.error || err.message,
        variant: 'error'
      });
    } finally {
      endLoading(loaderId);
      setSending(false);
    }
  };

  const handleKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      wrapSelection(textareaRef.current, '**', text, setText);
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'u') {
      e.preventDefault();
      wrapSelection(textareaRef.current, '__', text, setText);
    } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      handleSubmit();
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
                  <textarea
                    ref={editTextareaRef}
                    className="form-control"
                    rows={2}
                    value={editingText}
                    onChange={(e) => setEditingText(e.target.value)}
                    aria-label="Editar comentario"
                  />
                  <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', alignItems: 'center' }}>
                    <button
                      type="button"
                      className="comment-tool-btn"
                      title="Negrita"
                      onClick={() => wrapSelection(editTextareaRef.current, '**', editingText, setEditingText)}
                    >
                      <Bold size={13} />
                    </button>
                    <button
                      type="button"
                      className="comment-tool-btn"
                      title="Subrayado"
                      onClick={() => wrapSelection(editTextareaRef.current, '__', editingText, setEditingText)}
                    >
                      <Underline size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setEditingNovId(null)}
                      disabled={savingEdit}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      data-testid={`save-edit-comment-${nov.id}`}
                      onClick={() => handleSaveEdit(nov.id)}
                      disabled={savingEdit || !editingText.trim()}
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

              {Array.isArray(nov.adjuntos) && nov.adjuntos.length > 0 && (
                <div className="comment-attachments">
                  {nov.adjuntos.map((adj) => {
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

        <textarea
          ref={textareaRef}
          className="comment-chat-input"
          rows={compact ? 1 : 2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          placeholder="Escribí un comentario o pegá una captura (Ctrl+V)..."
          aria-label="Escribir comentario"
          disabled={sending}
        />

        <div className="comment-chat-toolbar">
          <div className="comment-chat-tools">
            <button
              type="button"
              className="comment-tool-btn"
              title="Negrita (Ctrl+B)"
              aria-label="Negrita"
              onClick={() => wrapSelection(textareaRef.current, '**', text, setText)}
            >
              <Bold size={14} />
            </button>
            <button
              type="button"
              className="comment-tool-btn"
              title="Subrayado (Ctrl+U)"
              aria-label="Subrayado"
              onClick={() => wrapSelection(textareaRef.current, '__', text, setText)}
            >
              <Underline size={14} />
            </button>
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
                onChange={(e) => setTipoNovedad(e.target.value)}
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
            disabled={sending || (!text.trim() && files.length === 0)}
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
