import { api } from '@/lib/api';
import type { Activity, ActivitySummary, Evaluation } from '@/lib/api';
import { newIdempotencyKey } from '@/lib/documents';

export const activitiesApi = {
  async list(subjectId: string): Promise<ActivitySummary[]> {
    const page = await api.request<{ items: ActivitySummary[]; nextCursor: string | null }>(
      `subjects/${subjectId}/activities?limit=50`,
    );
    return page.items ?? [];
  },

  async get(activityId: string): Promise<Activity> {
    return api.request<Activity>(`activities/${activityId}`);
  },

  async submit(
    activityId: string,
    answers: Record<string, string>,
    durationMs: number = 30000,
  ): Promise<Evaluation> {
    const idempotencyKey = newIdempotencyKey();
    return api.request<Evaluation>(`activities/${activityId}/submissions`, {
      method: 'POST',
      body: {
        idempotencyKey,
        answers,
        durationMs,
      },
    });
  },

  async getAttempt(activityId: string, attemptId: string): Promise<Evaluation> {
    return api.request<Evaluation>(`activities/${activityId}/submissions/${attemptId}`);
  },
};

