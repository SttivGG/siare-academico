import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { chooseTheme } from './navigation';
import { openNotebookTool } from './notebook';

const name = 'Bases de Datos';
test.skip(() => Boolean(process.env.E2E_TEST_SCOPE), 'Requiere una instalación con Spring y MongoDB reales.');
const material = 'Fundamentos de bases de datos relacionales consultas y restricciones en un modelo de datos.pdf';
const terms = [
  'Una TABLA organiza los datos en filas y columnas.',
  'Una CLAVE primaria identifica cada fila de una tabla.',
  'Una CONSULTA solicita datos a una base de datos.',
  'Una RELACION conecta tablas mediante una clave compartida.',
  'Una COLUMNA representa un atributo de la entidad.',
  'Un INDICE acelera el acceso a las filas de una tabla.',
  'Una TRANSACCION agrupa operaciones que deben completarse juntas.',
  'La NORMALIZACION reduce la redundancia en una base de datos.',
  'Un REGISTRO contiene los valores de una fila.',
  'Una VISTA presenta los resultados de una consulta.',
];

function pdf() {
  const lines = terms.map((line, index) => `${index ? '0 -24 Td ' : ''}(${line}) Tj`).join('\n');
  const stream = `BT /F1 13 Tf 45 745 Td ${lines} ET`;
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`];
  let file = '%PDF-1.4\n';
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(file));
    file += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xref = Buffer.byteLength(file);
  return Buffer.from(file + `xref\n0 6\n0000000000 65535 f \n${offsets.slice(1)
    .map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
}

async function setup(page: Page, origin: string) {
  const headers = { Origin: origin, 'X-SIARE-CSRF': '1' };
  const email = `cuaderno-${randomUUID()}@example.test`, password = `Clave sintética ${randomUUID()}`;
  expect((await page.request.post('/api/bff/auth/register', { headers, data: { name: 'Estudiante de verificación', email, password } })).status()).toBe(201);
  expect((await page.request.post('/api/bff/auth/login', { headers, data: { email, password } })).status()).toBe(200);
  const response = await page.request.post('/api/bff/subjects', {
    headers, data: { name, description: 'Material de estudio sobre modelos relacionales y consultas.' },
  });
  expect(response.status()).toBe(201);
  const { id } = await response.json();
  return { headers, root: `/api/bff/subjects/${id}`, notebook: `/materias/${id}`, id };
}

async function showSources(page: Page) {
  const nav = page.getByRole('navigation', { name: 'Paneles del cuaderno' });
  if (await nav.isVisible()) await nav.getByRole('button', { name: 'Fuentes', exact: true }).click();
}
async function processDocument(page: Page, headers: Record<string, string>, documentId: string) {
  const path = `/api/bff/documents/${documentId}`;
  const result = await page.request.post(`${path}/process`, { headers, data: {} });
  expect(result.ok()).toBe(true);
  await expect.poll(async () => (await (await page.request.get(path)).json()).status, { timeout: 60_000 }).toBe('READY');
}

test('Cuaderno: autorización, visor, cantidades, nombre editable y diseño adaptable', async ({ page, baseURL }, info) => {
  test.setTimeout(110_000);
  const { headers, root, notebook, id } = await setup(page, baseURL!);
  const prefix = '/api/bff/documents/';
  const upload = await page.request.post(`/api/files/subjects/${id}/documents`, {
    headers, multipart: { file: { name: material, mimeType: 'application/pdf', buffer: pdf() } },
  });
  expect(upload.status()).toBe(201);
  const { documentId, aiPermission } = await upload.json();
  expect(aiPermission.authorized).toBe(false);
  await processDocument(page, headers, documentId);

  await page.goto(notebook);
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  await showSources(page);
  const source = page.locator('.document-list > li').filter({ hasText: material });
  await source.getByRole('button', { name: /Ver documento/ }).click();
  await expect(page.locator('canvas[data-rendered=true]')).toBeVisible();

  await openNotebookTool(page, 'practice');
  const form = page.getByRole('form', { name: 'Generar actividad' });
  const title = form.getByLabel('Nombre de la actividad');
  await expect(title).toHaveValue(`${name} - Quiz 1`);
  const counts = form.getByRole('group', { name: 'Cantidad de preguntas' });
  await expect(counts.getByRole('radio')).toHaveCount(3);
  for (const n of [5, 10, 15]) await expect(counts.getByRole('radio', { name: `${n} preguntas`, exact: true })).toBeVisible();
  await expect(counts.getByRole('radio', { name: '10 preguntas' })).toBeChecked();
  await expect(form.getByRole('checkbox')).toHaveCount(0);
  await expect(form.getByRole('button', { name: 'Generar quiz' })).toBeDisabled();
  await expect(page.getByText(/preparar banco|editar banco|generar con gemini/i)).toHaveCount(0);
  const generate = { requestId: randomUUID(), documentIds: [documentId], type: 'QUIZ', count: 5 };
  const denied = await page.request.post(`${root}/activity-drafts`, { headers, data: generate });
  expect(denied.status()).toBe(403);
  expect((await denied.json()).code).toBe('DOCUMENT_AI_PERMISSION_REQUIRED');

  await form.getByRole('radio', { name: /Crucigrama/ }).check();
  await expect(title).toHaveValue(`${name} - Crucigrama 1`);
  const termsGroup = form.getByRole('group', { name: 'Cantidad de términos' });
  await expect(termsGroup.getByRole('radio')).toHaveCount(3);
  await expect(termsGroup.getByRole('radio', { name: '4 términos' })).toBeChecked();
  await expect(form.locator('input[type=number]')).toHaveCount(0);
  await form.getByRole('radio', { name: /Quiz/ }).check();
  await title.fill('Repaso para el parcial');
  await form.getByRole('button', { name: 'Ir a Fuentes' }).click();
  await source.getByText('Uso con IA · Sin autorización', { exact: true }).click();
  const authorization = source.getByRole('checkbox', { name: /Autorizo este uso/ });
  await expect(authorization).not.toBeChecked();
  await expect(source.getByRole('button', { name: 'Guardar autorización' })).toBeDisabled();
  await authorization.check();
  await source.getByRole('button', { name: 'Guardar autorización' }).click();
  await expect(source.getByText('Uso con IA · Autorizado', { exact: true })).toBeVisible();
  const permission = (await (await page.request.get(prefix + documentId)).json()).aiPermission;
  expect(permission).toMatchObject({ authorized: true, noticeVersion: 'gemini-study-v1', scope: 'ACADEMIC_ACTIVITY_GENERATION', grantedAt: expect.any(String) });

  await openNotebookTool(page, 'practice');
  await expect(title).toHaveValue('Repaso para el parcial');
  await form.getByRole('checkbox', { name: new RegExp(material.slice(0, 24)) }).check();
  await expect(form.getByText('1 de 5 seleccionados')).toBeVisible();
  await expect(form.getByRole('button', { name: 'Generar quiz' })).toBeEnabled();
  await form.getByRole('button', { name: 'Actualizar documentos' }).click();
  await expect(title).toHaveValue('Repaso para el parcial');

  if (info.project.name === 'desktop') {
    const output = process.env.CUADERNO_EVIDENCE_DIR ?? '../.local/cuaderno-verificacion';
    await mkdir(output, { recursive: true });
    await form.getByRole('button', { name: 'Usar nombre sugerido' }).click();
    for (const theme of ['light', 'dark']) {
      await chooseTheme(page, theme);
      for (const [device, width, height] of [['escritorio', 1440, 1000], ['tableta', 820, 1000], ['movil', 390, 844]] as const) {
        await page.setViewportSize({ width, height });
        await expect(title).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
        await page.screenshot({ path: `${output}/despues-${device}-${theme}.png`, fullPage: true });
      }
    }
  }

  await form.getByRole('button', { name: 'Ir a Fuentes' }).click();
  await source.getByRole('button', { name: 'Retirar autorización' }).click();
  await expect(source.getByText('Uso con IA · Sin autorización')).toBeVisible();
  const revoked = (await (await page.request.get(prefix + documentId)).json()).aiPermission;
  expect(revoked).toMatchObject({ authorized: false, grantedAt: permission.grantedAt, revokedAt: expect.any(String) });
  await expect(source.getByRole('button', { name: /Ver documento/ })).toBeVisible();
  const retry = await page.request.post(`${root}/activity-drafts`, { headers, data: generate });
  expect((await retry.json()).code).toBe('DOCUMENT_AI_PERMISSION_REQUIRED');
  expect((await (await page.request.get(`${root}/activity-drafts/name/QUIZ`)).json()).title).toBe(`${name} - Quiz 1`);

  await page.getByText('Añadir documento', { exact: true }).click();
  await page.getByLabel('Seleccionar documento').setInputFiles({ name: 'Modelos relacionales.pdf', mimeType: 'application/pdf', buffer: pdf() });
  const uploadPermission = page.locator('.document-upload').getByRole('checkbox', { name: /Autorizo este uso/ });
  await expect(uploadPermission).not.toBeChecked();
  await uploadPermission.check();
  await page.getByRole('button', { name: 'Subir documento', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Modelos relacionales.pdf' })).toBeVisible();
  const uploaded = await (await page.request.get(`${root}/documents`)).json();
  expect(uploaded.find((item: { originalFilename: string }) => item.originalFilename === 'Modelos relacionales.pdf').aiPermission.authorized).toBe(true);
});

test('Cuaderno: genera y publica quiz y crucigrama con los servicios activos', async ({ page, baseURL }, info) => {
  test.skip(process.env.SIARE_LIVE_GENERATION !== '1' || info.project.name !== 'desktop', 'Requiere un proveedor de IA configurado y usa únicamente material sintético.');
  test.setTimeout(180_000);
  const { headers, root, notebook, id } = await setup(page, baseURL!);
  const upload = await page.request.post(`/api/files/subjects/${id}/documents`, {
    headers, multipart: { file: { name: 'Bases relacionales.pdf', mimeType: 'application/pdf', buffer: pdf() }, aiNoticeVersion: 'gemini-study-v1' },
  });
  expect(upload.status()).toBe(201);
  const { documentId } = await upload.json();
  await processDocument(page, headers, documentId);
  await page.goto(notebook);
  await openNotebookTool(page, 'practice');
  const output = process.env.CUADERNO_EVIDENCE_DIR ?? '../.local/cuaderno-verificacion';
  await mkdir(output, { recursive: true });

  for (const type of ['QUIZ', 'CROSSWORD'] as const) {
    const quiz = type === 'QUIZ', kind = quiz ? 'Quiz' : 'Crucigrama', count = quiz ? 5 : 4;
    const form = page.getByRole('form', { name: 'Generar actividad' });
    const nameField = form.getByLabel('Nombre de la actividad');
    await form.getByRole('radio', { name: new RegExp(kind) }).check();
    await expect(nameField).toHaveValue(`${name} - ${kind} 1`);
    const title = quiz ? 'Repaso de modelos relacionales' : `${name} - ${kind} 1`;
    if (quiz) await nameField.fill(title);
    await form.getByRole('radio', { name: `${count} ${quiz ? 'preguntas' : 'términos'}`, exact: true }).check();
    const selected = form.getByRole('checkbox', { name: /Bases relacionales.pdf/ });
    await selected.check();
    const request = page.waitForResponse(response => response.request().method() === 'POST' && response.url().endsWith('/activity-drafts'));
    await form.getByRole('button', { name: `Generar ${kind.toLowerCase()}` }).click();
    if (quiz) {
      await expect(page.getByText('Generando tu actividad', { exact: true })).toBeVisible();
      await page.screenshot({ path: `${output}/generando-quiz.png`, fullPage: true });
    }
    const generation = await request;
    if (!generation.ok()) throw Error(`${kind}: HTTP ${generation.status()} ${(await generation.json()).code}`);
    const draft = await generation.json();
    expect(draft.title).toBe(title);
    const replay = await page.request.post(`${root}/activity-drafts`, { headers, data: generation.request().postDataJSON() });
    expect(replay.ok()).toBe(true);
    expect((await replay.json()).draftId).toBe(draft.draftId);
    await expect(page.getByText('Borrador generado con IA')).toBeVisible();
    await page.screenshot({ path: `${output}/borrador-${kind.toLowerCase()}.png`, fullPage: true });

    if (quiz) {
      await page.getByLabel('Explicación').fill(draft.draft.questions[0].explanation + ' Revisada.');
      await page.getByRole('button', { name: 'Guardar cambios' }).click();
    }
    await page.getByRole('checkbox', { name: /Confirmo la publicación/ }).check();
    const publishedResponse = page.waitForResponse(response => response.url().endsWith('/publish'));
    await page.getByRole('button', { name: 'Publicar actividad' }).click();
    const publication = await publishedResponse;
    expect(publication.status()).toBe(201);
    const activity = await publication.json();
    expect(activity.title).toBe(title);
    expect(activity.generatedWithAi).toBe(true);
    expect(JSON.stringify(activity.content)).not.toMatch(/correctOptionId|"quote"|"answer"/);
    const publishAgain = await page.request.post(`/api/bff/activity-drafts/${draft.draftId}/publish`, {
      headers, data: publication.request().postDataJSON(),
    });
    expect(publishAgain.status()).toBe(200);
    expect((await publishAgain.json()).activityId).toBe(activity.activityId);
    expect((await (await page.request.get(`${root}/activity-drafts/name/${type}`)).json()).title).toBe(`${name} - ${kind} 2`);

    if (quiz) {
      const answers = Object.fromEntries(draft.draft.questions.map((q: { id: string; correctOptionId: string }) => [q.id, q.correctOptionId]));
      const result = await page.request.post(`/api/bff/activities/${activity.activityId}/submissions`, {
        headers, data: { answers, idempotencyKey: randomUUID(), durationMs: 2000 },
      });
      expect(result.status()).toBe(200);
      expect((await result.json()).percentage).toBe(100);
      await page.getByRole('button', { name: 'Generar otra actividad' }).click();
    } else {
      await page.getByRole('button', { name: 'Resolver actividad' }).click();
      await expect(page.getByRole('region', { name: 'Cuadrícula del crucigrama' })).toBeVisible();
      await page.screenshot({ path: `${output}/estudio-crucigrama.png`, fullPage: true });
    }
  }
});
