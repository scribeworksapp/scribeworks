import { scenario } from './lazy';
import type { Scenario } from '../scenario';

export const names = ['p10-settings-with-webhooks'] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {
  // SCR-9 P10: the Connections group, scrolled to Webhooks.
  'p10-settings-with-webhooks': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'connections' },
    seed: (s) => s.seedSettingsWithWebhooks,
    after: (s) => s.scrollToIntegrations,
    nav: { title: 'Connections', back: true },
  }),
};
