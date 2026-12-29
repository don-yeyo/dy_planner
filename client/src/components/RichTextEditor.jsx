import { useEffect, useRef } from 'react';
import { Bold, Underline, Heading, List, ListOrdered, Table2, RemoveFormatting, ImagePlus } from 'lucide-react';
import { sanitizeRichHtml, stripHtmlToText, hasRichContent } from '../utils/richHtml';
import { extractClipboardImages, compressClipboardImage } from '../utils/clipboardImage';

const SAFE_COLORS = [
  { label: 'Por defecto', value: '' },
  { label: 'Azul Don Yeyo', value: '#0d2c5c' },
  { label: 'Rojo énfasis', value: '#dc2626' },
  { label: 'Ámbar aviso', value: '#b45309' },
  { label: 'Verde OK', value: '#047857' },
  { label: 'Violeta', value: '#6d28d9' },
  { label: 'Gris nota', value: '#475569' }
];

function escapeAttr(val = '') {
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function RichTextEditor({
  id,
  value = '',
  onChange,
  placeholder = 'Describí los detalles...',
  minHeight = 260,
  ariaLabel = 'Descripción',
  required = false,
  enableImagePaste = false,
  onInlineImagesChange = null,
  maxInlineImages = 8,
  compact = false,
  onCtrlEnter = null
}) {
  const editorRef = useRef(null);
  const imageInputRef = useRef(null);
  const lastHtmlRef = useRef('');
  const pendingMapRef = useRef(new Map());

  useEffect(() => {
    const map = pendingMapRef.current;
    return () => {
      map.forEach((item) => {
        if (item?.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
      map.clear();
    };
  }, []);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const incoming = String(value ?? '');
    if (incoming !== lastHtmlRef.current) {
      const normalized = sanitizeRichHtml(incoming, { allowPendingInline: enableImagePaste });
      el.innerHTML = normalized;
      lastHtmlRef.current = normalized;
    }
  }, [value, enableImagePaste]);

  const syncPendingImages = (cleanedHtml) => {
    if (!enableImagePaste) return;
    const map = pendingMapRef.current;
    let changed = false;
    for (const [key, item] of map.entries()) {
      if (!cleanedHtml.includes(`data-inline-key="${key}"`)) {
        if (item?.previewUrl) URL.revokeObjectURL(item.previewUrl);
        map.delete(key);
        changed = true;
      }
    }
    if (changed || onInlineImagesChange) {
      onInlineImagesChange?.(Array.from(map.values()));
    }
  };

  const emitChange = () => {
    const el = editorRef.current;
    if (!el) return;
    const cleaned = sanitizeRichHtml(el.innerHTML, { allowPendingInline: enableImagePaste });
    const nextVal = hasRichContent(cleaned) ? cleaned : '';
    lastHtmlRef.current = nextVal;
    syncPendingImages(nextVal);
    onChange?.(nextVal);
  };

  const exec = (cmd, arg = null) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    document.execCommand(cmd, false, arg);
    emitChange();
  };

  const insertTable = () => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    document.execCommand(
      'insertHTML',
      false,
      '<table><thead><tr><th>Columna 1</th><th>Columna 2</th></tr></thead><tbody><tr><td>Dato 1</td><td>Dato 2</td></tr></tbody></table><p><br /></p>'
    );
    emitChange();
  };

  const insertImageFiles = async (rawFiles) => {
    const el = editorRef.current;
    if (!el || !enableImagePaste || !rawFiles || rawFiles.length === 0) return;

    const map = pendingMapRef.current;
    const remaining = Math.max(0, maxInlineImages - map.size);
    if (remaining <= 0) return;

    const toProcess = rawFiles.slice(0, remaining);
    const fragments = [];
    for (const rawFile of toProcess) {
      const compressed = await compressClipboardImage(rawFile);
      const key = `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const previewUrl = URL.createObjectURL(compressed);
      const alt = compressed.name || 'Captura adjunta';
      map.set(key, { key, file: compressed, previewUrl, alt });
      fragments.push(
        `<p><img data-inline-key="${key}" src="${previewUrl}" alt="${escapeAttr(alt)}" /></p><p><br /></p>`
      );
    }

    el.focus();
    const inserted = document.execCommand('insertHTML', false, fragments.join(''));
    if (!inserted) {
      el.insertAdjacentHTML('beforeend', fragments.join(''));
    }
    emitChange();
  };

  const handleImageInputChange = async (e) => {
    const picked = Array.from(e.target.files || []).filter((f) => String(f.type || '').startsWith('image/'));
    e.target.value = '';
    if (picked.length > 0) {
      await insertImageFiles(picked);
    }
  };

  const handlePaste = (e) => {
    if (enableImagePaste) {
      const pastedImages = extractClipboardImages(e.clipboardData);
      if (pastedImages.length > 0) {
        e.preventDefault();
        insertImageFiles(pastedImages);
        return;
      }
    }

    const html = e.clipboardData?.getData('text/html');
    const plain = e.clipboardData?.getData('text/plain');
    if (html) {
      e.preventDefault();
      const safe = sanitizeRichHtml(html, { allowPendingInline: false });
      document.execCommand('insertHTML', false, safe);
      emitChange();
    } else if (plain !== undefined) {
      e.preventDefault();
      document.execCommand('insertText', false, plain);
      emitChange();
    }
  };

  const handleKeyDown = (e) => {
    if (onCtrlEnter && (e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      onCtrlEnter();
    }
  };

  const isEmpty = !hasRichContent(value) && stripHtmlToText(value).length === 0;

  return (
    <div className={`rte-wrapper ${compact ? 'rte-compact' : ''}`} data-testid={id ? `${id}-rte` : 'rich-text-editor'}>
      <div className="rte-toolbar" role="toolbar" aria-label="Formato de texto">
        <div className="rte-group">
          <button
            type="button"
            className="rte-btn"
            title="Titular"
            aria-label="Aplicar titular"
            onClick={() => exec('formatBlock', 'H3')}
          >
            <Heading size={14} />
          </button>
          <button
            type="button"
            className="rte-btn"
            title="Párrafo normal"
            aria-label="Aplicar párrafo normal"
            onClick={() => exec('formatBlock', 'P')}
          >
            P
          </button>
        </div>
        <span className="rte-sep" />
        <div className="rte-group">
          <button
            type="button"
            className="rte-btn"
            title="Negrita"
            aria-label="Negrita"
            onClick={() => exec('bold')}
          >
            <Bold size={14} />
          </button>
          <button
            type="button"
            className="rte-btn"
            title="Subrayado"
            aria-label="Subrayado"
            onClick={() => exec('underline')}
          >
            <Underline size={14} />
          </button>
        </div>
        <span className="rte-sep" />
        <div className="rte-colors" title="Color de texto">
          {SAFE_COLORS.map((c) => (
            <button
              key={c.label}
              type="button"
              className="rte-color-dot"
              title={c.label}
              aria-label={`Color ${c.label}`}
              style={{
                background: c.value || 'transparent',
                borderColor: c.value ? 'rgba(0,0,0,0.18)' : 'var(--border)'
              }}
              onClick={() => (c.value ? exec('foreColor', c.value) : exec('removeFormat'))}
            />
          ))}
        </div>
        <span className="rte-sep" />
        <div className="rte-group">
          <button
            type="button"
            className="rte-btn"
            title="Lista con viñetas"
            aria-label="Lista con viñetas"
            onClick={() => exec('insertUnorderedList')}
          >
            <List size={14} />
          </button>
          <button
            type="button"
            className="rte-btn"
            title="Lista numerada"
            aria-label="Lista numerada"
            onClick={() => exec('insertOrderedList')}
          >
            <ListOrdered size={14} />
          </button>
          <button
            type="button"
            className="rte-btn"
            title="Insertar tabla"
            aria-label="Insertar tabla"
            onClick={insertTable}
          >
            <Table2 size={14} />
          </button>
          {enableImagePaste && (
            <>
              <button
                type="button"
                className="rte-btn"
                title="Insertar captura o imagen"
                aria-label="Insertar imagen"
                onClick={() => imageInputRef.current?.click()}
              >
                <ImagePlus size={14} />
              </button>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                multiple
                hidden
                onChange={handleImageInputChange}
              />
            </>
          )}
          <button
            type="button"
            className="rte-btn"
            title="Limpiar formato"
            aria-label="Limpiar formato"
            onClick={() => exec('removeFormat')}
          >
            <RemoveFormatting size={14} />
          </button>
        </div>
      </div>

      <div
        id={id}
        ref={editorRef}
        className={`rte-surface ${isEmpty ? 'is-empty' : ''}`}
        style={{ minHeight }}
        contentEditable
        role="textbox"
        aria-multiline="true"
        aria-label={ariaLabel}
        aria-required={required ? 'true' : undefined}
        data-placeholder={placeholder}
        suppressContentEditableWarning
        onInput={emitChange}
        onBlur={emitChange}
        onPaste={handlePaste}
        onKeyDown={handleKeyDown}
      />

      {enableImagePaste && !compact && (
        <div className="rte-paste-hint">
          Tip: podés pegar capturas de pantalla directamente con Ctrl+V.
        </div>
      )}
    </div>
  );
}
