import { Fragment } from 'react';

/**
 * Renderiza texto plano enriquecido con **negrita** y __subrayado__
 * usando exclusivamente elementos React (sin dangerouslySetInnerHTML).
 */
export function RichTextContent({ text = '' }) {
  const raw = String(text ?? '');
  if (!raw) return null;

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
