'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { getTablePrefix, tbl } = require('../config/tables');
const { uploadToSharePoint, downloadFromSharePoint } = require('../services/sharepointService');
const { formatSubject } = require('../services/mailerService');
const { validateTeamsWebhookUrl } = require('../services/teamsService');

test('Prefijo de tablas configurable (default pl_ y validación segura)', () => {
  const original = process.env.DB_TABLE_PREFIX;
  delete process.env.DB_TABLE_PREFIX;
  assert.equal(getTablePrefix(), 'pl_');
  assert.equal(tbl('solicitudes'), 'pl_solicitudes');
  assert.equal(tbl('epica_cierre_pendiente'), 'pl_epica_cierre_pendiente');

  process.env.DB_TABLE_PREFIX = 'dy_';
  assert.equal(tbl('novedades'), 'dy_novedades');

  process.env.DB_TABLE_PREFIX = 'pl_; DROP TABLE';
  assert.throws(() => tbl('solicitudes'), /inválido/i);

  if (original === undefined) delete process.env.DB_TABLE_PREFIX;
  else process.env.DB_TABLE_PREFIX = original;
});

test('SharePoint Power Automate upload y download manejan JSON base64 y binario', async () => {
  const prevUp = process.env.POWERAUTOMATE_UPLOAD_URL;
  const prevDown = process.env.POWERAUTOMATE_DOWNLOAD_URL;
  const prevFqdn = process.env.SHAREPOINT_FQDN;

  process.env.POWERAUTOMATE_UPLOAD_URL = 'https://prod-01.westus.logic.azure.com/workflows/abc/triggers/manual/paths/invoke';
  process.env.POWERAUTOMATE_DOWNLOAD_URL = 'https://prod-01.westus.logic.azure.com/workflows/def/triggers/manual/paths/invoke';
  process.env.SHAREPOINT_FQDN = 'https://donyeyo.sharepoint.com';

  const uploaded = await uploadToSharePoint({
    buffer: Buffer.from('contenido-pdf'),
    fileName: 'DY-0001_spec.pdf',
    requestImpl: async (url, opts) => {
      assert.match(url, /^https:\/\//);
      const body = JSON.parse(opts.body);
      assert.deepEqual(Object.keys(body).sort(), ['filename', 'imagebase64', 'use_ia']);
      assert.equal(body.filename, 'DY-0001_spec.pdf');
      assert.equal(body.imagebase64, Buffer.from('contenido-pdf').toString('base64'));
      assert.equal(body.use_ia, false);
      return {
        status: 200,
        headers: {},
        buffer: Buffer.from(JSON.stringify({ resultado: '/sites/Administracin/Documentos compartidos/Planner/DY-0001_spec.pdf' }))
      };
    }
  });

  assert.equal(uploaded.isRemote, true);
  assert.ok(uploaded.remoteUrl.startsWith('https://donyeyo.sharepoint.com/'));

  const downloaded = await downloadFromSharePoint({
    sharepointUrl: uploaded.remoteUrl,
    remotePath: uploaded.remotePath,
    fileName: 'DY-0001_spec.pdf',
    requestImpl: async (_url, opts) => {
      const body = JSON.parse(opts.body);
      assert.deepEqual(Object.keys(body).sort(), ['filename', 'path']);
      assert.equal(body.filename, 'DY-0001_spec.pdf');
      return {
        status: 200,
        headers: { 'content-type': 'application/json' },
        buffer: Buffer.from(JSON.stringify({
          '$content-type': 'application/pdf',
          '$content': Buffer.from('contenido-pdf').toString('base64')
        }))
      };
    }
  });

  assert.equal(downloaded.toString('utf8'), 'contenido-pdf');

  process.env.POWERAUTOMATE_UPLOAD_URL = prevUp || '';
  process.env.POWERAUTOMATE_DOWNLOAD_URL = prevDown || '';
  process.env.SHAREPOINT_FQDN = prevFqdn || '';
});

test('ALERTA_SMTP_SUBJECT y validación de URL Teams Power Platform Workflows', () => {
  const prevSub = process.env.ALERTA_SMTP_SUBJECT;
  process.env.ALERTA_SMTP_SUBJECT = 'ℹ️ Soporte y Proyectos de Sistemas';
  assert.equal(
    formatSubject('Nueva respuesta en DY-0001'),
    'ℹ️ Soporte y Proyectos de Sistemas | Nueva respuesta en DY-0001'
  );
  if (prevSub === undefined) delete process.env.ALERTA_SMTP_SUBJECT;
  else process.env.ALERTA_SMTP_SUBJECT = prevSub;

  const teamsUrl = validateTeamsWebhookUrl(
    'https://defaultfd8a7e943179471fb79ca64f8bfc85.36.environment.api.powerplatform.com:443/powerautomate/automations/direct/cu/13/workflows/303d7cbf5fd642a9b7ad0a0aa5e7526c/triggers/manual/paths/invoke?api-version=1'
  );
  assert.ok(teamsUrl.includes('api.powerplatform.com'));
});
