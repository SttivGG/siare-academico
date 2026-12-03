// Loopback fixture for ProgressExpressIntegrationTests. No database clients are created.
import { createApp } from '../dist/app.js';

const attempts = new Map();
const app = createApp({ isReady: async () => true }, {
  token: 't'.repeat(40),
  model: {
    async record(event) {
      const current = attempts.get(event.eventId);
      if (current) {
        if (JSON.stringify(current.event) !== JSON.stringify(event)) return { outcome: 'idempotency-conflict' };
        return { outcome: 'already-recorded', recordedAt: current.recordedAt };
      }
      const recordedAt = new Date('2026-11-30T19:04:02.001Z');
      attempts.set(event.eventId, { event, recordedAt });
      return { outcome: 'recorded', recordedAt };
    },
  },
  progress: {
    async list(scope) {
      return [...attempts.values()].map(({ event }) => event)
        .filter(e => e.studentId === scope.studentId && e.subjectId === scope.subjectId)
        .map(e => ({ activityId: e.activityId, attemptCount: 1, bestScore: e.score, lastScore: e.score, lastAttemptAt: e.occurredAt }));
    },
  },
  analytics: {
    async indicators() {
      return { attemptCount: 0, averageScore: null, totalDurationMs: 0, asOf: null, ingestionLagMs: null };
    },
  },
});

const server = app.listen(0, '127.0.0.1', () => console.log(server.address().port));
