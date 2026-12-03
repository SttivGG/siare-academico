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
  'COMMIT confirma de forma permanente una transaccion exitosa.',
  'ROLLBACK deshace los cambios no confirmados de una transaccion.',
  'El operador UNION combina filas de consultas y elimina duplicados.',
  'El operador INTERSECT devuelve filas presentes en ambas consultas.',
  'La clausula WHERE filtra las filas antes de agruparlas.',
  'La clausula HAVING filtra grupos despues de aplicar funciones de agregacion.',
  'La expresion COUNT cuenta las filas producidas por una consulta.',
  'La expresion SUM calcula el total de valores numericos.',
  'El nivel SERIALIZABLE evita lecturas fantasma.',
  'La restriccion UNIQUE impide valores duplicados.',
  'La restriccion CHECK exige una condicion para cada fila.',
  'La RESTAURACION recupera los datos de una copia de seguridad.',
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
  const fileRow = source.locator('details').first();
  await expect(fileRow).not.toHaveAttribute('open');
  await fileRow.locator(':scope > summary').press('Enter');
  await expect(source.getByRole('heading', { name: material })).toBeVisible();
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
  const denied = await page.request.post(`${root}/activity-generation`, { headers, data: generate });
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
  const selection = form.getByRole('checkbox', { name: new RegExp(material.slice(0, 24)) });
  await expect(selection).not.toBeChecked();
  await selection.check();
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
  const retry = await page.request.post(`${root}/activity-generation`, { headers, data: generate });
  expect((await retry.json()).code).toBe('DOCUMENT_AI_PERMISSION_REQUIRED');
  expect((await (await page.request.get(`${root}/activity-generation/name/QUIZ`)).json()).title).toBe(`${name} - Quiz 1`);

  await page.getByText('Añadir documento', { exact: true }).click();
  await page.getByLabel('Seleccionar documento').setInputFiles({ name: 'Modelos relacionales.pdf', mimeType: 'application/pdf', buffer: pdf() });
  const uploadPermission = page.locator('.document-upload').getByRole('checkbox', { name: /Autorizo este uso/ });
  await expect(uploadPermission).not.toBeChecked();
  await uploadPermission.check();
  await page.getByRole('button', { name: 'Subir documento', exact: true }).click();
  const uploadedRow = page.locator('.document-list > li > details').filter({ hasText: 'Modelos relacionales.pdf' });
  await uploadedRow.locator(':scope > summary').click();
  await expect(uploadedRow.getByRole('heading', { name: 'Modelos relacionales.pdf' })).toBeVisible();
  await expect(fileRow).not.toHaveAttribute('open');
  const uploaded = await (await page.request.get(`${root}/documents`)).json();
  expect(uploaded.find((item: { originalFilename: string }) => item.originalFilename === 'Modelos relacionales.pdf').aiPermission.authorized).toBe(true);
});

test('Cuaderno: genera y publica quiz y crucigrama con los servicios activos', async ({ page, baseURL }, info) => {
  test.skip(process.env.SIARE_LIVE_GENERATION !== '1', 'Requiere un proveedor de IA configurado y usa únicamente material sintético.');
  test.setTimeout(240_000);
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

  const mobile = info.project.name === 'mobile';
  const matrix = mobile ? [{ type: 'QUIZ', count: 10 }, { type: 'CROSSWORD', count: 4 }] as const
    : [{ type: 'QUIZ', count: 5 }, { type: 'QUIZ', count: 15 }] as const;
  let quizNumber = 0;
  const startedAt = new Date(Date.now() - 60_000).toISOString();
  const published: string[] = [];
  for (const { type, count } of matrix) {
    const quiz = type === 'QUIZ', kind = quiz ? 'Quiz' : 'Crucigrama';
    if (quiz) quizNumber++;
    const number = quiz ? quizNumber : 1;
    await openNotebookTool(page, 'practice');
    const form = page.getByRole('form', { name: 'Generar actividad' });
    const nameField = form.getByLabel('Nombre de la actividad');
    await form.getByRole('radio', { name: new RegExp(kind) }).check();
    await expect(nameField).toHaveValue(`${name} - ${kind} ${number}`);
    const title = count === 5 ? 'Repaso de modelos relacionales' : `${name} - ${kind} ${number}`;
    if (count === 5) await nameField.fill(title);
    await form.getByRole('radio', { name: `${count} ${quiz ? 'preguntas' : 'términos'}`, exact: true }).check();
    const selected = form.getByRole('checkbox', { name: /Bases relacionales.pdf/ });
    await selected.check();
    const generate = form.getByRole('button', { name: `Generar ${kind.toLowerCase()}` });
    const endpoint = '**/api/bff/subjects/*/activity-generation';
    const requests: unknown[] = [];
    const waitForGeneration = () => page.waitForResponse(response =>
      response.request().method() === 'POST' && response.url().endsWith('/activity-generation'), { timeout: 45_000 });

    if (count === 5) {
      // Simulate a rejected provider response and a lost response after a real publication.
      let call = 0;
      await page.route(endpoint, async route => {
        requests.push(route.request().postDataJSON());
        call++;
        if (call === 1) {
          await route.fulfill({ status: 502, json: { code: 'GENERATOR_CONTRACT_INVALID' } });
        } else if (call === 2) {
          const committed = await route.fetch({ timeout: 40_000 });
          if (!committed.ok()) { await route.fulfill({ response: committed }); return; }
          await route.fulfill({ status: 504, json: { code: 'GENERATION_UNCONFIRMED' } });
        } else {
          await route.continue();
        }
      });
      const rejected = waitForGeneration();
      await generate.click();
      expect((await rejected).status()).toBe(502);
      await expect(page.locator('.notice.error[role=alert]')).toContainText('No pudimos preparar una actividad válida');
      await expect(nameField).toHaveValue(title);
      await expect(selected).toBeChecked();
      await expect(form.getByRole('radio', { name: '5 preguntas', exact: true })).toBeChecked();
      const lost = waitForGeneration();
      await generate.click();
      await expect(page.getByRole('progressbar', { name: 'Creando tu actividad' })).toBeVisible();
      await page.screenshot({ path: `${output}/generando-quiz-${info.project.name}.png`, fullPage: true });
      const response = await lost;
      if (response.status() !== 504) throw Error(`Gemini real: HTTP ${response.status()} ${(await response.json()).code}`);
      await expect(page.locator('.notice.error[role=alert]')).toContainText('Se interrumpió la conexión');
      await expect(nameField).toHaveValue(title);
    }

    const request = waitForGeneration();
    await generate.click();
    const generation = await request;
    if (!generation.ok()) throw Error(`${kind} ${count}: HTTP ${generation.status()} ${(await generation.json()).code}`);
    expect(generation.status()).toBe(count === 5 ? 200 : 201);
    const input = generation.request().postDataJSON();
    if (count === 5) {
      expect(requests).toEqual([input, input, input]);
      await page.unroute(endpoint);
    }
    const activity = await generation.json();
    expect(activity).toMatchObject({ title, generatedWithAi: true, type });
    expect(quiz ? activity.content.questions : activity.content.clues).toHaveLength(count);
    expect(JSON.stringify(activity)).not.toMatch(/correctOption(Id|Index)|"quote"|"answer"|"expected"|"explanation"|"letter"|"draft"/);
    published.push(activity.activityId);
    const player = page.locator('[data-study-player]');
    const dialog = page.getByRole('dialog', { name: quiz ? '¡Tu quiz está listo!' : '¡Tu crucigrama está listo!' });
    const start = dialog.getByRole('button', { name: 'Comenzar actividad' });
    const back = dialog.getByRole('button', { name: 'Volver al cuaderno' });
    await expect(dialog.getByText(title, { exact: true })).toBeVisible();
    await expect(dialog.getByText(`${kind} · ${count} ${quiz ? 'preguntas' : 'términos'}`)).toBeVisible();
    await expect(start).toBeFocused();
    await expect(player).toHaveCount(0);
    await expect(page.getByRole('progressbar', { name: 'Creando tu actividad' })).toHaveCount(0);
    await expect(dialog).toHaveCSS('animation-duration', mobile ? '0s' : '0.42s');
    await page.screenshot({ path: `${output}/actividad-lista-${kind.toLowerCase()}-${count}-${info.project.name}.png`, animations: 'disabled' });
    if (count === 5 || count === 15) {
      await page.keyboard.press('Tab');
      await expect(back).toBeFocused();
      if (count === 5) await page.keyboard.press('Escape');
      else await back.press('Enter');
      await expect(dialog).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'Lectura académica' })).toBeFocused();
      await expect(player).toHaveCount(0);
      await openNotebookTool(page, 'catalog');
      const catalogCard = page.locator(`.activity-card[data-activity-id="${activity.activityId}"]`);
      if (!(await catalogCard.isVisible())) await page.locator('.catalog-picker > summary').click();
      await expect(catalogCard).toHaveCount(1);
      await catalogCard.click();
    } else {
      await start.click();
    }
    await expect(player.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await expect(player.getByRole('heading', { name: title, exact: true })).toBeFocused();
    await expect(page.getByText(/marcar opción.+como correcta|confirmo la publicación|borrador generado/i)).toHaveCount(0);
    await expect(player.getByRole('button', { name: /guardar cambios|publicar actividad/i })).toHaveCount(0);
    await expect(player.getByText('Respuesta esperada', { exact: false })).toHaveCount(0);
    const catalog = await (await page.request.get(`${root}/activities`)).json();
    expect(catalog.items.map((item: { activityId: string }) => item.activityId).sort()).toEqual([...published].sort());
    expect((await (await page.request.get(`${root}/activity-generation/name/${type}`)).json()).title).toBe(`${name} - ${kind} ${number + 1}`);
    const receipt = await page.request.get(`${root}/activity-generation/${input.requestId}`);
    expect(await receipt.json()).toEqual(activity);
    const replay = await page.request.post(`${root}/activity-generation`, { headers, data: input });
    expect(replay.status()).toBe(200);
    expect(await replay.json()).toEqual(activity);
    const legacy = `/api/bff/activity-drafts/${input.requestId}`;
    expect((await page.request.get(legacy)).status()).toBe(404);
    expect((await page.request.put(legacy, { headers, data: { draft: { correctOptionIndex: 0 } } })).status()).toBe(404);
    expect((await page.request.post(`${legacy}/publish`, { headers, data: { reviewConfirmed: true } })).status()).toBe(404);
    expect((await page.request.post(`${root}/activities`, { headers, data: { bank: { validated: true } } })).status()).toBe(404);
    const attempts = `/api/bff/activities/${activity.activityId}/submissions`;
    expect((await page.request.get(`${attempts}/${randomUUID()}`)).status()).toBe(404);

    if (quiz) {
      await player.getByRole('radio').first().check();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    } else {
      const grid = player.getByRole('region', { name: 'Cuadrícula del crucigrama' });
      await expect(grid).toBeVisible();
      await grid.getByRole('textbox').first().fill('A');
    }
    await page.screenshot({ path: `${output}/reproductor-${kind.toLowerCase()}-${count}-${info.project.name}.png`, fullPage: true });
    const evaluated = page.waitForResponse(response => response.url().endsWith(attempts) && response.request().method() === 'POST');
    await player.getByRole('button', { name: 'Finalizar y calificar' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Finalizar y calificar' }).click();
    const result = await evaluated;
    expect(result.status()).toBe(200);
    const evaluation = await result.json();
    expect(evaluation.items).toHaveLength(count);
    expect(evaluation.items.every((item: { expected: string; rationale: string }) => item.expected && item.rationale)).toBe(true);
    const feedback = player.getByRole('region', { name: 'Resultado de la actividad' });
    await expect(feedback.getByRole('heading', { name: 'Así te fue' })).toBeVisible();
    await expect(feedback.getByText('Duración', { exact: true })).toBeVisible();
    const reviewed = feedback.locator('details').first();
    await reviewed.locator('summary').click();
    await expect(reviewed.getByText('Explicación', { exact: true })).toBeVisible();
    expect(await (await page.request.get(`${attempts}/${evaluation.attemptId}`)).json()).toEqual(evaluation);

    await expect.poll(async () => {
      const progress = await (await page.request.get(`${root}/progress`)).json();
      return progress.items?.some((item: { activityId: string; attemptCount: number }) => item.activityId === activity.activityId && item.attemptCount === 1);
    }, { timeout: 25_000 }).toBe(true);
    const to = new Date(Date.parse(evaluation.occurredAt) + 60_000).toISOString();
    await expect.poll(async () => {
      const analytics = await (await page.request.get(`${root}/indicators`, { params: { from: startedAt, to } })).json();
      return analytics.indicators?.attemptCount;
    }, { timeout: 25_000 }).toBe(published.length);
    await expect.poll(async () => {
      const learning = await (await page.request.get(`${root}/learning/recommendations`)).json();
      return learning.observationCount;
    }, { timeout: 25_000 }).toBe(published.length);
  }
});
