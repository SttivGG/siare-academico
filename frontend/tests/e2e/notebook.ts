import { expect, type Page } from "@playwright/test";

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

export async function startNotebookAttempt(page: Page, subject: string, origin: string) {
  const response = await page.request.post(`/api/bff/subjects/${subject}/activities`, {
    headers: { Origin: origin, 'X-SIARE-CSRF': '1' },
    data: { type: 'QUIZ', topic: 'Repaso de prueba', count: 1, gridSize: 15, bank: {
      validated: true, words: [], questions: [{ id: 'q1', prompt: '¿Cuánto es dos más dos?', topic: 'Repaso de prueba',
        options: [{ id: 'a', text: 'cuatro' }, { id: 'b', text: 'cinco' }], correctOptionId: 'a', explanation: 'Suma revisada.' }],
    } },
  });
  expect(response.status()).toBe(201);
  const { activityId } = await response.json();
  await openNotebookTool(page, 'catalog');
  if (!(await page.locator('.catalog-picker').getAttribute('open') === '')) await page.locator('.catalog-picker > summary').click();
  await page.getByRole('button', { name: 'Actualizar catálogo', exact: true }).click();
  await page.locator(`.activity-card[data-activity-id="${activityId}"]`).click();
  await page.getByRole('radio', { name: 'cuatro', exact: true }).check();
  await page.getByRole('button', { name: /Volver al Cuaderno/ }).click();
  return activityId as string;
}
