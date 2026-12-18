'use strict';

const { redactSensitiveData } = require('@don-yeyo/security-kit');

function errorHandler(err, req, res, _next) {
  if (err && err.code === 'ERR_CORS_BLOCKED') {
    return res.status(403).json({ error: 'Origen no permitido por política CORS.' });
  }

  if (err && err.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'El archivo adjunto supera el tamaño máximo permitido.' });
    }
    return res.status(400).json({ error: `Error al procesar archivo adjunto: ${err.message}` });
  }

  const status = err?.statusCode || err?.status || 500;
  const isProd = (process.env.NODE_ENV || '').toLowerCase() === 'production';

  const safeLog = redactSensitiveData({
    method: req?.method,
    path: req?.originalUrl,
    status,
    message: err?.message,
    code: err?.code
  });
  console.error('[DY-Planner Error]', JSON.stringify(safeLog));

  if (status >= 500 && isProd) {
    return res.status(500).json({ error: 'Error interno del servidor.' });
  }

  return res.status(status).json({
    error: err?.message || 'Error inesperado en la solicitud.'
  });
}

module.exports = { errorHandler };
