import { scenario } from './lazy';
import type { Scenario } from '../scenario';

export const names = [
  'p6-settings-locked-sync',
  'p6b-settings-lower',
  'p10-settings-with-webhooks',
] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {
  // P6: Processing & upload, scrolled to the While-the-phone-is-locked rows (D5 moved them under Upload & storage).
  'p6-settings-locked-sync': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'processing' },
    seed: (s) => s.seedSignedIn,
    after: (s) => s.scrollToLockedSync,
    nav: { title: 'Processing & upload', back: true },
  }),
  // P6b: Upload & storage and the locked rows with the haptics switch. The old page also held Clean-up, AI and Recording,
  // which each have their own group now.
  'p6b-settings-lower': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'processing' },
    seed: (s) => s.seedSignedIn,
    nav: { title: 'Processing & upload', back: true },
  }),
  // SCR-9 P10: the Connections group, scrolled to Webhooks.
  'p10-settings-with-webhooks': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'connections' },
    seed: (s) => s.seedSettingsWithWebhooks,
    after: (s) => s.scrollToIntegrations,
    nav: { title: 'Connections', back: true },
  }),
};
