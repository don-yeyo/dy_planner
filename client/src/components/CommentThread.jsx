import { useRef, useState } from 'react';
import { Bold, Underline, Paperclip, Send, Lock, Download, X, History } from 'lucide-react';
import { plannerApi } from '../services/api';
import { useDialog } from '../config/DialogContext';
import { formatHumanDateTime } from '../utils/dates';
import { RichTextContent } from './RichTextContent';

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
  const { showAlert } = useDialog();
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);

  const [text, setText] = useState('');
  const [tipoNovedad, setTipoNovedad] = useState(isSystemsTeam ? 'respuesta_sistemas' : 'mensaje_usuario');
  const [files, setFiles] = useState([]);
  const [sending, setSending] = useState(false);

  const hiddenCount = Math.max(0, Number(totalCount || 0) - novedades.length);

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

  const handleRemoveFile = (idx) => {
    setFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    const clean = text.trim();
    if (!clean && files.length === 0) return;

    setSending(true);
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
        const fd = new FormData();
        fd.append('novedad_id', String(novedad.id));
        files.forEach((f) => fd.append('files', f));
        await plannerApi.uploadAdjuntos(solicitudId, fd);
      }

      setText('');
      setFiles([]);
      await onCommentAdded?.();
    } catch (err) {
      await showAlert({
        title: 'Error al enviar comentario',
        message: err?.response?.data?.error || err.message,
        variant: 'error'
      });
    } finally {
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
          {novedades.map((nov) => (
            <div
              key={nov.id}
              className={`comment-item ${nov.visibilidad === 'interna' ? 'internal' : ''}`}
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
                <span className="comment-date">{formatHumanDateTime(nov.creado_en)}</span>
              </div>

              <div className="comment-body">
                <RichTextContent text={nov.contenido} />
              </div>

              {nov.url_referencia && (
                <div style={{ marginTop: 4, fontSize: '0.78rem' }}>
                  <a href={nov.url_referencia} target="_blank" rel="noreferrer" style={{ color: '#2563eb' }}>
                    {nov.url_referencia}
                  </a>
                </div>
              )}

              {Array.isArray(nov.adjuntos) && nov.adjuntos.length > 0 && (
                <div className="comment-attachments">
                  {nov.adjuntos.map((adj) => (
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
                  ))}
                </div>
              )}
            </div>
          ))}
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
          placeholder="Escribir un comentario... (Ctrl+B negrita, Ctrl+U subrayado)"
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
