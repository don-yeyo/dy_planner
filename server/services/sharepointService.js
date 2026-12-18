'use strict';

const https = require('node:https');
const { getTlsConfig, redactSensitiveData } = require('@don-yeyo/security-kit');

function isPlaceholder(value) {
  const clean = String(value || '').trim().toLowerCase();
  return !clean || clean.includes('placeholder') || clean.includes('<reemplazar');
}

function validateFlowUrl(rawUrl) {
  const clean = String(rawUrl || '').trim();
  if (!clean || isPlaceholder(clean)) return null;
  const parsed = new URL(clean);
  if (parsed.protocol !== 'https:') {
    throw new Error('Las URLs de Power Automate deben utilizar protocolo HTTPS.');
  }
  return parsed.toString();
}

function stripDefaultLibraryPrefix(relativePath = '') {
  return String(relativePath || '')
    .replace(/^\/+/, '')
    .replace(/^(?:Documentos compartidos|Shared Documents)\//i, '');
}

function parseSharePointLocation(sharepointUrl, remotePath, fileName) {
  const envFolder = String(process.env.SHAREPOINT_FOLDER_PATH || '').trim().replace(/^\/+|\/+$/g, '');
  let driveRelativePath = '';

  if (remotePath) {
    driveRelativePath = stripDefaultLibraryPrefix(remotePath);
  } else if (sharepointUrl && !/^https?:\/\//i.test(String(sharepointUrl).trim())) {
    driveRelativePath = stripDefaultLibraryPrefix(sharepointUrl);
  } else if (sharepointUrl && /^https?:\/\//i.test(String(sharepointUrl).trim())) {
    try {
      const parsed = new URL(String(sharepointUrl).trim());
      const cleanPath = decodeURIComponent(parsed.pathname || '').replace(/^\/:[a-z]:\/[a-z](?=\/)/i, '');
      const siteMatch = cleanPath.match(/^\/(?:sites|teams)\/[^/]+(?:\/(.*))?$/i);
      driveRelativePath = stripDefaultLibraryPrefix(siteMatch ? (siteMatch[1] || '') : cleanPath);
    } catch {
      driveRelativePath = '';
    }
  }

  if (!driveRelativePath && fileName) {
    const cleanFile = String(fileName).replace(/^\/+/, '');
    driveRelativePath = envFolder ? `${envFolder}/${cleanFile}` : cleanFile;
  } else if (driveRelativePath && !driveRelativePath.includes('/') && envFolder) {
    driveRelativePath = `${envFolder}/${driveRelativePath}`;
  }

  return { driveRelativePath: driveRelativePath || null };
}

function extractBufferFromDownloadPayload(data, fallbackContentType) {
  if (!data) return null;

  if (Buffer.isBuffer(data)) {
    const head = data.subarray(0, 64).toString('utf8').trim();
    if (head.startsWith('{')) {
      try {
        const parsed = JSON.parse(data.toString('utf8'));
        return extractBufferFromDownloadPayload(parsed, fallbackContentType);
      } catch {
        return { buffer: data, contentType: fallbackContentType };
      }
    }
    if (head.startsWith('<html') || head.startsWith('<!DOCTYPE')) {
      return null;
    }
    return { buffer: data, contentType: fallbackContentType };
  }

  if (typeof data === 'object') {
    const rawB64 =
      data.$content ||
      data.fileContent ||
      data.filebase64 ||
      data.imagebase64 ||
      data.content ||
      data.base64 ||
      data.resultado;
    if (typeof rawB64 === 'string' && rawB64.trim()) {
      const dataUrlMatch = rawB64.trim().match(/^data:([^;]+);base64,(.+)$/i);
      const b64Clean = dataUrlMatch ? dataUrlMatch[2] : rawB64.trim();
      const mime = dataUrlMatch
        ? dataUrlMatch[1]
        : data['$content-type'] || data.contentType || fallbackContentType;
      const buf = Buffer.from(b64Clean, 'base64');
      if (buf.length > 0) {
        return { buffer: buf, contentType: mime };
      }
    }
  }

  return null;
}

function defaultHttpRequest(url, { method = 'POST', headers = {}, body = null, timeoutMs = 45000 } = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const tls = getTlsConfig({ envVar: 'SHAREPOINT_TLS_REJECT_UNAUTHORIZED' });
    const req = https.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || 443,
        path: `${parsed.pathname}${parsed.search}`,
        method,
        headers,
        rejectUnauthorized: tls.rejectUnauthorized,
        timeout: timeoutMs
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            buffer: Buffer.concat(chunks)
          });
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('Timeout conectando con Power Automate / SharePoint.'));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function uploadToSharePoint({ buffer, fileName, requestImpl = defaultHttpRequest }) {
  const uploadUrl = validateFlowUrl(process.env.POWERAUTOMATE_UPLOAD_URL || process.env.POWERAUTOMATE_URL || '');
  if (!uploadUrl) {
    const err = new Error('POWERAUTOMATE_UPLOAD_URL no está configurado para subir adjuntos a SharePoint.');
    err.statusCode = 503;
    throw err;
  }

  const base64Data = buffer.toString('base64');
  const folder = String(process.env.SHAREPOINT_FOLDER_PATH || '').trim().replace(/^\/+|\/+$/g, '');
  const sitePath = String(process.env.SHAREPOINT_SITE_PATH || '').trim().replace(/^\/+|\/+$/g, '');
  const payload = JSON.stringify({
    filename: fileName,
    imagebase64: base64Data,
    use_ia: false
  });

  const resp = await requestImpl(uploadUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(payload)
    },
    body: payload,
    timeoutMs: 45000
  });

  if (resp.status < 200 || resp.status >= 300) {
    const detail = redactSensitiveData({ status: resp.status, body: resp.buffer.toString('utf8').slice(0, 200) });
    throw new Error(`Error al subir archivo a SharePoint vía Power Automate (HTTP ${detail.status}).`);
  }

  let data = {};
  try {
    data = JSON.parse(resp.buffer.toString('utf8') || '{}');
  } catch {
    data = { resultado: resp.buffer.toString('utf8') };
  }

  let archivoPath = data.resultado || data.archivo || data.url || data.fileUrl || '';
  if (typeof archivoPath === 'string' && archivoPath.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(archivoPath);
      archivoPath = parsed.archivo || parsed.resultado || archivoPath;
    } catch {
      // Conservar string original
    }
  }

  const defaultRel = folder ? `${folder}/${fileName}` : fileName;
  const remotePath = archivoPath ? String(archivoPath).trim() : defaultRel;
  let remoteUrl = null;
  if (archivoPath && /^https?:\/\//i.test(String(archivoPath))) {
    remoteUrl = String(archivoPath).trim();
  } else if (process.env.SHAREPOINT_FQDN) {
    const fqdn = String(process.env.SHAREPOINT_FQDN).replace(/\/+$/, '');
    const cleanPath = decodeURIComponent(remotePath).replace(/^\/+/, '');
    const prefixSite = sitePath && !cleanPath.toLowerCase().startsWith(sitePath.toLowerCase())
      ? `${sitePath}/Documentos compartidos/`
      : '';
    remoteUrl = `${fqdn}/${encodeURI(`${prefixSite}${cleanPath}`)}`;
  }

  return {
    isRemote: true,
    fileName,
    remoteUrl,
    remotePath
  };
}

async function downloadFromSharePoint({ sharepointUrl = null, remotePath = null, fileName = '', mimeType = 'application/octet-stream', requestImpl = defaultHttpRequest }) {
  const downloadFlowUrl = validateFlowUrl(process.env.POWERAUTOMATE_DOWNLOAD_URL || '');
  if (!downloadFlowUrl) {
    const err = new Error('POWERAUTOMATE_DOWNLOAD_URL no está configurado para recuperar adjuntos desde SharePoint.');
    err.statusCode = 503;
    throw err;
  }

  const loc = parseSharePointLocation(sharepointUrl, remotePath, fileName);
  const method = String(process.env.POWERAUTOMATE_DOWNLOAD_METHOD || 'POST').trim().toUpperCase();
  const flowPayload = {
    filename: fileName || '',
    path: loc.driveRelativePath || ''
  };

  let targetUrl = downloadFlowUrl;
  let body = null;
  const headers = {};

  if (method === 'GET') {
    const u = new URL(downloadFlowUrl);
    u.searchParams.set('filename', flowPayload.filename);
    u.searchParams.set('path', flowPayload.path);
    targetUrl = u.toString();
  } else {
    body = JSON.stringify(flowPayload);
    headers['Content-Type'] = 'application/json';
    headers['Content-Length'] = Buffer.byteLength(body);
  }

  const resp = await requestImpl(targetUrl, {
    method,
    headers,
    body,
    timeoutMs: 30000
  });

  if (resp.status < 200 || resp.status >= 300) {
    throw new Error(`Error al descargar archivo desde Power Automate (HTTP ${resp.status}).`);
  }

  const extracted = extractBufferFromDownloadPayload(resp.buffer, resp.headers?.['content-type'] || mimeType);
  if (!extracted) {
    throw new Error('Power Automate devolvió una respuesta vacía o no válida al descargar el adjunto.');
  }

  return extracted.buffer;
}

module.exports = {
  parseSharePointLocation,
  extractBufferFromDownloadPayload,
  uploadToSharePoint,
  downloadFromSharePoint
};
