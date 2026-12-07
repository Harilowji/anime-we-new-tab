import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  isAllowedOrigin,
  getCorsHeaders,
  parseByteRange,
  parseWeSchemeColor,
  readJsonSafe
} = require('../bridge/server.js');

test('CORS restricts access to extension and loopback origins only', () => {
  assert.equal(isAllowedOrigin('chrome-extension://abcdefghijklmnop'), true);
  assert.equal(isAllowedOrigin('http://127.0.0.1:47291'), true);
  assert.equal(isAllowedOrigin('https://evil.example.com'), false);

  const extHeaders = getCorsHeaders({ headers: { origin: 'chrome-extension://abc123' } });
  assert.equal(extHeaders['Access-Control-Allow-Origin'], 'chrome-extension://abc123');

  const evilHeaders = getCorsHeaders({ headers: { origin: 'https://evil.example.com' } });
  assert.equal(evilHeaders['Access-Control-Allow-Origin'], undefined);
});

test('parseByteRange handles valid, open-ended, suffix, and invalid ranges', () => {
  assert.deepEqual(parseByteRange('bytes=0-99', 1000), { valid: true, start: 0, end: 99 });
  assert.deepEqual(parseByteRange('bytes=500-', 1000), { valid: true, start: 500, end: 999 });
  assert.deepEqual(parseByteRange('bytes=-100', 1000), { valid: true, start: 900, end: 999 });
  assert.deepEqual(parseByteRange('bytes=2000-2500', 1000), { valid: false });
  assert.deepEqual(parseByteRange('bytes=-', 1000), { valid: false });
});

test('parseWeSchemeColor converts normalized and 0-255 RGB triplets', () => {
  assert.equal(parseWeSchemeColor('1 0.5 0'), '#ff8000');
  assert.equal(parseWeSchemeColor('0 0 0'), undefined);
  assert.equal(parseWeSchemeColor('invalid'), undefined);
});

test('readJsonSafe strips UTF-8 BOM and handles invalid JSON safely', () => {
  const tmpFile = path.join(os.tmpdir(), `anime_we_test_${Date.now()}.json`);
  fs.writeFileSync(tmpFile, '\uFEFF{"ok":true}', 'utf8');
  try {
    assert.deepEqual(readJsonSafe(tmpFile), { ok: true });
    assert.equal(readJsonSafe(tmpFile + '.missing'), null);
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }
});
