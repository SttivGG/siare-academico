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
const mode = process.argv[4];
const matrix = mode === 'matrix' || mode === 'baseline';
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
  const pages = Array.isArray(lines[0]) ? lines : [lines];
  const items = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [' + pages.map((_, index) => (4 + 2 * index) + ' 0 R').join(' ') + '] /Count ' + pages.length + ' >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  for (const page of pages) {
    const body = 'BT /F1 11 Tf 36 360 Td ' + page.map((line, index) =>
      (index ? '0 -22 Td ' : '') + '(' + line.replace(/[\\()]/g, '\\$&') + ') Tj').join('\n') + '\nET\n';
    items.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 620 430] /Resources << /Font << /F1 3 0 R >> >> /Contents '
      + (items.length + 2) + ' 0 R >>', '<< /Length ' + Buffer.byteLength(body) + ' >>\nstream\n' + body + 'endstream');
  }
  let result = '%PDF-1.4\n';
  const offsets = ['0000000000 65535 f \n'];
  for (const [index, item] of items.entries()) {
    offsets.push(String(Buffer.byteLength(result)).padStart(10, '0') + ' 00000 n \n');
    result += (index + 1) + ' 0 obj\n' + item + '\nendobj\n';
  }
  const xref = Buffer.byteLength(result);
  const size = offsets.length;
  return Buffer.from(result + 'xref\n0 ' + size + '\n' + offsets.join('') + 'trailer\n<< /Size ' + size
    + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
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
    if (document.status === 'FAILED') throw new Error('Extracción del PDF sintético fallida (' + (document.errorCode ?? 'UNKNOWN') + ').');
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

async function testActivity(context, page, kind, docs, studentId, scenario = {}) {
  const quiz = kind === 'QUIZ';
  const stage = state[scenario.key ?? kind] ??= {};
  const scope = scenario.topic ?? topic;
  const workspace = '/materias/' + state.subject;
  const generation = '/subjects/' + state.subject + '/activity-drafts';
  step = kind + ' abrir Sorvo';
  assert.equal((await page.goto(workspace)).status(), 200);
  const tools = page.getByRole('navigation', { name: 'Herramientas de práctica' });
  const panel = page.getByRole('region', { name: 'Generación con Gemini' });
  await page.evaluate(({ user, subject, input }) => {
    const key = 'siare.gemini.' + user + '.' + subject;
    if (input) sessionStorage.setItem(key, JSON.stringify(input));
    else sessionStorage.removeItem(key);
  }, { user: studentId, subject: state.subject, input: stage.input });
  await expect(page.locator('[data-workspace-layout]')).toBeVisible();
  const panels = page.getByRole('navigation', { name: 'Paneles del cuaderno' });
  if (await panels.isVisible()) await panels.getByRole('button', { name: 'Estudio', exact: true }).click();
  await tools.getByRole('button', { name: 'Quiz y Crucigrama', exact: true }).click();
  let draft;
  if (!stage.published) {
    step = kind + ' generar borrador real';
    if (stage.input) {
      draft = await prepare(context, '/activity-drafts/' + stage.input.requestId, { expected: [200, 404, 409] });
    }
    if (!draft?.draftId) {
      if (stage.input) {
        await expect(panel.getByLabel('Tema o alcance')).toHaveValue(scope);
      } else {
        await panel.getByRole('radio', { name: quiz ? 'Generar Quiz' : 'Generar Crucigrama', exact: true }).check();
        const chosen = scenario.key || quiz ? docs : [docs[0]];
        for (const doc of chosen) await panel.getByRole('checkbox', { name: doc.originalFilename, exact: true }).check();
        await panel.getByLabel('Tema o alcance').fill(scope);
        await panel.getByLabel(quiz ? 'Cantidad de preguntas' : 'Cantidad de términos').fill(String(scenario.count ?? 2));
        if (scenario.grid) await panel.getByLabel('Tamaño de cuadrícula').fill(String(scenario.grid));
        await panel.getByRole('checkbox', { name: /^Autorizo enviar fragmentos/ }).check();
      }
      const ready = page.waitForRequest(request => request.url().endsWith('/api/bff' + generation) && request.method() === 'POST');
      const response = waitResponse(page, 'POST', '/api/bff' + generation,
        () => panel.getByRole('button', { name: /^(Generar borrador con Gemini|Reintentar generación)$/ }).click());
      const submitted = (await ready).postDataJSON();
      if (stage.input) assert.equal(submitted.requestId, stage.input.requestId);
      stage.input = submitted; save();
      try {
        draft = (await response).body;
      } catch (error) {
        await expect(panel.getByRole('alert')).toBeVisible();
        await expect(panel.getByLabel('Tema o alcance')).toHaveValue(scope);
        await expect(panel.getByLabel(quiz ? 'Cantidad de preguntas' : 'Cantidad de términos')).toHaveValue(String(scenario.count ?? 2));
        for (const doc of scenario.key || quiz ? docs : [docs[0]]) {
          await expect(panel.getByRole('checkbox', { name: doc.originalFilename, exact: true })).toBeChecked();
        }
        stage.retained = true;
        save();
        throw error;
      }
    }
    if (mode === 'baseline') return;
    assert.equal(draft.generatorVersion, 'gemini/' + expectedModel);
    assert.equal(draft.draft.validated, false);
    assert.equal(draft.draftId, stage.input.requestId);
    assert.equal(draft.type, kind);
    const fragmentsByDocument = new Map();
    for (const doc of docs) {
      const extracted = await prepare(context, '/documents/' + doc.documentId + '/text');
      fragmentsByDocument.set(doc.documentId, extracted.fragments);
    }
    for (const item of [...draft.draft.questions, ...draft.draft.words]) {
      assert(item.source.quote && item.explanation);
      const source = draft.sources.find(value => value.sourceIndex === item.source.fragmentIndex);
      assert(source && stage.input.documentIds.includes(source.documentId));
      const fragment = fragmentsByDocument.get(source.documentId).find(value => value.index === source.fragmentIndex);
      assert(fragment?.text.includes(item.source.quote));
      const normalize = value => value.toUpperCase().normalize('NFC').replaceAll('Ñ', '\uE000').normalize('NFD')
        .replace(/\p{M}|[\s-]/gu, '').replaceAll('\uE000', 'Ñ');
      const answer = quiz ? item.options.find(value => value.id === item.correctOptionId)?.text : item.answer;
      assert(answer && normalize(item.source.quote).includes(normalize(answer)));
      assert(normalize(item.explanation).includes(normalize(answer)));
    }
    const replay = await prepare(context, generation, { method: 'POST', body: stage.input });
    assert.equal(replay.draftId, draft.draftId);
    await expect(panel.getByText('Borrador disponible.', { exact: true })).toBeVisible();
    if (!matrix) assert(!(await prepare(context, '/subjects/' + state.subject + '/activities')).items.some(item => item.type === kind));
    step = kind + ' revisar y guardar';
    if (draft.draftRevision === 1) {
      const text = panel.getByLabel(quiz ? 'Enunciado' : 'Pista', { exact: true }).first();
      await text.fill((await text.inputValue()) + ' [revisada H7-E]');
      const edited = await waitResponse(page, 'PUT', '/api/bff/activity-drafts/' + draft.draftId,
        () => panel.getByRole('button', { name: 'Guardar cambios', exact: true }).click());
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
    await page.screenshot({ path: logFile.replace(/\.json$/, '-' + (scenario.key ?? kind).toLowerCase() + '.png'), fullPage: true });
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
  const player = page.locator('[data-study-player]');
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
    () => player.getByRole('button', { name: 'Finalizar y calificar', exact: true }).click());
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
  if (matrix) {
    const technical = await upload(owner, state.subject, 'transacciones-tecnico.pdf', [
      'Una TRANSACCION es una unidad de trabajo. El AISLAMIENTO evita interferencias entre transacciones.',
      'La ATOMICIDAD garantiza que todos los cambios se apliquen juntos.',
      'El indice B-TREE organiza claves para busquedas por rango.',
      'La DURABILIDAD conserva los cambios confirmados despues de un reinicio.',
      'La CONSISTENCIA conserva las invariantes definidas en la base de datos.',
      'Un SAVEPOINT marca un punto intermedio dentro de una transaccion abierta.',
      'Una lectura FANTASMA devuelve nuevas filas despues de repetir la misma consulta.',
      'Un INTERBLOQUEO ocurre cuando dos transacciones esperan recursos mutuamente.',
    ]);
    const code = await upload(owner, state.subject, 'transacciones-tabla-sql.pdf', [
      'COMANDO SQL       EFECTO',
      'BEGIN inicia una transaccion.',
      'COMMIT confirma la transaccion.',
      'ROLLBACK revierte los cambios pendientes.',
      'Ejemplo SQL: BEGIN; UPDATE notas SET estado = 1; COMMIT;',
      'MVCC conserva multiples versiones de cada fila.',
      'WAL registra cambios antes de escribir las paginas.',
      'Un BLOQUEO exclusivo impide que otra transaccion modifique la misma fila.',
      'El registro REDO permite reaplicar cambios al recuperarse de un fallo.',
    ]);
    const short = await upload(owner, state.subject, 'ciclo-agua-breve.pdf', [
      'La EVAPORACION transforma el agua liquida en vapor.',
      'La CONDENSACION forma gotas cuando se enfria el vapor de agua.',
      'La PRECIPITACION devuelve agua de las nubes a la superficie.',
      'La INFILTRACION permite que parte del agua penetre en el suelo.',
    ]);
    const long = await upload(owner, state.subject, 'estructuras-datos-12-paginas.pdf', [
      ['Una PILA devuelve primero el ultimo elemento agregado.', 'PUSH inserta un elemento en el tope de una pila.', 'POP retira el elemento que ocupa el tope.'],
      ['Una COLA devuelve primero el elemento que entro primero.', 'Una DEQUE admite inserciones por ambos extremos.', 'Una COLA CIRCULAR reutiliza posiciones liberadas.'],
      ['Una LISTA ENLAZADA recorre sus elementos siguiendo referencias.', 'Un NODO almacena un valor y una referencia al siguiente.', 'La CABEZA apunta al primer nodo.'],
      ['Un ARREGLO guarda elementos en posiciones contiguas.', 'Un INDICE identifica una posicion del arreglo.', 'El DESPLAZAMIENTO mide la distancia respecto del inicio.'],
      ['Un GRAFO combina vertices y aristas.', 'Una ARISTA conecta vertices.', 'Un CAMINO es una secuencia de vertices conectados.'],
      ['La RAIZ es el primer nodo de un arbol enraizado.', 'Una HOJA no tiene hijos.', 'La PROFUNDIDAD cuenta las aristas desde la raiz.'],
      ['Un MONTICULO minimo mantiene el menor valor en la raiz.', 'La PRIORIDAD ordena que elemento se atiende primero.', 'Un MONTICULO binario se puede almacenar en un arreglo.'],
      ['Una TABLA HASH asigna claves a posiciones mediante una funcion.', 'Una COLISION ocurre cuando dos claves apuntan a la misma posicion.', 'El ENCADENAMIENTO agrupa claves que colisionan.'],
      ['La BUSQUEDA BINARIA divide un intervalo ordenado en dos partes.', 'La BUSQUEDA LINEAL comprueba los elementos uno por uno.', 'Un PIVOTE divide los elementos durante una particion.'],
      ['La RECURRENCIA relaciona un resultado con casos menores.', 'El CASO BASE detiene la recursion.', 'Una LLAMADA RECURSIVA resuelve una parte mas pequena del problema.'],
      ['Un TRIE comparte los prefijos de varias cadenas.', 'Un PREFIJO es una parte inicial de una cadena.', 'Un MARCADOR distingue el final de una clave almacenada.'],
      ['Un CONJUNTO conserva elementos sin duplicados.', 'La UNION incluye los elementos de ambos conjuntos.', 'La INTERSECCION conserva solo los elementos comunes a ambos conjuntos.'],
    ]);
    const cases = [
      { key: 'quiz-tecnico-multiple', kind: 'QUIZ', docs: [technical, code], count: 12, topic: 'Transacciones de bases de datos' },
      { key: 'quiz-breve', kind: 'QUIZ', docs: [short], count: 1, topic: 'Ciclo del agua' },
      { key: 'quiz-extenso', kind: 'QUIZ', docs: [long], count: 18, topic: 'Estructuras de datos' },
      { key: 'crucigrama-codigo', kind: 'CROSSWORD', docs: [code], count: 4, grid: 16, topic: 'Comandos SQL y transacciones' },
      { key: 'crucigrama-extenso', kind: 'CROSSWORD', docs: [long], count: 6, grid: 21, topic: 'Estructuras de datos' },
    ];
    const page = await owner.newPage();
    const failures = [];
    for (const scenario of mode === 'baseline' ? cases.slice(0, 1) : cases) {
      if (state[scenario.key]?.attemptId) continue;
      await page.setViewportSize(scenario.kind === 'QUIZ' ? { width: 1440, height: 950 } : { width: 375, height: 812 });
      try {
        await testActivity(owner, page, scenario.kind, scenario.docs, me.id, scenario);
        delete state[scenario.key].failure;
        console.log(scenario.key, state[scenario.key].input.requestId, mode === 'baseline' ? '200' : 'ciclo completo 100 %');
      } catch (error) {
        const run = state[scenario.key] ??= {};
        run.failure = /^HTTP \d{3} [A-Z_]+$/.test(error.message) ? error.message : step;
        failures.push(scenario.key);
        console.error(scenario.key, run.input?.requestId ?? 'sin solicitud', run.failure);
      }
      save();
    }
    if (failures.length) throw new Error(failures.join(', '));
  } else {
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
  }
} catch (error) {
  console.error('Control H7-E: ' + step + ' · ' + error.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
