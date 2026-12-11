import { scenario } from './lazy';
import type { Scenario } from '../scenario';

export const names = [
  'p6-settings',
  'p6-settings-locked-sync',
  'p10-settings-with-webhooks',
  'p10-settings-cleanup',
  'p15-settings-proxy',
] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'p6-settings': scenario({ screen: (s) => s.SettingsScreen, seed: (s) => s.seedSignedIn }),
  'p6-settings-locked-sync': scenario({
    screen: (s) => s.SettingsScreen,
    seed: (s) => s.seedSignedIn,
    after: (s) => s.scrollToLockedSync,
  }),
  'p10-settings-with-webhooks': scenario({
    screen: (s) => s.SettingsScreen,
    seed: (s) => s.seedSettingsWithWebhooks,
    after: (s) => s.scrollToIntegrations,
  }),
  'p10-settings-cleanup': scenario({
    screen: (s) => s.SettingsScreen,
    seed: (s) => s.seedSignedInWithVocabulary,
    after: (s) => s.scrollToCleanup,
  }),
  // SCR-8 P15 and P13, and SCR-806 P15 (a shared recording's summary, read only).
  'p15-settings-proxy': scenario({
    screen: (s) => s.SettingsScreen,
    seed: (s) => s.seedSettingsProxy,
  }),
};
