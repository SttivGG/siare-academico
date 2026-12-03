import { randomUUID } from "node:crypto";
import { expect, test, type Page, type APIRequestContext } from "@playwright/test";

export async function expandNotebookSource(page: Page, filename: string) {
  const summary = page.locator('.document-list > li > details > summary').filter({ has: page.getByText(filename, { exact: true }) });
  await expect(summary).toBeVisible();
  const details = summary.locator('..');
  if (await details.getAttribute('open') === null) await summary.click();
  return details;
}

export async function openNotebookTool(page: Page, tool: "practice" | "catalog" | "attempt") {
  await expect(page.locator("[data-workspace-layout]")).toBeVisible();
  const tools = page.getByRole("navigation", { name: "Herramientas de práctica" });
  const panels = page.getByRole("navigation", { name: "Paneles del cuaderno" });
  const back = page.getByRole("button", { name: /Volver al Cuaderno/ });
  if (await back.isVisible()) await back.click();
  if (tool === "catalog" && await page.locator(".catalog-picker").isVisible()) return;
  if (await panels.isVisible()) await panels.getByRole("button", { name: "Estudio", exact: true }).click();
  const label = { practice: "Generar", catalog: "Mis actividades", attempt: "Consultar intentos" }[tool];
  await tools.getByRole("button", { name: label, exact: true }).click();
  await expect(page.locator("#learning-title")).toBeAttached();
}

// The loopback test upstream provisions deterministic activities for UI regressions.
export async function fixtureActivity(request: APIRequestContext, subject: string, headers: Record<string, string>,
    data: Record<string, unknown>) {
  test.skip(!process.env.E2E_TEST_SCOPE, 'Deterministic academic fixtures require the isolated browser configuration.');
  const response = await request.post(`/api/bff/subjects/${subject}/activity-generation`, {
    headers, data: { ...data, requestId: randomUUID() },
  });
  expect(response.status()).toBe(201);
  return response.json();
}

export async function startNotebookAttempt(page: Page, subject: string, origin: string) {
  const { activityId } = await fixtureActivity(page.request, subject, { Origin: origin, 'X-SIARE-CSRF': '1' },
    { type: 'QUIZ', topic: 'Repaso de prueba', count: 1, gridSize: 15, bank: {
      validated: true, words: [], questions: [{ id: 'q1', prompt: '¿Cuánto es dos más dos?', topic: 'Repaso de prueba',
        options: [{ id: 'a', text: 'cuatro' }, { id: 'b', text: 'cinco' }], correctOptionId: 'a', explanation: 'Suma revisada.' }],
    } });
  await openNotebookTool(page, 'catalog');
  if (!(await page.locator('.catalog-picker').getAttribute('open') === '')) await page.locator('.catalog-picker > summary').click();
  await page.getByRole('button', { name: 'Actualizar catálogo', exact: true }).click();
  await page.locator(`.activity-card[data-activity-id="${activityId}"]`).click();
  await page.getByRole('radio', { name: 'cuatro', exact: true }).check();
  await page.getByRole('button', { name: /Volver al Cuaderno/ }).click();
  return activityId as string;
}
