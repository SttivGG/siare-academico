const assert = require('node:assert/strict');
const { writeFileSync } = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const artifact = path.resolve(__dirname, '..');
const repo = path.resolve(artifact, '../..');
const { chromium } = require(process.env.QA_PLAYWRIGHT_MODULE ?? path.join(repo, 'frontend/node_modules/playwright'));
const local = 'http://127.0.0.1:3100';

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.QA_CHROMIUM });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.route('**/*', (route) => {
      const req = route.request();
      const url = new URL(req.url());
      return req.method() === 'GET' && (url.origin === local || ['file:', 'data:'].includes(url.protocol))
        ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    const report = pathToFileURL(path.join(artifact, 'reports/index.html')).href;
    await page.goto(report);
    assert.match(await page.title(), /SIARE/);
    const state = await page.evaluate(async () => {
      const figures = [...document.querySelectorAll('figure img')];
      for (const img of figures) img.loading = 'eager';
      await Promise.all(figures.map((img) => img.decode()));
      return { horizontal_overflow: document.documentElement.scrollWidth > innerWidth,
        figures: figures.length, nav_links: document.querySelectorAll('nav a').length };
    });
    assert.equal(state.horizontal_overflow, false);
    assert.equal(state.figures, 12);
    await page.getByRole('navigation').getByRole('link', { name: 'Aceptación' }).click();
    assert.equal(new URL(page.url()).hash, '#aceptacion');
    const expected = [['/', /SIARE/i], ['/login', /SIARE|Iniciar sesión/i]];
    const health = [];
    for (const [url, title] of expected) {
      const response = await page.goto(local + url, { waitUntil: 'domcontentloaded' });
      assert.equal(response.status(), 200);
      assert.match(await page.title(), title);
      health.push({ path: url, status: 200, expected_title: true });
    }
    const response = await page.goto(local + '/api/health');
    assert.equal(response.status(), 200);
    health.push({ path: '/api/health', status: 200 });
    writeFileSync(path.join(artifact, 'raw/browser-verification.json'), JSON.stringify({
      utc: new Date().toISOString(), browser: browser.version(), mobile_report: state, original_public_get: health,
    }, null, 2) + '\n');
  } finally { await browser.close(); }
})().catch((error) => { console.error(error.message); process.exitCode = 1; });
