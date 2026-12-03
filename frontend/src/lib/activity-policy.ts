// Public academic routes. Editorial operations stay inside Spring.
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
export const UUID = new RegExp(`^${uuid}$`, 'i');
const catalog = new RegExp(`^subjects/${uuid}/activities$`, 'i');
const activity = new RegExp(`^activities/${uuid}$`, 'i');
const submission = new RegExp(`^activities/${uuid}/submissions$`, 'i');
const result = new RegExp(`^activities/${uuid}/submissions/${uuid}$`, 'i');
const generation = new RegExp(`^subjects/${uuid}/activity-generation$`, 'i');
const generationReceipt = new RegExp(`^subjects/${uuid}/activity-generation/${uuid}$`, 'i');
const activityName = new RegExp(`^subjects/${uuid}/activity-generation/name/(QUIZ|CROSSWORD)$`);
export function generationRoute(method: string, path: string) { return method === 'POST' && generation.test(path); }
export function activityGenerationRoute(method: string, path: string) {
  return generationRoute(method, path) || method === 'GET' && (generationReceipt.test(path) || activityName.test(path));
}
export function playerRoute(method: string, path: string) {
  return generationRoute(method, path) || method === 'GET' && (generationReceipt.test(path) || activity.test(path));
}
export function activityRoute(method: string, path: string) {
  return method === 'GET' ? catalog.test(path) || activity.test(path) || result.test(path)
    : method === 'POST' && submission.test(path);
}
export function bodyLimit(method: string, path: string) {
  return method === 'POST' && submission.test(path) ? 64 * 1024 : 16_384;
}
export function activityQuery(path: string, params: URLSearchParams): URLSearchParams | null {
  if (!catalog.test(path)) return new URLSearchParams();
  const query = new URLSearchParams();
  const limit = params.get('limit'); const cursor = params.get('cursor');
  if (limit !== null) {
    if (!/^\d{1,3}$/.test(limit) || Number(limit) < 1 || Number(limit) > 100) return null;
    query.set('limit', limit);
  }
  if (cursor !== null) { if (!UUID.test(cursor)) return null; query.set('cursor', cursor); }
  return query;
}
