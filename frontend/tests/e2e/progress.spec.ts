import { test, expect, type APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';

async function login(request: APIRequestContext, origin: string) {
  const headers = { Origin: origin, 'X-SIARE-CSRF': '1' };
  const credentials = {
    name: 'Estudiante de prueba H7',
    email: `h7-${randomUUID()}@example.test`,
    password: `Prueba aislada ${randomUUID()}`,
  };
  expect((await request.post('/api/bff/auth/register', { headers, data: credentials })).status()).toBe(201);
  expect((await request.post('/api/bff/auth/login', { headers, data: credentials })).status()).toBe(200);
  return headers;
}

test('Sorvo and the BFF protect progress and forward only the scoped GET queries', async ({ page, browser, baseURL }) => {
  test.skip(baseURL !== 'http://127.0.0.1:3137' || !process.env.E2E_TEST_SCOPE, 'Requires the isolated release fixture.');
  await page.goto('/');
  await expect(page.getByRole('status').filter({ hasText: 'Servicio de acceso disponible' })).toBeVisible();
  const { request } = page;
  const headers = await login(request, baseURL!);
  const created = await request.post('/api/bff/subjects', { headers, data: { name: 'Progreso H7 aislado' } });
  expect(created.status()).toBe(201);
  const subject = (await created.json()).id;
  const root = '/api/bff/subjects/' + subject;

  const foreign = await browser.newContext({ baseURL });
  try {
    expect((await foreign.request.get(root + '/progress')).status()).toBe(401);
    await login(foreign.request, baseURL!);
    expect((await foreign.request.get(root + '/progress')).status()).toBe(403);
  } finally {
    await foreign.close();
  }
  expect((await request.get('/api/bff/internal/v1/students/' + subject + '/progress')).status()).toBe(404);
  expect((await request.post(root + '/progress', { headers, data: {} })).status()).toBe(404);
  expect((await request.get(root + '/progress?limit=20&limit=19')).status()).toBe(400);
  expect((await request.get(root + '/progress?cursor=invalid')).status()).toBe(400);
  const progress = await request.get(root + '/progress?limit=19&studentId=' + randomUUID() + '&offset=37');
  expect(progress.status()).toBe(200);
  expect(progress.headers()['cache-control']).toBe('no-store');
  expect(await progress.json()).toMatchObject({ status: 'NO_DATA', items: [] });

  const from = '2026-11-01T00:00:00Z';
  const to = '2026-11-03T00:00:00Z';
  expect((await request.get(root + '/indicators?from=' + from)).status()).toBe(400);
  const result = await request.get(root + '/indicators?from=' + from + '&to=' + to + '&limit=1');
  expect(result.status()).toBe(200);
  expect(await result.json()).toMatchObject({ status: 'PENDING_INGESTION', from, to, indicators: null });
  const unavailable = await request.get(root + '/indicators?from=2026-11-02T00:00:00Z&to=' + to);
  expect(unavailable.status()).toBe(503);
  expect(unavailable.headers()['retry-after']).toBe('1');
});
