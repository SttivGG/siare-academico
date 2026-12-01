import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
const require = createRequire(new URL('../frontend/package.json', import.meta.url));
const { chromium } = require('playwright');
const { expect } = require('@playwright/test');

const baseURL = 'http://127.0.0.1:3100';
const logFile = process.argv[2];
if (!logFile) throw new Error('Indica el archivo local de evidencia.');
const credentials = JSON.parse(readFileSync(0, 'utf8').replace(/^\uFEFF/, ''));
const state = existsSync(logFile) ? JSON.parse(readFileSync(logFile, 'utf8')) : { run: randomUUID().slice(0, 8) };
const save = () => writeFileSync(logFile, JSON.stringify(state, null, 2));
const csrf = { Origin: baseURL, 'X-SIARE-CSRF': '1', 'Sec-Fetch-Site': 'same-origin' };
const topic = 'Astronomía del sistema solar';
const expectedModel = process.argv[3] ?? 'gemini-3.5-flash-lite';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
let step = 'inicio';

const prepare = async (context, path, { method = 'GET', body, expected = 200, multipart, files = false } = {}) => {
  const response = await context.request.fetch((files ? '/api/files' : '/api/bff') + path, {
    method, headers: csrf, data: body, multipart, timeout: 42_000,
  });
  const info = await response.json().catch(() => ({}));
  if (![expected].flat().includes(response.status())) {
    throw new Error('HTTP ' + method + ' ' + path.replace(/[a-f0-9-]{36}/g, ':id') + ' ' + response.status()
      + (/^[A-Z_]+$/.test(info.code ?? '') ? ' ' + info.code : ''));
  }
  return info;
};

function pdf(lines) {
  const body = 'BT /F1 14 Tf 36 360 Td ' + lines.map((line, index) =>
    (index ? '0 -24 Td ' : '') + '(' + line + ') Tj').join('\n') + '\nET\n';
  const items = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 580 430] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + Buffer.byteLength(body) + ' >>\nstream\n' + body + 'endstream',
  ];
  let result = '%PDF-1.4\n';
  const offsets = ['0000000000 65535 f \n'];
  for (const [index, item] of items.entries()) {
    offsets.push(String(Buffer.byteLength(result)).padStart(10, '0') + ' 00000 n \n');
    result += (index + 1) + ' 0 obj\n' + item + '\nendobj\n';
  }
  const xref = Buffer.byteLength(result);
  return Buffer.from(result + 'xref\n0 6\n' + offsets.join('') + 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
}

async function upload(context, subject, name, lines, process = true) {
  const docs = await prepare(context, '/subjects/' + subject + '/documents');
  const source = docs.find(item => item.originalFilename === name) ?? await prepare(context, '/subjects/' + subject + '/documents', {
    method: 'POST', expected: [200, 201], files: true,
    multipart: { file: { name, mimeType: 'application/pdf', buffer: pdf(lines) } },
  });
  if (!process || source.status === 'READY') return source;
  await prepare(context, '/documents/' + source.documentId + '/process', { method: 'POST', body: {}, expected: [200, 202] });
  for (let n = 0; n < 24; n++) {
    const document = await prepare(context, '/documents/' + source.documentId);
    if (document.status === 'READY') return document;
    if (document.status === 'FAILED') break;
    await delay(1250);
  }
  throw new Error('La fuente sintética no alcanzó READY.');
}

async function waitResponse(page, method, endpoint, action) {
  const pending = page.waitForResponse(response => response.url().endsWith(endpoint) && response.request().method() === method, { timeout: 45_000 });
  await action();
  const response = await pending;
  const body = await response.json().catch(() => ({}));
  if (!response.ok()) throw new Error('HTTP ' + response.status() + ' ' + (body.code ?? 'UNKNOWN'));
  return { body, input: response.request().postDataJSON() };
}

async function testActivity(context, page, kind, docs, studentId) {
  const quiz = kind === 'QUIZ';
  const stage = state[kind] ??= {};
  const workspace = '/materias/' + state.subject;
  const generation = '/subjects/' + state.subject + '/activity-drafts';
  step = kind + ' abrir Sorvo';
  assert.equal((await page.goto(workspace)).status(), 200);
  const tools = page.getByRole('navigation', { name: 'Herramientas de aprendizaje' });
  const panel = page.getByRole('region', { name: 'Generación con Gemini' });
  await page.evaluate(({ user, subject, input }) => {
    const key = 'siare.gemini.' + user + '.' + subject;
    if (input) sessionStorage.setItem(key, JSON.stringify(input));
    else sessionStorage.removeItem(key);
  }, { user: studentId, subject: state.subject, input: stage.input });
  await tools.getByRole('button', { name: 'Generar con Gemini', exact: true }).click();
  let draft;
  if (!stage.published) {
    step = kind + ' generar borrador real';
    if (stage.input) {
      draft = await prepare(context, '/activity-drafts/' + stage.input.requestId, { expected: [200, 404, 409] });
    }
    if (!draft?.draftId) {
      if (stage.input) {
        await expect(panel.getByLabel('Tema o alcance')).toHaveValue(topic);
      } else {
        await panel.getByRole('radio', { name: quiz ? 'Quiz' : 'Crucigrama', exact: true }).check();
        const chosen = quiz ? docs : [docs[0]];
        for (const doc of chosen) await panel.getByRole('checkbox', { name: doc.originalFilename, exact: true }).check();
        await panel.getByLabel('Tema o alcance').fill(topic);
        await panel.getByLabel(quiz ? 'Cantidad de preguntas' : 'Cantidad de términos').fill('2');
        await panel.getByRole('checkbox', { name: /^Autorizo enviar fragmentos/ }).check();
      }
      const ready = page.waitForRequest(request => request.url().endsWith('/api/bff' + generation) && request.method() === 'POST');
      const response = waitResponse(page, 'POST', '/api/bff' + generation,
        () => panel.getByRole('button', { name: 'Generar con Gemini', exact: true }).click());
      const submitted = (await ready).postDataJSON();
      if (stage.input) assert.equal(submitted.requestId, stage.input.requestId);
      stage.input = submitted; save();
      draft = (await response).body;
    }
    assert.equal(draft.generatorVersion, 'gemini/' + expectedModel);
    assert.equal(draft.draft.validated, false);
    assert.equal(draft.draftId, stage.input.requestId);
    assert.equal(draft.type, kind);
    for (const item of [...draft.draft.questions, ...draft.draft.words]) {
      assert(item.source.quote && item.explanation);
      assert(draft.sources.some(source => source.sourceIndex === item.source.fragmentIndex && stage.input.documentIds.includes(source.documentId)));
    }
    const replay = await prepare(context, generation, { method: 'POST', body: stage.input });
    assert.equal(replay.draftId, draft.draftId);
    await expect(panel.getByText('Borrador disponible.', { exact: true })).toBeVisible();
    assert(!(await prepare(context, '/subjects/' + state.subject + '/activities')).items.some(item => item.type === kind));
    step = kind + ' revisar y guardar';
    if (draft.draftRevision === 1) {
      const text = panel.getByLabel(quiz ? 'Enunciado' : 'Pista', { exact: true }).first();
      await text.fill((await text.inputValue()) + ' [revisada H7-E]');
      const edited = await waitResponse(page, 'PUT', '/api/bff/activity-drafts/' + draft.draftId,
        () => panel.getByRole('button', { name: 'Guardar revisión', exact: true }).click());
      draft = edited.body;
      assert.equal(draft.draftRevision, 2);
      const conflict = await prepare(context, '/activity-drafts/' + draft.draftId, {
        method: 'PUT', expected: 409, body: { draftRevision: 1, draft: draft.draft },
      });
      assert.equal(conflict.code, 'DRAFT_REVISION_CONFLICT');
    }
    const persisted = await prepare(context, '/activity-drafts/' + draft.draftId);
    assert.equal(persisted.draftRevision, 2);
    stage.draftId = draft.draftId;
    stage.model = draft.generatorVersion;
    stage.bank = draft.draft; // Synthetic generated material, used to check the real evaluator.
    save();
    await page.screenshot({ path: logFile.replace(/\.json$/, '-' + kind.toLowerCase() + '.png'), fullPage: true });
    step = kind + ' publicar con confirmación';
    await panel.getByRole('checkbox', { name: /^Revisé la exactitud/ }).check();
    const published = await waitResponse(page, 'POST', '/api/bff/activity-drafts/' + draft.draftId + '/publish',
      () => panel.getByRole('button', { name: 'Publicar actividad', exact: true }).click());
    stage.published = published.body.activityId;
    save();
    const publicationReplay = await prepare(context, '/activity-drafts/' + draft.draftId + '/publish', { method: 'POST', body: published.input });
    assert.equal(publicationReplay.activityId, stage.published);
  }
  step = kind + ' resolver y evaluar';
  await expect(panel.getByText('Actividad publicada.', { exact: true })).toBeVisible();
  const activity = await prepare(context, '/activities/' + stage.published);
  assert.equal(activity.type, kind);
  assert.doesNotMatch(JSON.stringify(activity.content), /"correctOptionId"|"answer"|"quote"/);
  await panel.getByRole('button', { name: 'Resolver actividad', exact: true }).click();
  const player = page.locator('.activity-player');
  await expect(player).toBeVisible();
  const answers = {};
  if (quiz) {
    for (const [index, question] of activity.content.questions.entries()) {
      const expected = stage.bank.questions.find(item => item.id === question.id).correctOptionId;
      answers[question.id] = expected;
      await player.getByRole('radio', { name: question.options.find(option => option.id === expected).text, exact: true }).check();
      if (index + 1 < activity.content.questions.length) await player.getByRole('button', { name: 'Siguiente', exact: true }).click();
    }
  } else {
    const grid = player.getByRole('region', { name: 'Cuadrícula del crucigrama' });
    const cells = new Map();
    for (const clue of activity.content.clues) {
      const word = stage.bank.words.find(item => item.id === clue.id).answer;
      answers[clue.id] = word;
      assert.equal(word.length, clue.length);
      [...word].forEach((letter, index) => {
        const row = clue.row + 1 + (clue.direction === 'DOWN' ? index : 0);
        const column = clue.column + 1 + (clue.direction === 'ACROSS' ? index : 0);
        const key = 'Fila ' + row + ', columna ' + column;
        if (cells.has(key)) assert.equal(cells.get(key), letter);
        cells.set(key, letter);
      });
    }
    assert(cells.size < Object.values(answers).reduce((total, answer) => total + answer.length, 0));
    for (const [cell, letter] of cells) await grid.getByRole('textbox', { name: new RegExp('^' + cell + '(?:, inicio [0-9]+)?$') }).fill(letter);
  }
  const attempt = await waitResponse(page, 'POST', '/api/bff/activities/' + stage.published + '/submissions',
    () => player.getByRole('button', { name: 'Enviar respuestas', exact: true }).click());
  assert.equal(attempt.body.percentage, 100);
  const stored = await prepare(context, '/activities/' + stage.published + '/submissions/' + attempt.body.attemptId);
  assert.equal(stored.percentage, 100);
  stage.attemptId = stored.attemptId;
  stage.percentage = stored.percentage;
  stage.answers = answers;
  save();
  await expect(page.getByRole('region', { name: 'Evaluación de Spring' })).toBeVisible();
}

try {
  const owner = await browser.newContext({ baseURL });
  await prepare(owner, '/auth/login', { method: 'POST', body: credentials });
  const me = await prepare(owner, '/users/me');
  const name = 'H7-E · Generación Gemini sintética ' + state.run;
  state.subject ??= (await prepare(owner, '/subjects')).find(subject => subject.name === name)?.id ??
    (await prepare(owner, '/subjects', { method: 'POST', expected: 201, body: { name, description: 'Prueba sintética de H7-E.' } })).id;
  save();
  step = 'cargar y extraer documentos sintéticos';
  const a = await upload(owner, state.subject, 'H7-E-astronomia-sintetica-a.pdf', [
    'La LUNA es el satelite natural de la TIERRA.',
    'MARTE se conoce como el planeta rojo.',
    'La TIERRA es el tercer planeta del sistema solar.',
    'La ORBITA es la trayectoria de un astro alrededor de otro.',
  ]);
  const b = await upload(owner, state.subject, 'H7-E-astronomia-sintetica-b.pdf', [
    'MERCURIO es el planeta mas cercano al SOL.',
    'JUPITER es el planeta mas grande del sistema solar.',
    'SATURNO es reconocido por sus anillos.',
  ]);
  if (!state.controls) {
    const pending = await upload(owner, state.subject, 'H7-E-sintetico-pendiente.pdf', ['Documento sin procesar para prueba H7-E.'], false);
    const bad = { requestId: randomUUID(), documentIds: [pending.documentId], type: 'QUIZ', topic, count: 1, gridSize: 15, externalProcessingConsent: true };
    const absent = await prepare(owner, '/subjects/' + state.subject + '/activity-drafts', { method: 'POST', expected: 409, body: bad });
    assert.equal(absent.code, 'TEXT_NOT_READY');
    const noConsent = await prepare(owner, '/subjects/' + state.subject + '/activity-drafts', { method: 'POST', expected: 400, body: { ...bad, documentIds: [a.documentId], externalProcessingConsent: false } });
    assert.equal(noConsent.code, 'CONSENT_REQUIRED');

    step = 'validar aislamiento documental';
    const foreign = await browser.newContext({ baseURL });
    const other = { email: 'h7e-' + randomUUID() + '@example.test', password: 'H7E!Synthetic_' + randomUUID() + '#42' };
    await prepare(foreign, '/auth/register', { method: 'POST', expected: 201, body: { ...other, name: 'Cuenta sintética H7-E' } });
    await prepare(foreign, '/auth/login', { method: 'POST', body: other });
    const otherSubject = (await prepare(foreign, '/subjects', {
      method: 'POST', expected: 201, body: { name: 'H7-E · Control sintético ' + state.run },
    })).id;
    const forbidden = await prepare(foreign, '/subjects/' + otherSubject + '/activity-drafts', { method: 'POST', expected: 403, body: { ...bad, documentIds: [a.documentId] } });
    assert.equal(forbidden.code, 'FORBIDDEN');
    state.controls = { notReady: absent.code, missingConsent: noConsent.code, otherOwner: forbidden.code };
    save();
  }
  const page = await owner.newPage();
  const failures = [];
  for (const [kind, viewport] of [['QUIZ', { width: 1440, height: 950 }], ['CROSSWORD', { width: 375, height: 812 }]]) {
    if (state[kind]?.attemptId) continue;
    await page.setViewportSize(viewport);
    try {
      await testActivity(owner, page, kind, [a, b], me.id);
      delete state[kind].failure;
    } catch (error) {
      const failure = step + ' · ' + error.message;
      (state[kind] ??= {}).failure = failure;
      failures.push(failure);
    }
    save();
  }
  if (failures.length) {
    step = 'flujos de generación';
    throw new Error(failures.join(' | '));
  }
  step = 'consultar progreso y aprendizaje adaptativo';
  const activityIds = [state.QUIZ.published, state.CROSSWORD.published];
  const hasActivities = value => value.status === 'AVAILABLE' && activityIds.every(id =>
    value.items.some(item => item.activityId === id && item.attemptCount === 1 && item.bestScore === 1 && item.lastScore === 1));
  let progress;
  for (let i = 0; i < 15; i++) {
    progress = await prepare(owner, '/subjects/' + state.subject + '/progress?limit=10');
    if (hasActivities(progress)) break;
    await delay(1500);
  }
  assert(hasActivities(progress));
  const times = progress.items.filter(item => activityIds.includes(item.activityId)).map(item => Date.parse(item.lastAttemptAt));
  const dates = new URLSearchParams({ from: new Date(Math.min(...times) - 1000).toISOString(),
    to: new Date(Math.max(...times) + 1000).toISOString() });
  const indicators = await prepare(owner, '/subjects/' + state.subject + '/indicators?' + dates);
  assert.equal(indicators.status, 'AVAILABLE');
  assert.equal(indicators.indicators.attemptCount, 2);
  assert.equal(indicators.indicators.averageScore, 1);
  const recommendations = await prepare(owner, '/subjects/' + state.subject + '/learning/recommendations');
  assert(recommendations.observationCount >= 2);
  assert(recommendations.topics.some(item => item.topic === topic && item.observationCount >= 2));
  state.learning = { observations: recommendations.observationCount, progressAttempts: indicators.indicators.attemptCount, model: recommendations.modelVersion };
  save();
  console.log('Gemini real: Quiz y Crucigrama generados, editados, publicados y evaluados al 100 %. Progreso y aprendizaje adaptativo verificados.');
} catch (error) {
  console.error('Control H7-E: ' + step + ' · ' + error.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
