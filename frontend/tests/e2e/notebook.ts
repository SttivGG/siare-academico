import { expect, type Page } from "@playwright/test";

export async function openNotebookTool(page: Page, tool: "practice" | "catalog" | "bank" | "attempt") {
  await expect(page.locator("[data-workspace-layout]")).toBeVisible();
  const state = page.locator("#learning-title");
  const tools = page.getByRole("navigation", { name: "Herramientas de práctica" });
  const panels = page.getByRole("navigation", { name: "Paneles del cuaderno" });
  const link = page.getByRole("button", { name: tool === "bank" ? "Preparar banco manual" : "Ver catálogo", exact: true });
  if (tool === "bank" && await page.getByLabel("Editar banco JSON").isVisible()) return;
  if (tool === "catalog" && await page.locator(".catalog-picker").isVisible()) return;
  if ((tool === "bank" || tool === "catalog") && await link.isVisible()) {
    await link.click();
    return;
  }
  if (await panels.isVisible()) await panels.getByRole("button", { name: "Estudio", exact: true }).click();
  await tools.getByRole("button", { name: tool === "attempt" ? "Consultar intentos" : "Quiz y Crucigrama", exact: true }).click();
  await expect(state).toBeVisible();
  if (tool === "bank" || (tool === "catalog" && !(await page.locator(".catalog-picker").isVisible()))) await link.click();
}
