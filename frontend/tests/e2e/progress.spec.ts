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
  const { email, password } = credentials;
  expect((await request.post('/api/bff/auth/login', { headers, data: { email, password } })).status()).toBe(200);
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

test('dashboard reads progress and indicators for the selected subject and UTC period', async ({ page, browser, baseURL }, info) => {
  const fixture = baseURL === 'http://127.0.0.1:3137' && Boolean(process.env.E2E_TEST_SCOPE);
  const recovery = baseURL === 'http://127.0.0.1:3138' && process.env.E2E_H7_RECOVERY === 'true';
  test.skip(!fixture && !recovery, 'Requires the isolated release fixture or an explicitly enabled H7 recovery on port 3138.');
  const { request } = page;
  const headers = await login(request, baseURL!);
  async function createSubject(name: string) {
    const response = await request.post('/api/bff/subjects', { headers, data: { name } });
    expect(response.status()).toBe(201);
    return (await response.json()).id as string;
  }
  const subject = await createSubject('Materia con progreso H7');
  const empty = await createSubject('Materia vacía H7');
  const root = `/api/bff/subjects/${subject}`;
  const title = 'Repaso de progreso H7';
  const quiz = await request.post(`${root}/activities`, { headers, data: {
    type: 'QUIZ', topic: title, count: 1, gridSize: 15, bank: { validated: true, words: [], questions: [{
      id: 'q1', topic: title, prompt: '¿Cuánto es dos más dos?', correctOptionId: 'a', explanation: 'Dos más dos es cuatro.',
      options: [{ id: 'a', text: 'cuatro' }, { id: 'b', text: 'cinco' }],
    }] },
  } });
  expect(quiz.status()).toBe(201);
  const { activityId } = await quiz.json();
  const data = { idempotencyKey: randomUUID(), answers: { q1: 'a' }, durationMs: 95_000 };
  const submissions = await Promise.all([1, 2].map(() => request.post(`/api/bff/activities/${activityId}/submissions`, { headers, data })));
  for (const response of submissions) expect(response.status()).toBe(200);
  const [first, second] = await Promise.all(submissions.map(response => response.json()));
  expect(second.attemptId).toBe(first.attemptId);
  const date = first.occurredAt.slice(0, 10);
  const from = new Date(`${date}T00:00:00Z`);
  const to = new Date(from.getTime() + 86_400_000);
  const interval = new URLSearchParams({ from: from.toISOString(), to: to.toISOString() });
  const indicatorsPath = `${root}/indicators?${interval}`;
  await expect.poll(async () => (await (await request.get(indicatorsPath)).json()).status, { timeout: 60_000 }).toBe('AVAILABLE');
  expect((await (await request.get(indicatorsPath)).json()).indicators).toMatchObject({ attemptCount: 1, averageScore: 1, totalDurationMs: 95_000 });

  const outsider = await browser.newContext({ baseURL });
  try {
    await login(outsider.request, baseURL!);
    expect((await outsider.request.get(`${root}/progress`)).status()).toBe(403);
    expect((await outsider.request.get(indicatorsPath)).status()).toBe(403);
  } finally {
    await outsider.close();
  }

  await page.goto('/inicio');
  await expect(page.getByRole('heading', { name: 'Progreso académico' })).toBeVisible();
  const subjectSelect = page.getByLabel('Materia', { exact: true });
  await subjectSelect.selectOption(subject);
  async function applyPeriod(start: string, end = start) {
    await page.getByLabel('Desde (UTC)').fill(start);
    await page.getByLabel('Hasta (UTC)').fill(end);
    await page.getByRole('button', { name: 'Aplicar período' }).click();
  }
  await applyPeriod(date);
  await expect(page.getByText('Analítica actualizada al', { exact: false })).toBeVisible();
  await expect(page.getByText('Calificación promedio')).toBeVisible();
  await expect(page.getByText('1 min 35 s')).toBeVisible();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByText('Mejor calificación')).toBeVisible();
  await expect(page.getByText('Última calificación')).toBeVisible();
  await expect(page.getByText('100%', { exact: true })).toHaveCount(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('sorvo-progreso.png'), fullPage: true });

  await applyPeriod('2026-01-01', '2026-02-01');
  await expect(page.getByText('Selecciona un intervalo de hasta 31 días', { exact: false })).toBeVisible();
  await subjectSelect.selectOption(empty);
  await expect(page.getByText('Aún no hay intentos en esta materia.')).toBeVisible();
  await expect(page.getByText('No hay intentos en el período seleccionado.')).toBeVisible();
  await expect(page.getByRole('heading', { name: title })).toHaveCount(0);

  if (fixture) {
    await subjectSelect.selectOption(subject);
    await applyPeriod('2026-11-01');
    await expect(page.getByText('Actualización pendiente.', { exact: false })).toBeVisible();
    await expect(page.getByText('Calificación promedio')).toHaveCount(0);
    await applyPeriod('2026-11-02');
    await expect(page.getByText('Servicio de indicadores temporalmente no disponible.')).toBeVisible();
    await expect(page.getByText('Duración registrada')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await page.getByRole('button', { name: 'Volver a consultar indicadores' }).click();
    await expect(page.getByText('Servicio de indicadores temporalmente no disponible.')).toBeVisible();
  }
});
