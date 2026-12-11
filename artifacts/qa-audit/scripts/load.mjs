import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

if (!/^[a-f0-9]{10}$/.test(process.argv[2] ?? '')) throw new Error('ID de corrida inválido');
const run = process.argv[2];
const base = 'http://core-api:8080/api/v1';
const rows = [];
const emit = (event) => console.log(JSON.stringify({ run, ...event }));
let nextAuthWindow = 0;

function account(group, index) {
  return {
    name: 'Cuenta sintética de QA',
    email: `qa-${run}-${group}-${index}@example.test`,
    password: `Phrase-2026-${randomBytes(21).toString('base64url')}!`,
  };
}

async function request(scenario, vu, sequence, path, method, expected, payload, token, validate) {
  const start = performance.now();
  let status = null, json = null, error = null, validation = null, retryAfter = null;
  try {
    const headers = { Accept: 'application/json' };
    if (payload) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(base + path, {
      method, headers, body: payload ? JSON.stringify(payload) : undefined,
      signal: AbortSignal.timeout(15000), redirect: 'error',
    });
    status = response.status;
    const retry = response.headers.get('retry-after');
    if (retry && /^[0-9]+$/.test(retry)) retryAfter = Number(retry);
    const body = await response.text();
    if (validate && expected.includes(status)) {
      try { json = JSON.parse(body); validation = !!validate(json); }
      catch { validation = false; }
    }
  } catch (e) {
    error = ['TimeoutError', 'AbortError'].includes(e.name) ? 'timeout' : 'transport';
  }
  const end = performance.now();
  const ok = !error && expected.includes(status) && validation !== false;
  rows.push({ kind: 'request', scenario, vu, sequence, path, method,
    expected, status, ok, error, validation, retry_after_s: retryAfter,
    start_ms: start, end_ms: end, latency_ms: end - start });
  return { ok, json };
}

async function scenario(name, vus, mode, count, work) {
  if (name !== 'sesiones') await delay(Math.max(0, nextAuthWindow - performance.now()));
  const began = performance.now();
  if (name !== 'sesiones') nextAuthWindow = began + 61500;
  emit({ kind: 'scenario_start', name, vus, mode, planned: count, clock_ms: began, utc: new Date().toISOString() });
  const gate = mode === 'coordinated' ? delay(100) : null;
  const workers = Array.from({ length: vus }, (_, index) => (async () => {
    if (mode === 'coordinated') await gate;
    else if (vus > 1) await delay(index * 5);
    for (let seq = index; seq < count; seq += vus) {
      await work(index + 1, seq);
    }
  })());
  await Promise.all(workers);
  for (const row of rows.splice(0)) emit(row);
  emit({ kind: 'scenario_end', name, clock_ms: performance.now(), utc: new Date().toISOString() });
  await delay(1200);
}

const accounts = Array.from({ length: 100 }, (_, index) => account('f', index));
const registered = [];
const sessions = [];
const register = (name, vu, seq, user) => request(name, vu, seq, '/auth/register', 'POST', [201], user, null,
  (body) => body.email === user.email && typeof body.id === 'string');
const login = (name, vu, seq, user) => request(name, vu, seq, '/auth/login', 'POST', [200],
  { email: user.email, password: user.password }, null,
  (body) => typeof body.accessToken === 'string' && typeof body.refreshToken === 'string');

if (process.argv[3] === 'followup') {
  await scenario('registro_funcional', 1, 'serial', 100, async (vu, seq) => {
    if ((await register('registro_funcional', vu, seq, accounts[seq])).ok) registered.push(accounts[seq]);
  });
  await scenario('registro_100', 100, 'closed', 100, (vu, seq) => register('registro_100', vu, seq, account('r100', seq)));
  if (registered.length === 100) {
    await scenario('login_100', 100, 'closed', 100, (vu, seq) => login('login_100', vu, seq, registered[seq]));
    await scenario('login_rafaga_100', 100, 'coordinated', 100, (vu, seq) => login('login_rafaga_100', vu, seq, registered[seq]));
  }
  process.exitCode = registered.length === 100 ? 0 : 1;
} else {
await scenario('registro_funcional', 1, 'serial', 100, async (vu, seq) => {
  const result = await register('registro_funcional', vu, seq, accounts[seq]);
  if (result.ok) registered.push({ ...accounts[seq], id: result.json.id });
});
await scenario('login_funcional', 1, 'serial', registered.length, async (vu, seq) => {
  const user = registered[seq];
  const result = await login('login_funcional', vu, seq, user);
  if (result.ok) sessions.push({ user, token: result.json.accessToken, refresh: result.json.refreshToken });
});
await scenario('sesiones', 1, 'serial', sessions.length, async (vu, seq) => {
  const { user, token, refresh } = sessions[seq];
  const check = (path, method, expected, payload, validate) =>
    request('sesiones', vu, seq, path, method, expected, payload, token, validate);
  await check('/users/me', 'GET', [200], null, (body) => body.id === user.id && body.email === user.email);
  await check('/users/me/identity', 'GET', [200], null,
    (body) => body.userId === user.id && body.role === 'USER' && body.enabled === true);
  const sessionId = JSON.parse(Buffer.from(token.split('.')[1], 'base64url')).sid;
  await check('/users/me/sessions', 'GET', [200], null,
    (body) => Array.isArray(body) && body.length === 1 && body[0].id === sessionId);
  await check('/auth/logout', 'POST', [200]);
  await check('/users/me', 'GET', [401]);
  await check('/auth/refresh', 'POST', [401], { refreshToken: refresh });
});
await scenario('negativas', 1, 'serial', sessions.length ? 6 : 3, async (vu, seq) => {
  const user = registered[0];
  const checks = [
    ['/auth/login', 'POST', [401], { email: account('unknown', 0).email, password: account('unknown', 0).password }],
    ['/users/me', 'GET', [401]],
    ['/auth/register', 'POST', [400], { ...account('invalid', 0), password: '' }],
    ['/auth/login', 'POST', [401], { email: user?.email, password: account('incorrect', seq).password }],
    ['/auth/register', 'POST', [409], user && { name: user.name, email: user.email, password: user.password }],
    ['/admin/overview', 'GET', [403]],
  ];
  if (seq !== 5) await request('negativas', vu, seq, ...checks[seq]);
  else {
    const probe = account('role', 0);
    const created = await register('preparacion', vu, seq, probe);
    if (!created.ok) return;
    const auth = await login('preparacion', vu, seq, probe);
    if (auth.ok) await request('negativas', vu, seq, ...checks[seq], undefined, auth.json.accessToken);
  }
});

for (const vus of [10, 25, 50, 100]) {
  const name = `registro_${vus}`;
  await scenario(name, vus, 'closed', 100, (vu, seq) => register(name, vu, seq, account(`r${vus}`, seq)));
}
const burstAccounts = [];
await scenario('registro_preparacion_rafaga', 1, 'serial', 100, async (vu, seq) => {
  const user = account('burst', seq);
  if ((await register('registro_preparacion_rafaga', vu, seq, user)).ok) burstAccounts.push(user);
});
for (const vus of [10, 25, 50, 100]) {
  const name = `login_${vus}`;
  if (registered.length !== 100) break;
  await scenario(name, vus, 'closed', 100, (vu, seq) => login(name, vu, seq, registered[seq]));
}
if (burstAccounts.length === 100) {
  await scenario('login_rafaga_100', 100, 'coordinated', 100, (vu, seq) => login('login_rafaga_100', vu, seq, burstAccounts[seq]));
}
}
