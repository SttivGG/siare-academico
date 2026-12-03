import { UUID } from './activity-policy.ts';

const utc = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

export function progressResource(path: string) {
  const [prefix, subject, resource, ...rest] = path.split('/');
  if (prefix === 'subjects' && UUID.test(subject ?? '') && rest.length === 0
      && (resource === 'progress' || resource === 'indicators')) return resource;
}

export function progressQuery(resource: 'progress' | 'indicators', params: URLSearchParams) {
  const filters = resource === 'progress'
    ? { limit: /^(?:[1-9]\d?|100)$/, cursor: /^[A-Za-z0-9_-]{147}$/ }
    : { from: utc, to: utc };
  const query = new URLSearchParams();
  for (const [key, pattern] of Object.entries(filters)) {
    const values = params.getAll(key);
    if (values.length > 1 || (values.length === 1 && !pattern.test(values[0]))) return null;
    if (values.length === 1) query.set(key, values[0]);
  }
  if (resource === 'indicators' && query.size !== 2) return null;
  return query;
}
