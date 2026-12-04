import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export const secureCookie = () => process.env.SESSION_COOKIE_SECURE !== "false";
export const sessionName = () => secureCookie() ? "__Host-siare_session" : "siare_session";
export const refreshName = () => secureCookie() ? "__Host-siare_refresh" : "siare_refresh";
export const challengeName = () => secureCookie() ? "__Host-siare_mfa" : "siare_mfa";

export async function sessionToken() {
  return (await cookies()).get(sessionName())?.value;
}

export const requireStudent = cache(async (): Promise<{ id: string; name: string; email: string }> => {
  const token = await sessionToken();
  if (!token) {
    if ((await cookies()).has(refreshName())) redirect("/sesion/renovar");
    redirect("/login?sesion=expirada");
  }
  let response: Response;
  try {
    response = await fetch(`${process.env.CORE_API_URL}/api/v1/users/me`, {
      headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(8000),
    });
  } catch { throw new Error("No se pudo conectar con SIARE. Vuelve a intentarlo."); }
  if (response.status === 401) {
    if ((await cookies()).has(refreshName())) redirect("/sesion/renovar");
    redirect("/login?sesion=expirada");
  }
  if (!response.ok) throw new Error("No se pudo comprobar la sesión. Vuelve a intentarlo.");
  return response.json();
});
