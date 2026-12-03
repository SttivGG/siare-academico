import { openNotebookTool } from './notebook';
import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

// Original blocking ST-01 assertions retained and now executable against the controller.
test('H6-3 ST-01: switching between generation and catalog preserves the activity name', async ({ page, baseURL }) => {
  const headers = { Origin: baseURL!, 'X-SIARE-CSRF': '1' };
  const credentials = { email: `h6-recovery-${randomUUID()}@example.test`, password: `Trabajo persistente ${randomUUID()}` };
  expect((await page.request.post('/api/bff/auth/register', { headers, data: { ...credentials, name: 'Recuperación H6' } })).status()).toBe(201);
  expect((await page.request.post('/api/bff/auth/login', { headers, data: credentials })).status()).toBe(200);
  const response = await page.request.post('/api/bff/subjects', { headers, data: { name: 'Conservar actividad' } });
  await page.goto(`/materias/${(await response.json()).id}`);
  await openNotebookTool(page, 'practice');
  await page.getByLabel('Nombre de la actividad').fill('Actividad de prueba');
  await openNotebookTool(page, 'catalog');
  await openNotebookTool(page, 'practice');
  await expect(page.getByLabel('Nombre de la actividad')).toHaveValue('Actividad de prueba');
});
