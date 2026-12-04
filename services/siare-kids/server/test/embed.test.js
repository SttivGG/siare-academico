import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEmbedPolicy, scopedHandle } from '../embed.js';
import { issueToken, subjectFromToken } from '../middleware/auth.js';

const first = '1'.repeat(32);
const second = '2'.repeat(32);
const host = `k-${first}.localhost:3147`;

test('el iframe y Socket.IO aceptan únicamente el hostname de una partición y su origen exacto', () => {
  const policy = createEmbedPolicy('http://127.0.0.1:3100', 'http://localhost:3147');
  assert.equal(policy.parent, 'http://127.0.0.1:3100');
  assert.deepEqual(policy.request(host), { partition:first, webSocket:`ws://${host}` });
  assert.deepEqual(policy.request(host, `http://${host}`), policy.request(host));
  for (const wrong of [`http://k-${second}.localhost:3147`, 'http://127.0.0.1:3100', 'null']) {
    assert.equal(policy.request(host, wrong), null);
  }
  for (const wrong of [`k-${first}.localhost:3100`, `k-${first}.localhost.example:3147`, 'localhost:3147']) {
    assert.equal(policy.request(wrong), null);
  }
});

test('la configuración inválida no habilita el iframe y TaskUp autónomo sigue disponible', () => {
  assert.equal(createEmbedPolicy(), null);
  assert.throws(() => createEmbedPolicy('http://localhost:3100', 'http://localhost:3147'));
  assert.throws(() => createEmbedPolicy('https://app.example.com', 'https://example.com'));
  assert.throws(() => createEmbedPolicy('https://app.example.com/path', 'https://kids.example.org'));
  assert.throws(() => createEmbedPolicy('https://app.example.com', 'http://kids.example.org'));
});

test('las cuentas y los JWT de TaskUP tienen ámbito por partición', () => {
  process.env.JWT_SECRET = 'ab'.repeat(32);
  const player = '66300c383d398e5706dbf877';
  const token = issueToken(player, first);
  const standalone = issueToken(player);
  assert.equal(subjectFromToken(token, first), player);
  assert.equal(subjectFromToken(standalone), player);
  assert.throws(() => subjectFromToken(token, second));
  assert.throws(() => subjectFromToken(token));
  assert.throws(() => subjectFromToken(standalone, first));
  assert.notEqual(scopedHandle('explorador', first), scopedHandle('explorador', second));
  assert.equal(scopedHandle('explorador'), 'explorador');
});
