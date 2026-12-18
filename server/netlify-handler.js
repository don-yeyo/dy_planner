'use strict';

const serverless = require('serverless-http');
const app = require('./app');

module.exports.handler = serverless(app, {
  binary: [
    'multipart/form-data',
    'image/png',
    'image/jpeg',
    'image/jpg',
    'image/webp',
    'application/pdf',
    'application/octet-stream'
  ],
  request(request, event) {
    const contentType = String(
      request.headers?.['content-type'] || request.headers?.['Content-Type'] || ''
    ).toLowerCase();

    if (contentType.includes('multipart/form-data')) {
      return;
    }

    if ((!request.body || Object.keys(request.body).length === 0) && event?.body) {
      let raw = event.body;
      if (raw && typeof raw === 'object' && raw.type === 'Buffer' && Array.isArray(raw.data)) {
        raw = Buffer.from(raw.data).toString('utf8');
      } else if (event.isBase64Encoded && typeof raw === 'string') {
        raw = Buffer.from(raw, 'base64').toString('utf8');
      }
      if (typeof raw === 'string') {
        try {
          request.body = JSON.parse(raw);
        } catch {
          // Dejar que Express maneje el payload si no es JSON válido
        }
      }
    }
  }
});
