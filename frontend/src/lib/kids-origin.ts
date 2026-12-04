import { createHmac } from "node:crypto";
import { appOrigin } from "./public-origin";

export function kidsBase(value = process.env.KIDS_GAME_ORIGIN, parent = appOrigin()): URL | null {
  if (!value || !parent) return null;
  const origin = appOrigin(value);
  if (!origin) return null;
  const base = new URL(origin);
  const parentHost = new URL(parent).hostname;
  if (!/^[a-z][a-z0-9.-]*[a-z0-9]$/.test(base.hostname)
    || parentHost === base.hostname || parentHost.endsWith(`.${base.hostname}`)) return null;
  return base;
}

export function kidsUrl(base: URL, studentId: string, key: string): string {
  if (!studentId || !/^[a-f0-9]{64}$/.test(key)) throw new Error("Configuración de SIARE Kids inválida.");
  const partition = createHmac("sha256", Buffer.from(key, "hex"))
    .update("siare-kids:origin:v1\0").update(studentId).digest("hex").slice(0, 32);
  return `${base.protocol}//k-${partition}.${base.host}/`;
}
