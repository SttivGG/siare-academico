/**
 * Deterministic ISO-8601 formatting for Hermes.
 *
 * `Intl` is optional in React Native and its locale data changes the bundle
 * size, so the UI uses a fixed, explicit UTC representation instead.
 */
export function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso);
  if (!match) return iso;
  const [, year, month, day, hour, minute] = match;
  return `${day}/${month}/${year} · ${hour}:${minute} UTC`;
}
