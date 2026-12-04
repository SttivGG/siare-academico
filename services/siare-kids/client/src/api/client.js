export async function api(path, { token, body, method = 'GET', keepalive = false } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
  const response = await fetch(`/api${path}`, { method, headers, body:headers['Content-Type'] ? JSON.stringify(body) : body, keepalive, signal:AbortSignal.timeout(18_000) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error ?? 'No se pudo completar la solicitud.');
    error.status = response.status;
    throw error;
  }
  return data;
}
