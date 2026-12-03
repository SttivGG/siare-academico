/**
 * Honest placeholder for destinations without a mobile screen yet.
 * It never offers a fake action; the only control is the real back button in
 * `AppHeader`. Status labels follow mobile/docs/PARIDAD_WEB.md:470-474,499-502.
 */

import { AppHeader, Badge, Body, Eyebrow, Hint, Panel, Screen } from '@/components/ui/kit';

export function PlaceholderScreen({
  title,
  status,
  description,
}: {
  title: string;
  status: 'En desarrollo' | 'Pendiente';
  description: string;
}) {
  return (
    <Screen>
      <AppHeader title={title} />
      <Panel>
        <Eyebrow>{status}</Eyebrow>
        <Body>{title}</Body>
        <Hint>{description}</Hint>
        <Badge>{status}</Badge>
      </Panel>
    </Screen>
  );
}
