import { UUID } from './activity-policy.ts';

export function learningRoute(method: string, path: string) {
  const [prefix, subject, area, resource, ...rest] = path.split('/');
  return method === 'GET' && prefix === 'subjects' && UUID.test(subject ?? '')
    && area === 'learning' && resource === 'recommendations' && rest.length === 0;
}
