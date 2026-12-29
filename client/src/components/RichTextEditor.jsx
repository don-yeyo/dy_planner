import { useEffect, useRef } from 'react';
import { Bold, Underline, Heading, List, ListOrdered, Table2, RemoveFormatting } from 'lucide-react';
import { sanitizeRichHtml, stripHtmlToText } from '../utils/richHtml';

const SAFE_COLORS = [
  { label: 'Por defecto', value: '' },
  { label: 'Azul Don Yeyo', value: '#0d2c5c' },
  { label: 'Rojo énfasis', value: '#dc2626' },
  { label: 'Ámbar aviso', value: '#b45309' },
  { label: 'Verde OK', value: '#047857' },
  { label: 'Violeta', value: '#6d28d9' },
  { label: 'Gris nota', value: '#475569' }
];

export function RichTextEditor({
  id,
  value = '',
  onChange,
  placeholder = 'Describí los detalles...',
  minHeight = 260,
  ariaLabel = 'Descripción',
  required = false
}) {
  const editorRef = useRef(null);
  const lastHtmlRef = useRef('');

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const incoming = String(value ?? '');
    if (incoming !== lastHtmlRef.current) {
      const normalized = sanitizeRichHtml(incoming);
      el.innerHTML = normalized;
      lastHtmlRef.current = normalized;
    }
  }, [value]);

  const emitChange = () => {
    const el = editorRef.current;
    if (!el) return;
    const cleaned = sanitizeRichHtml(el.innerHTML);
    const hasText = stripHtmlToText(cleaned).length > 0 || /<table\b/i.test(cleaned);
    const nextVal = hasText ? cleaned : '';
    lastHtmlRef.current = nextVal;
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

  const handlePaste = (e) => {
    const html = e.clipboardData?.getData('text/html');
    const plain = e.clipboardData?.getData('text/plain');
    if (html) {
      e.preventDefault();
      const safe = sanitizeRichHtml(html);
      document.execCommand('insertHTML', false, safe);
      emitChange();
    } else if (plain !== undefined) {
      e.preventDefault();
      document.execCommand('insertText', false, plain);
      emitChange();
    }
  };

  const isEmpty = stripHtmlToText(value).length === 0 && !/<table\b/i.test(String(value || ''));

  return (
    <div className="rte-wrapper" data-testid={id ? `${id}-rte` : 'rich-text-editor'}>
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
      />
    </div>
  );
}
