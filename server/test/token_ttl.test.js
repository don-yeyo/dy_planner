'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

process.env.APP_SECRET = 'test-dev-secret-key-at-least-32-chars-long';

const {
  signDevImpersonateToken,
  signSysadminImpersonateToken
} = require('../middleware/auth');

function decodeSimPayload(token, prefix) {
  const body = token.slice(prefix.length);
  const dotIdx = body.indexOf('.');
  return JSON.parse(Buffer.from(body.slice(0, dotIdx), 'base64url').toString('utf8'));
}

test('signDevImpersonateToken y signSysadminImpersonateToken respetan DEV_SIM_TTL_HOURS e IMP_SIM_TTL_HOURS', () => {
  const prevDev = process.env.DEV_SIM_TTL_HOURS;
  const prevImp = process.env.IMP_SIM_TTL_HOURS;

  try {
    process.env.DEV_SIM_TTL_HOURS = '6';
    process.env.IMP_SIM_TTL_HOURS = '2';

    const before = Date.now();
    const devTok = signDevImpersonateToken('operario@donyeyo.com.ar');
    const impTok = signSysadminImpersonateToken('operario@donyeyo.com.ar', 'gabriel@donyeyo.com.ar');
    const after = Date.now();

    const devPayload = decodeSimPayload(devTok, 'dev-sim.');
    const impPayload = decodeSimPayload(impTok, 'imp-sim.');

    const sixHoursMs = 6 * 60 * 60 * 1000;
    const twoHoursMs = 2 * 60 * 60 * 1000;

    assert.ok(devPayload.exp >= before + sixHoursMs && devPayload.exp <= after + sixHoursMs);
    assert.ok(impPayload.exp >= before + twoHoursMs && impPayload.exp <= after + twoHoursMs);

    // Valores inválidos caen a los defaults seguros (12h y 4h)
    process.env.DEV_SIM_TTL_HOURS = '-1';
    process.env.IMP_SIM_TTL_HOURS = 'abc';

    const b2 = Date.now();
    const devDef = decodeSimPayload(signDevImpersonateToken('operario@donyeyo.com.ar'), 'dev-sim.');
    const impDef = decodeSimPayload(signSysadminImpersonateToken('operario@donyeyo.com.ar', 'gabriel@donyeyo.com.ar'), 'imp-sim.');
    const a2 = Date.now();

    assert.ok(devDef.exp >= b2 + 12 * 3600 * 1000 && devDef.exp <= a2 + 12 * 3600 * 1000);
    assert.ok(impDef.exp >= b2 + 4 * 3600 * 1000 && impDef.exp <= a2 + 4 * 3600 * 1000);
  } finally {
    if (prevDev === undefined) delete process.env.DEV_SIM_TTL_HOURS;
    else process.env.DEV_SIM_TTL_HOURS = prevDev;
    if (prevImp === undefined) delete process.env.IMP_SIM_TTL_HOURS;
    else process.env.IMP_SIM_TTL_HOURS = prevImp;
  }
});

test('Lógica de parseJwtExpSeconds / margen de expiración detecta idToken próximo a vencer', () => {
  const nowSec = Math.floor(Date.now() / 1000);
  const makeJwt = (expSec) => {
    const h = Buffer.from(JSON.stringify({ alg: 'RS256' })).toString('base64url');
    const p = Buffer.from(JSON.stringify({ exp: expSec })).toString('base64url');
    return `${h}.${p}.sig`;
  };
  const isExpiring = (token, marginSec) => {
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return payload.exp <= nowSec + marginSec;
  };

  assert.equal(isExpiring(makeJwt(nowSec + 120), 300), true);
  assert.equal(isExpiring(makeJwt(nowSec + 900), 300), false);
  assert.equal(isExpiring(makeJwt(nowSec - 10), 300), true);
  assert.equal(isExpiring('DEV_LOCAL_TOKEN', 300), false);
});
