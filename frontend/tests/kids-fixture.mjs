// Upstream Core de prueba. Cada sesión corresponde a un estudiante distinto.
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";

const port = process.env.KIDS_TEST_PORT || "3138";
const accounts = new Map();
const sessions = new Map();
const core = createServer(async (request, response) => {
  const send = (status, data) => {
    response.writeHead(status, { "Content-Type": "application/json" });
    response.end(data === undefined ? undefined : JSON.stringify(data));
  };
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const data = chunks.length ? JSON.parse(Buffer.concat(chunks)) : {};
  const path = request.url.split("?")[0].replace("/api/v1", "");
  const token = request.headers.authorization?.replace(/^Bearer /, "");
  const user = sessions.get(token);
  if (path === "/health") return send(200, { status: "UP" });
  if (path === "/auth/oidc/providers") return send(200, []);
  if (path === "/auth/register") {
    if (accounts.has(data.email)) return send(409);
    const newUser = { id: randomUUID(), name: data.name, email: data.email };
    accounts.set(data.email, { user: newUser, password: data.password });
    return send(201, newUser);
  }
  if (path === "/auth/login") {
    const account = accounts.get(data.email);
    if (!account || account.password !== data.password) return send(401);
    const accessToken = randomUUID();
    sessions.set(accessToken, account.user);
    return send(200, {
      accessToken, refreshToken: randomUUID(),
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      refreshExpiresAt: new Date(Date.now() + 7200_000).toISOString(),
    });
  }
  if (path === "/auth/logout") {
    sessions.delete(token);
    return send(204);
  }
  if (!user) return send(401);
  if (path === "/users/me") return send(200, user);
  if (path === "/users/me/identity") return send(200, { userId: user.id, role: "USER", enabled: true });
  if (path === "/users/me/sessions" || path === "/subjects") return send(200, []);
  return send(404);
});
await new Promise((resolve) => core.listen(0, "127.0.0.1", resolve));
const next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", port], {
  stdio: "inherit",
  env: {
    ...process.env,
    CORE_API_URL: `http://127.0.0.1:${core.address().port}`,
    APP_ORIGIN: `http://127.0.0.1:${port}`,
    SESSION_COOKIE_SECURE: "false",
    NEXT_TELEMETRY_DISABLED: "1",
  },
});
const stop = () => next.kill();
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
next.on("exit", () => core.close());
