import { Fragment } from 'react';
import { isLikelyHtml, sanitizeRichHtml } from '../utils/richHtml';
import { InlineAttachmentImage } from './InlineAttachmentImage';

const INLINE_IMG_TOKEN_RE = /(<img\b[^>]*data-adjunto-id="\d+"[^>]*\/?>)/gi;

function parseInlineImgAttrs(imgTag) {
  const idMatch = imgTag.match(/data-adjunto-id="(\d+)"/i);
  if (!idMatch) return null;
  const altMatch = imgTag.match(/alt="([^"]*)"/i);
  const altRaw = altMatch ? altMatch[1] : 'Captura adjunta';
  const alt = altRaw
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
  return { id: Number(idMatch[1]), alt: alt || 'Captura adjunta' };
}

/**
 * Renderiza HTML enriquecido previamente sanitizado con whitelist estricta
 * (sin scripts, handlers ni tipografías externas), o texto plano con
 * **negrita** y __subrayado__ usando elementos React.
 * Las etiquetas <img data-adjunto-id="N" /> se renderizan mediante
 * InlineAttachmentImage (descarga autenticada + lightbox).
 */
export function RichTextContent({ text = '', emailApprovalToken = null }) {
  const raw = String(text ?? '');
  if (!raw) return null;

  if (isLikelyHtml(raw)) {
    const safeHtml = sanitizeRichHtml(raw);
    if (safeHtml.includes('data-adjunto-id="')) {
      const segments = safeHtml.split(INLINE_IMG_TOKEN_RE).filter((seg) => seg !== '');
      return (
        <div className="rich-html-view">
          {segments.map((seg, idx) => {
            const parsed = seg.startsWith('<img') ? parseInlineImgAttrs(seg) : null;
            if (parsed) {
              return (
                <InlineAttachmentImage
                  key={`img-${parsed.id}-${idx}`}
                  adjuntoId={parsed.id}
                  alt={parsed.alt}
                  emailApprovalToken={emailApprovalToken}
                />
              );
            }
            return (
              <div
                key={`html-${idx}`}
                dangerouslySetInnerHTML={{ __html: seg }}
              />
            );
          })}
        </div>
      );
    }

    return (
      <div
        className="rich-html-view"
        dangerouslySetInnerHTML={{ __html: safeHtml }}
      />
    );
  }

  const lines = raw.split('\n');
  const tokenRegex = /(\*\*[\s\S]+?\*\*|__[\s\S]+?__)/g;

  return (
    <>
      {lines.map((line, lineIdx) => {
        const parts = line.split(tokenRegex).filter((p) => p !== '');
        return (
          <Fragment key={`l-${lineIdx}`}>
            {parts.map((part, partIdx) => {
              if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
                return <strong key={`p-${partIdx}`}>{part.slice(2, -2)}</strong>;
              }
              if (part.startsWith('__') && part.endsWith('__') && part.length > 4) {
                return <u key={`p-${partIdx}`}>{part.slice(2, -2)}</u>;
              }
              return <Fragment key={`p-${partIdx}`}>{part}</Fragment>;
            })}
            {lineIdx < lines.length - 1 && <br />}
          </Fragment>
        );
      })}
    </>
  );
}
