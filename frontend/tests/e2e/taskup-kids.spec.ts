import { randomUUID } from "node:crypto";
import { expect, test, type Frame, type Page } from "@playwright/test";

type Question = { prompt: string; options: string[]; answer: number; explanation: string };
type World = { id: string; place: string; stages: { title: string; questions: Question[] }[] };

const upstream = new URL("../../../services/siare-kids/client/src/data/content.js", import.meta.url);
const iframe = (page: Page) => page.locator('iframe[title="TaskUP Aventura"]');
const stars = (game: Frame, value: number) => game.getByText(`${value} estrellas`, { exact: true });

async function gameFrame(page: Page) {
  const element = await iframe(page).elementHandle();
  const frame = await element?.contentFrame();
  if (!frame) throw new Error("El juego debe cargarse dentro de SIARE.");
  await frame.getByRole("navigation", { name: "Menú principal" }).waitFor();
  return frame;
}

async function open(game: Frame, route: string) {
  await game.evaluate((hash) => { location.hash = `#/${hash}`; }, route);
}

async function play(game: Frame, world: World, level: number, mode: string, questions: Question[]) {
  await open(game, `jugar/${world.id}/${level + 1}?modo=${mode}`);
  await expect(game.getByRole("heading", { name: world.stages[level].title })).toBeVisible();
  await game.getByRole("button", { name: "Empezar nivel" }).click();
  for (const [index, question] of questions.entries()) {
    await expect(game.getByRole("heading", { name: question.prompt, exact: true })).toBeVisible();
    const answers = game.locator(".answers").getByRole("button");
    await expect(answers).toHaveText(question.options.map((option, position) => "ABCD"[position] + option));
    await answers.nth(question.answer).click();
    await expect(game.getByText(question.explanation, { exact: true })).toBeVisible();
    const button = index === questions.length - 1 ? "Ver resultado" : "Siguiente pregunta";
    await game.getByRole("button", { name: button }).click();
  }
  await expect(game.getByRole("heading", { name: "¡Actividad completada!" })).toBeVisible();
}

function pdf() {
  const stream = "BT /F1 12 Tf 40 700 Td (Material sintetico de SIARE Kids) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let data = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = data.length;
    data += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = data.length;
  data += "xref\n0 6\n0000000000 65535 f \n";
  for (const offset of offsets) data += `${String(offset).padStart(10, "0")} 00000 n \n`;
  return Buffer.from(data + `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
}

test("TaskUP íntegro dentro de SIARE, persistencia y cambio de estudiante", async ({ page, context, baseURL, isMobile }) => {
  test.skip(isMobile, "Todos los niveles se prueban una vez. Kids conserva pruebas independientes en móvil.");
  test.setTimeout(180_000);
  const { subjects } = await import(upstream.href) as { subjects: World[] };
  const headers = { Origin: baseURL!, "X-SIARE-CSRF": "1" };
  const first = { email: `kids-a-${randomUUID()}@example.test`, password: `Acceso Kids ${randomUUID()}` };
  const second = { email: `kids-b-${randomUUID()}@example.test`, password: `Acceso Kids ${randomUUID()}` };
  const login = async (account: typeof first, register: boolean) => {
    if (register) {
      const result = await page.request.post("/api/bff/auth/register", { headers, data: { name: "Prueba Kids", ...account } });
      expect(result.status()).toBe(201);
    }
    const result = await page.request.post("/api/bff/auth/login", { headers, data: account });
    expect(result.status()).toBe(200);
  };
  const logout = async () => {
    await page.locator('summary[aria-label="Menú de cuenta"]').click();
    const response = page.waitForResponse((item) => item.url().endsWith("/auth/logout"));
    await page.getByRole("button", { name: "Cerrar sesión", exact: true }).click();
    expect((await response).ok()).toBeTruthy();
    await expect(page).toHaveURL(/\/login(?:\?|$)/);
  };
  await login(first, true);
  const session = (await context.cookies()).find((item) => item.name.endsWith("siare_session"));
  expect(session?.httpOnly).toBe(true);
  const gameRequests: Promise<boolean>[] = [];
  page.on("request", (req) => {
    if (!/^k-[a-f0-9]{32}\./.test(new URL(req.url()).hostname)) return;
    gameRequests.push(req.allHeaders().then((fields) => {
      return !fields.cookie?.includes("siare_") && !fields.referer?.startsWith(baseURL!)
        && fields.authorization !== `Bearer ${session!.value}`;
    }));
  });
  const document = page.waitForResponse((item) => item.request().isNavigationRequest()
    && /^k-[a-f0-9]{32}\./.test(new URL(item.url()).hostname));
  const response = await page.goto("/kids");
  expect(response?.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  const gameHeaders = (await document).headers();
  expect(gameHeaders["x-frame-options"]).toBeUndefined();
  expect(gameHeaders["content-security-policy"].split(";").map((part) => part.trim())).toContain(`frame-ancestors ${baseURL}`);
  let game = await gameFrame(page);
  const firstOrigin = new URL(game.url()).origin;
  expect(new URL(firstOrigin).hostname).not.toBe(new URL(baseURL!).hostname);
  expect(await iframe(page).evaluate((element: HTMLIFrameElement) => {
    try { return element.contentWindow?.document === undefined; } catch { return true; }
  })).toBe(true);

  const visited = new Set<string>();
  for (const world of subjects) {
    await open(game, `mapa?materia=${world.id}`);
    await expect(game.getByRole("heading", { name: world.place })).toBeVisible();
    for (const [level, stage] of world.stages.entries()) {
      await play(game, world, level, "story", stage.questions.slice(0, -1));
      await play(game, world, level, "audit", stage.questions.slice(-1));
      for (const question of stage.questions) visited.add(question.prompt);
    }
  }
  expect(subjects.map((world) => world.stages.length)).toEqual([3, 3, 3, 4]);
  expect(visited.size).toBe(65);
  await open(game, "guia");
  await expect(game.getByRole("img", { name: /Chispa/ }).first()).toBeVisible();
  await game.getByRole("button", { name: "Ver cómo se resuelve" }).click();
  await expect(game.getByRole("button", { name: "Ocultar solución" })).toBeVisible();
  const sound = game.getByRole("button", { name: "Silenciar sonidos" });
  await sound.click();
  await expect(game.getByRole("button", { name: "Activar sonidos" })).toBeVisible();
  await game.getByRole("button", { name: "Activar sonidos" }).click();
  await open(game, "misiones");
  await game.getByRole("button", { name: "Cobrar premio" }).first().click();
  await expect(game.getByText("Premio cobrado", { exact: true })).toBeVisible();
  await open(game, "vestuario");
  const garment = game.locator("article").filter({ hasText: "Gorra naranja" });
  await garment.getByRole("button", { name: "Probar Gorra naranja" }).click();
  await expect(game.getByRole("button", { name: "Quitar vista previa" })).toBeVisible();
  await garment.getByRole("button", { name: "Comprar" }).click();
  await expect(garment.getByText("Equipado", { exact: true })).toBeVisible();
  await page.reload();
  game = await gameFrame(page);
  await open(game, "perfil");
  await expect(stars(game, 39)).toBeVisible();

  const stale = await context.newPage();
  await stale.goto("/kids");
  const sameGame = await gameFrame(stale);
  await open(sameGame, "perfil");
  await expect(stars(sameGame, 39)).toBeVisible();
  await logout();
  await expect(stale).toHaveURL(/\/login(?:\?|$)/);
  await expect(iframe(stale)).toHaveCount(0);

  await login(second, true);
  await page.goto("/kids");
  game = await gameFrame(page);
  expect(new URL(game.url()).origin).not.toBe(firstOrigin);
  await open(game, "perfil");
  await expect(stars(game, 0)).toBeVisible();
  await logout();
  await login(first, false);
  await page.goto("/kids");
  game = await gameFrame(page);
  expect(new URL(game.url()).origin).toBe(firstOrigin);
  await open(game, "perfil");
  await expect(stars(game, 39)).toBeVisible();

  const nativeName = `Kids${randomUUID().slice(0, 8)}`;
  const nativePassword = randomUUID();
  const websocket = page.waitForEvent("websocket", { predicate: (socket) => socket.url().includes("/socket.io/") });
  await open(game, "cuenta");
  await game.getByLabel("Nombre de explorador").fill(nativeName);
  await game.getByLabel("Contraseña").fill(nativePassword);
  await game.getByRole("button", { name: "Crear cuenta", exact: true }).click();
  await expect(game.getByRole("heading", { name: nativeName })).toBeVisible();
  await websocket;
  await expect(stars(game, 39)).toBeVisible();
  await open(game, "biblioteca");
  await game.getByLabel("Agregar un PDF").setInputFiles({ name: "kids.pdf", mimeType: "application/pdf", buffer: pdf() });
  await game.getByRole("button", { name: "Guardar material" }).click();
  await expect(game.getByRole("button", { name: /kids\.pdf/ })).toBeVisible();
  await page.reload();
  game = await gameFrame(page);
  await open(game, "biblioteca");
  await game.getByRole("button", { name: /kids\.pdf/ }).click();
  await expect(game.locator(".material-text")).toContainText("Material sintetico de SIARE Kids");

  const synchronized = await context.newPage();
  await synchronized.goto("/kids");
  const remote = await gameFrame(synchronized);
  const displayedXP = remote.locator(".top-actions .xp");
  const xpBeforeQuiz = Number.parseInt(await displayedXP.innerText(), 10);
  await play(game, subjects[0], 0, "quiz", subjects[0].stages[0].questions.slice(0, -1));
  await expect(displayedXP).toHaveText(`${xpBeforeQuiz + 40} XP`);
  await synchronized.close();

  await logout();
  await login(second, false);
  await page.goto("/kids");
  game = await gameFrame(page);
  await open(game, "biblioteca");
  await expect(game.getByRole("link", { name: "Entrar o crear cuenta" })).toBeVisible();
  await open(game, "cuenta");
  await game.getByRole("button", { name: "Entrar", exact: true }).click();
  await game.getByLabel("Nombre de explorador").fill(nativeName);
  await game.getByLabel("Contraseña").fill(nativePassword);
  await game.getByRole("button", { name: "Iniciar sesión", exact: true }).click();
  await expect(game.getByText("El nombre o la contraseña no coinciden.", { exact: true })).toBeVisible();
  expect(gameRequests.length).toBeGreaterThan(0);
  expect((await Promise.all(gameRequests)).every(Boolean)).toBe(true);
});
