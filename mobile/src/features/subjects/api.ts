/** Subject operations. No physical DELETE exists in the API: archiving is final. */

import { api, type Subject, type SubjectInput, type SubjectPatch } from '@/lib/api';

const path = (id: string) => `subjects/${encodeURIComponent(id)}`;

export const subjectsApi = {
  list: () => api.request<Subject[]>('subjects'),
  get: (id: string) => api.request<Subject>(path(id)),
  create: (input: SubjectInput) => api.request<Subject>('subjects', { method: 'POST', body: input }),
  update: (id: string, patch: SubjectPatch) =>
    api.request<Subject>(path(id), { method: 'PATCH', body: patch }),
  archive: (id: string) => api.request<Subject>(`${path(id)}/archive`, { method: 'PATCH' }),
};
