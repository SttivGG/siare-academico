import { api, type IndicatorsResponse, type ProgressPage } from '@/lib/api';

const DAY_MS = 86_400_000;
export const DATE_MIN = '1900-01-01';
export const DATE_MAX = '2299-12-30';
export const PROGRESS_LIMIT = 10;

export type DateRange = { start: string; end: string };

export function initialDateRange(nowMs = Date.now()): DateRange {
  return {
    start: new Date(nowMs - 29 * DAY_MS).toISOString().slice(0, 10),
    end: new Date(nowMs).toISOString().slice(0, 10),
  };
}

export function indicatorQuery(range: DateRange): string | null {
  const from = Date.parse(`${range.start}T00:00:00Z`);
  const to = Date.parse(`${range.end}T00:00:00Z`) + DAY_MS;
  if (
    !Number.isFinite(from) ||
    !Number.isFinite(to) ||
    range.start < DATE_MIN ||
    range.end > DATE_MAX ||
    from >= to ||
    to - from > 31 * DAY_MS
  ) {
    return null;
  }
  const params = new URLSearchParams({
    from: new Date(from).toISOString(),
    to: new Date(to).toISOString(),
  });
  return params.toString();
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0 s';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const seconds = Math.floor(ms / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return [
    hours > 0 ? `${hours} h` : null,
    minutes > 0 ? `${minutes} min` : null,
    `${seconds % 60} s`,
  ]
    .filter(Boolean)
    .join(' ');
}

export function formatPercent(ratio: number): string {
  if (!Number.isFinite(ratio)) return '0%';
  const pct = ratio * 100;
  return `${Number.isInteger(pct) ? pct : pct.toFixed(1)}%`;
}

export const progressApi = {
  getIndicators: (subjectId: string, queryString: string) =>
    api.request<IndicatorsResponse>(
      `subjects/${encodeURIComponent(subjectId)}/indicators?${queryString}`,
    ),

  getProgress: (subjectId: string, cursor?: string) => {
    const params = new URLSearchParams({ limit: String(PROGRESS_LIMIT) });
    if (cursor) params.set('cursor', cursor);
    return api.request<ProgressPage>(
      `subjects/${encodeURIComponent(subjectId)}/progress?${params.toString()}`,
    );
  },
};
