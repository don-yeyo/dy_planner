import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('../client/node_modules/@playwright/test');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const manualsDir = path.join(rootDir, 'manuales');
const publicManualsDir = path.join(rootDir, 'client', 'public', 'manuales');
const clientPkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'client', 'package.json'), 'utf8'));
const APP_VERSION = clientPkg.version;
const LOGO_PATH = path.join(rootDir, 'client', 'public', 'logo.png');

const MANUAL_META = [
  { file: '01-manual-solicitante.md', pdf: '01-manual-solicitante.pdf', roleLabel: 'Rol: Solicitante', title: 'Manual de Usuario — Solicitante', subtitle: 'Carga de solicitudes, capturas desde portapapeles y seguimiento tipo chat' },
  { file: '02-manual-responsable.md', pdf: '02-manual-responsable.pdf', roleLabel: 'Rol: Responsable', title: 'Manual de Usuario — Responsable', subtitle: 'Aprobaciones de área, autorizadores múltiples y enlaces firmados por correo' },
  { file: '03-manual-tecnico.md', pdf: '03-manual-tecnico.pdf', roleLabel: 'Rol: Técnico (Hardware, Redes e Infraestructura)', title: 'Manual de Usuario — Técnico', subtitle: 'Operación del equipo Hardware, Redes e Infraestructura' },
  { file: '04-manual-desarrollo.md', pdf: '04-manual-desarrollo.pdf', roleLabel: 'Rol: Desarrollo (Software y Consultoría)', title: 'Manual de Usuario — Desarrollo', subtitle: 'Operación ágil del equipo Software y Consultoría' },
  { file: '05-manual-gerencia.md', pdf: '05-manual-gerencia.pdf', roleLabel: 'Rol: Gerencia', title: 'Manual de Usuario — Gerencia', subtitle: 'Visión ejecutiva multi-equipo, solo lectura y aprobaciones transversales' },
  { file: '06-manual-sysadmin.md', pdf: '06-manual-sysadmin.pdf', roleLabel: 'Rol: Sysadmin', title: 'Manual de Usuario — Sysadmin', subtitle: 'Configuración global, usuarios, catálogos, auditoría y Zona de Peligro' }
];

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function imgToDataUri(imgPath) {
  if (!fs.existsSync(imgPath)) return null;
  const ext = path.extname(imgPath).toLowerCase();
  const mime = ext === '.svg' ? 'image/svg+xml' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
  const b64 = fs.readFileSync(imgPath).toString('base64');
  return `data:${mime};base64,${b64}`;
}

function formatInline(raw = '', baseDir = manualsDir) {
  let text = escapeHtml(raw);

  // Code spans first (protect from bold/italic parsing)
  const codeTokens = [];
  text = text.replace(/`([^`]+)`/g, (_m, code) => {
    const idx = codeTokens.push(`<code>${code}</code>`) - 1;
    return `@@CODE_${idx}@@`;
  });

  // Links [label](url)
  text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label, href) => {
    const safeHref = href.startsWith('http://') || href.startsWith('https://') || href.startsWith('./') || href.startsWith('#')
      ? href
      : '#';
    return `<a href="${safeHref}">${label}</a>`;
  });

  // Bold + italic
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:]|$)/g, '$1<em>$2</em>');

  // Restore code spans
  text = text.replace(/@@CODE_(\d+)@@/g, (_m, idx) => codeTokens[Number(idx)] || '');

  // Unused param guard
  void baseDir;
  return text;
}

function parseTableRow(line) {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function isAlignRow(line) {
  return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line);
}

function getAlignments(alignLine) {
  return parseTableRow(alignLine).map((cell) => {
    if (cell.startsWith(':') && cell.endsWith(':')) return 'center';
    if (cell.endsWith(':')) return 'right';
    return 'left';
  });
}

function markdownToHtml(md, baseDir) {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Blank line
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Fenced code blocks (mermaid or code)
    const fence = line.match(/^```(\w*)/);
    if (fence) {
      const lang = (fence[1] || '').toLowerCase();
      const buf = [];
      i += 1;
      while (i < lines.length && !lines[i].startsWith('```')) {
        buf.push(lines[i]);
        i += 1;
      }
      i += 1; // skip closing ```
      if (lang === 'mermaid') {
        out.push(`<div class="mermaid-box"><div class="mermaid">${escapeHtml(buf.join('\n'))}</div></div>`);
      } else {
        out.push(`<pre class="code-block"><code>${escapeHtml(buf.join('\n'))}</code></pre>`);
      }
      continue;
    }

    // Horizontal rule
    if (/^\s*---+\s*$/.test(line)) {
      out.push('<hr />');
      i += 1;
      continue;
    }

    // Image on its own line ![alt](src)
    const imgMatch = line.trim().match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imgMatch) {
      const alt = imgMatch[1];
      const src = imgMatch[2];
      const absPath = path.resolve(baseDir, src.replace(/^\.\//, ''));
      const dataUri = imgToDataUri(absPath);
      if (!dataUri) {
        throw new Error(`No se encontró la captura referenciada: ${absPath}`);
      }
      out.push(
        `<figure class="img-figure"><img src="${dataUri}" alt="${escapeHtml(alt)}" /><figcaption>${escapeHtml(alt)}</figcaption></figure>`
      );
      i += 1;
      continue;
    }

    // Headings
    const hMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const text = hMatch[2].trim();
      // El H1 principal ya está en la portada
      if (level === 1) {
        i += 1;
        continue;
      }
      out.push(`<h${level}>${formatInline(text, baseDir)}</h${level}>`);
      i += 1;
      continue;
    }

    // Blockquotes / GitHub Alerts
    if (line.trim().startsWith('>')) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i += 1;
      }
      const alertMatch = quoteLines[0]?.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/i);
      if (alertMatch) {
        const type = alertMatch[1].toUpperCase();
        const labelMap = {
          NOTE: 'Nota',
          TIP: 'Consejo',
          IMPORTANT: 'Importante',
          WARNING: 'Advertencia',
          CAUTION: 'Precaución'
        };
        const rest = [alertMatch[2], ...quoteLines.slice(1)].filter(Boolean).join(' ');
        out.push(
          `<div class="callout callout-${type.toLowerCase()}"><div class="callout-title">${labelMap[type] || type}</div><div>${formatInline(rest, baseDir)}</div></div>`
        );
      } else {
        out.push(`<blockquote>${formatInline(quoteLines.join(' '), baseDir)}</blockquote>`);
      }
      continue;
    }

    // Tables
    if (line.includes('|') && i + 1 < lines.length && isAlignRow(lines[i + 1])) {
      const headers = parseTableRow(line);
      const aligns = getAlignments(lines[i + 1]);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
        rows.push(parseTableRow(lines[i]));
        i += 1;
      }
      const thead = `<thead><tr>${headers.map((h, idx) => `<th style="text-align:${aligns[idx] || 'left'}">${formatInline(h, baseDir)}</th>`).join('')}</tr></thead>`;
      const tbody = `<tbody>${rows.map((r) => `<tr>${headers.map((_h, idx) => `<td style="text-align:${aligns[idx] || 'left'}">${formatInline(r[idx] ?? '', baseDir)}</td>`).join('')}</tr>`).join('')}</tbody>`;
      out.push(`<div class="table-wrap"><table>${thead}${tbody}</table></div>`);
      continue;
    }

    // Unordered / Ordered lists (supports 1 level of nesting)
    if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
      const isOrdered = /^\s*\d+\.\s+/.test(line);
      const tag = isOrdered ? 'ol' : 'ul';
      const items = [];
      while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) {
        const rawItem = lines[i];
        const indent = (rawItem.match(/^(\s*)/)?.[1] || '').length;
        const content = rawItem.replace(/^\s*([-*]|\d+\.)\s+/, '');
        if (indent >= 2 && items.length > 0) {
          items[items.length - 1].children.push(content);
        } else {
          items.push({ text: content, children: [] });
        }
        i += 1;
      }
      const liHtml = items
        .map((it) => {
          const sub = it.children.length > 0
            ? `<ul>${it.children.map((c) => `<li>${formatInline(c, baseDir)}</li>`).join('')}</ul>`
            : '';
          return `<li>${formatInline(it.text, baseDir)}${sub}</li>`;
        })
        .join('');
      out.push(`<${tag}>${liHtml}</${tag}>`);
      continue;
    }

    // Metadata paragraph block (**Sistema:** ...) — omit duplicate header lines right under H1
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].startsWith('#') &&
      !lines[i].startsWith('```') &&
      !lines[i].trim().startsWith('>') &&
      !/^\s*---+\s*$/.test(lines[i]) &&
      !/^!\[[^\]]*\]\([^)]+\)$/.test(lines[i].trim()) &&
      !/^\s*([-*]|\d+\.)\s+/.test(lines[i]) &&
      !(lines[i].includes('|') && i + 1 < lines.length && isAlignRow(lines[i + 1]))
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    const paraText = paraLines.join(' ');
    if (/^\*\*Sistema:\*\*/.test(paraText)) {
      continue;
    }
    out.push(`<p>${formatInline(paraText, baseDir)}</p>`);
  }

  return out.join('\n');
}

function buildHtmlDocument({ meta, bodyHtml, logoDataUri }) {
  const today = new Date().toLocaleDateString('es-AR', { year: 'numeric', month: 'long', day: 'numeric' });
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(meta.title)} · v${APP_VERSION}</title>
<style>
  @page {
    size: A4;
    margin: 16mm 14mm 16mm 14mm;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 0;
    font-family: "Segoe UI", system-ui, -apple-system, Roboto, sans-serif;
    font-size: 9.6pt;
    line-height: 1.5;
    color: #1e293b;
    background: #ffffff;
  }
  /* Portada */
  .cover {
    page-break-after: always;
    break-after: page;
    min-height: 255mm;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 28mm 18mm 20mm;
    border-top: 8px solid #0d2c5c;
    background: linear-gradient(180deg, #f8fafc 0%, #ffffff 65%);
  }
  .cover-logo {
    width: 110px;
    height: auto;
    margin-bottom: 18px;
  }
  .cover-kicker {
    font-size: 10pt;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: #d92626;
    margin-bottom: 10px;
  }
  .cover-title {
    font-size: 27pt;
    font-weight: 800;
    color: #0d2c5c;
    line-height: 1.15;
    margin: 0 0 12px;
  }
  .cover-subtitle {
    font-size: 13pt;
    color: #475569;
    margin: 0 0 26px;
    max-width: 145mm;
  }
  .cover-role-pill {
    display: inline-block;
    padding: 6px 14px;
    border-radius: 999px;
    background: #0d2c5c;
    color: #ffffff;
    font-size: 10pt;
    font-weight: 600;
  }
  .cover-footer {
    border-top: 1px solid #cbd5e1;
    padding-top: 14px;
    display: flex;
    justify-content: space-between;
    font-size: 9pt;
    color: #475569;
  }
  /* Cuerpo */
  h2 {
    font-size: 13.5pt;
    font-weight: 800;
    color: #0d2c5c;
    margin: 18px 0 8px;
    padding-bottom: 4px;
    border-bottom: 2px solid #e2e8f0;
    break-after: avoid;
    page-break-after: avoid;
  }
  h3 {
    font-size: 11pt;
    font-weight: 700;
    color: #1e3a8a;
    margin: 14px 0 6px;
    break-after: avoid;
    page-break-after: avoid;
  }
  h4 {
    font-size: 10pt;
    font-weight: 700;
    color: #334155;
    margin: 10px 0 4px;
    break-after: avoid;
    page-break-after: avoid;
  }
  p { margin: 0 0 8px; }
  ul, ol { margin: 4px 0 10px; padding-left: 20px; }
  li { margin-bottom: 3px; }
  hr {
    border: none;
    border-top: 1px solid #e2e8f0;
    margin: 12px 0;
  }
  code {
    font-family: Consolas, "Cascadia Code", monospace;
    font-size: 8.6pt;
    background: #f1f5f9;
    color: #0f172a;
    padding: 1px 4px;
    border-radius: 4px;
    border: 1px solid #e2e8f0;
  }
  pre.code-block {
    background: #0f172a;
    color: #f8fafc;
    padding: 10px 12px;
    border-radius: 8px;
    font-size: 8.2pt;
    overflow-x: hidden;
    white-space: pre-wrap;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  pre.code-block code {
    background: transparent;
    color: inherit;
    border: none;
    padding: 0;
  }
  a { color: #1d4ed8; text-decoration: none; }
  /* Callouts */
  .callout {
    border-left: 4px solid #2563eb;
    background: #eff6ff;
    padding: 9px 12px;
    border-radius: 0 8px 8px 0;
    margin: 10px 0;
    font-size: 9pt;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .callout-title {
    font-weight: 800;
    font-size: 8.2pt;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    margin-bottom: 2px;
    color: #1e40af;
  }
  .callout-important { border-left-color: #d97706; background: #fffbeb; }
  .callout-important .callout-title { color: #92400e; }
  .callout-tip { border-left-color: #059669; background: #ecfdf5; }
  .callout-tip .callout-title { color: #065f46; }
  .callout-warning, .callout-caution { border-left-color: #dc2626; background: #fef2f2; }
  .callout-warning .callout-title, .callout-caution .callout-title { color: #991b1b; }
  blockquote {
    border-left: 4px solid #64748b;
    background: #f8fafc;
    padding: 8px 12px;
    margin: 10px 0;
    color: #334155;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  /* Capturas sin corte entre páginas */
  figure.img-figure {
    margin: 12px 0 14px;
    padding: 8px;
    border: 1px solid #cbd5e1;
    border-radius: 10px;
    background: #f8fafc;
    break-inside: avoid !important;
    page-break-inside: avoid !important;
    text-align: center;
  }
  figure.img-figure img {
    display: block;
    margin: 0 auto;
    max-width: 100%;
    max-height: 112mm;
    width: auto;
    height: auto;
    object-fit: contain;
    border-radius: 6px;
    border: 1px solid #e2e8f0;
    background: #ffffff;
  }
  figure.img-figure figcaption {
    margin-top: 6px;
    font-size: 8.2pt;
    color: #475569;
    font-style: italic;
  }
  /* Diagramas Mermaid sin corte */
  .mermaid-box {
    margin: 12px 0 14px;
    padding: 10px 8px;
    border: 1px solid #e2e8f0;
    border-radius: 10px;
    background: #ffffff;
    break-inside: avoid !important;
    page-break-inside: avoid !important;
    text-align: center;
  }
  .mermaid-box svg {
    display: block;
    margin: 0 auto;
    max-width: 100%;
    max-height: 110mm;
    height: auto;
  }
  /* Tablas */
  .table-wrap {
    margin: 10px 0 12px;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 8.3pt;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  th, td {
    border: 1px solid #cbd5e1;
    padding: 5px 7px;
    vertical-align: top;
  }
  th {
    background: #0d2c5c;
    color: #ffffff;
    font-weight: 700;
  }
  tr:nth-child(even) td {
    background: #f8fafc;
  }
</style>
</head>
<body>
  <section class="cover">
    <div>
      ${logoDataUri ? `<img src="${logoDataUri}" alt="Don Yeyo S.A." class="cover-logo" />` : ''}
      <div class="cover-kicker">Don Yeyo S.A. · DY Planner</div>
      <h1 class="cover-title">${escapeHtml(meta.title)}</h1>
      <p class="cover-subtitle">${escapeHtml(meta.subtitle)}</p>
      <span class="cover-role-pill">${escapeHtml(meta.roleLabel)}</span>
    </div>
    <div class="cover-footer">
      <div><strong>Versión del sistema:</strong> v${APP_VERSION}</div>
      <div><strong>Fecha de emisión:</strong> ${escapeHtml(today)}</div>
      <div><strong>Clasificación:</strong> Uso interno</div>
    </div>
  </section>
  <main class="manual-body">
    ${bodyHtml}
  </main>
</body>
</html>`;
}

async function main() {
  const logoDataUri = imgToDataUri(LOGO_PATH);
  const browser = await chromium.launch();

  try {
    for (const meta of MANUAL_META) {
      const mdPath = path.join(manualsDir, meta.file);
      const pdfPath = path.join(manualsDir, meta.pdf);
      const md = fs.readFileSync(mdPath, 'utf8');
      const bodyHtml = markdownToHtml(md, manualsDir);
      const html = buildHtmlDocument({ meta, bodyHtml, logoDataUri });

      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: 'load' });

      const mermaidCount = await page.locator('.mermaid').count();
      if (mermaidCount > 0) {
        await page.addScriptTag({ url: 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js' });
        await page.evaluate(async () => {
          window.mermaid.initialize({
            startOnLoad: false,
            theme: 'default',
            securityLevel: 'strict',
            flowchart: { useMaxWidth: true, htmlLabels: true },
            sequence: { useMaxWidth: true },
            er: { useMaxWidth: true }
          });
          await window.mermaid.run({ querySelector: '.mermaid' });
        });
        const renderedSvgs = await page.locator('.mermaid svg').count();
        if (renderedSvgs < mermaidCount) {
          throw new Error(`En ${meta.file} solo se renderizaron ${renderedSvgs}/${mermaidCount} diagramas Mermaid.`);
        }
      }

      await page.pdf({
        path: pdfPath,
        format: 'A4',
        printBackground: true,
        displayHeaderFooter: true,
        headerTemplate: `<div style="width:100%;font-size:7.5pt;color:#64748b;padding:0 14mm;display:flex;justify-content:space-between;"><span>${escapeHtml(meta.title)}</span><span>DY Planner v${APP_VERSION} · Don Yeyo S.A.</span></div>`,
        footerTemplate: `<div style="width:100%;font-size:7.5pt;color:#64748b;padding:0 14mm;display:flex;justify-content:space-between;"><span>Uso interno corporativo</span><span>Página <span class="pageNumber"></span> de <span class="totalPages"></span></span></div>`,
        margin: { top: '16mm', bottom: '16mm', left: '12mm', right: '12mm' }
      });

      await page.close();
      fs.mkdirSync(publicManualsDir, { recursive: true });
      fs.copyFileSync(pdfPath, path.join(publicManualsDir, meta.pdf));
      const sizeKb = Math.round(fs.statSync(pdfPath).size / 1024);
      console.log(`[manual:pdf] OK ${meta.pdf} (${sizeKb} KB, ${mermaidCount} diagramas Mermaid)`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('[manual:pdf] Error:', err);
  process.exit(1);
});
