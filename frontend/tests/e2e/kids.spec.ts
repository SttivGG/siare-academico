import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("Kids requiere una sesión de SIARE", async ({ page }) => {
  await page.goto("/kids");
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
  await expect(page.getByRole("heading", { name: "SIARE Kids" })).toHaveCount(0);
});

test("Kids está entre Mis materias y Sesiones y admite teclado y recarga", async ({ page, baseURL, isMobile }) => {
  const headers = { Origin: baseURL!, "X-SIARE-CSRF": "1" };
  const email = `kids-${randomUUID()}@example.test`;
  const password = `Acceso Kids ${randomUUID()}`;
  const registration = await page.request.post("/api/bff/auth/register", {
    headers, data: { name: "Estudiante Kids", email, password },
  });
  expect(registration.status()).toBe(201);
  const login = await page.request.post("/api/bff/auth/login", { headers, data: { email, password } });
  expect(login.status()).toBe(200);

  await page.goto("/inicio");
  const mobileTrigger = page.getByRole("button", { name: "Abrir navegación" });
  if (isMobile) await mobileTrigger.click();

  const navigation = page.getByRole("navigation", { name: "Navegación principal" });
  const subjects = navigation.getByRole("link", { name: "Mis materias" });
  const kids = navigation.getByRole("link", { name: "Kids", exact: true });
  const sessions = navigation.getByRole("link", { name: "Sesiones", exact: true });

  await subjects.focus();
  await page.keyboard.press("Tab");
  await expect(kids).toBeFocused();
  await expect(kids).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Tab");
  await expect(sessions).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(kids).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(/\/kids$/);
  await expect(page.getByRole("heading", { name: "SIARE Kids" })).toBeVisible();
  const iframe = page.locator('iframe[title="TaskUP Aventura"]');
  await expect(iframe).toBeVisible();
  await expect(iframe.contentFrame().getByRole("heading", { name: /Hola/ })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Ruta actual" }).getByText("Kids")).toHaveAttribute("aria-current", "page");
  await page.reload();
  await expect(page.getByRole("heading", { name: "SIARE Kids" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);

  const theme = page.getByRole("button", { name: "Tema oscuro" });
  if (await theme.getAttribute("aria-pressed") !== "true") await theme.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  if (isMobile) {
    await expect(navigation).toBeHidden();
    await mobileTrigger.click();
  } else {
    const expand = page.getByRole("button", { name: "Expandir navegación" });
    if (await expand.isVisible()) await expand.click();
  }
  await expect(kids).toHaveAttribute("aria-current", "page");
  await expect(kids.getByText("K", { exact: true })).toHaveCSS("color", "rgb(255, 148, 197)");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await kids.focus();
  await expect(kids.getByText("K", { exact: true })).toHaveCSS("animation-name", "none");

  await sessions.click();
  await expect(page).toHaveURL(/\/sesiones$/);
});
