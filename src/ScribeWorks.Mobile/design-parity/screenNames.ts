import { names as voiceNames } from './scr14/voice';
import { names as progressNames } from './scr861/progress';
import { names as settingsNames } from './scr861/settings';
import { names as speakersNames } from './scr861/speakers';

// The screens with a baseline: scenarios.ts has the scenario of each. Adding a screen is a name here plus its scenario entry.
export const screenNames = [
  'p1-sign-in',
  'p2-recordings',
  'p2-recordings-search',
  'p3-record',
  'p10-record-notifications-off',
  // SCR-558: the lock-screen start setup page on each platform, and the Lock screen tag on the list row.
  'p11-lock-start-android',
  'p13-lock-start-iphone',
  'p14-recordings-lock-screen-tag',
  // SCR-559: the setup page with the button rows live, and the Buttons and shortcuts guide on each platform.
  'p15-lock-start-android-buttons',
  'p16-buttons-galaxy',
  'p17-lock-start-iphone-buttons',
  'p18-buttons-iphone',
  'p4-recording',
  'p5-sources',
  'p10-recording-speakers',
  'p11-name-speaker',
  'p13-needs-audio',
  'p6-settings',
  'p6-settings-locked-sync',
  'p7-connect-plaud',
  'p8-plaud-device',
  'p9-shared',
  'p10-settings-with-webhooks',
  'p11-keep-one-recording-out',
  // SCR-4's four screens: compare with design/scr-4-cleanup/png/p10-* to p13-*.
  'p10-settings-cleanup',
  'p11-vocabulary',
  'p12-recording-clean-raw',
  'p13-write-as',
  // SCR-806: the summary tab, its menu, Settings behind a proxy, the shared list and a shared summary.
  'p10-recording-summary',
  'p10-recording-summary-owners',
  'p11-summary-progress',
  'p12-recording-menu',
  'p15-settings-proxy',
  'p13-shared-recording',
  'p15-shared-summary-read-only',
  // SCR-861: each parity task owns one file under scr861/.
  ...progressNames,
  ...speakersNames,
  ...settingsNames,
  // SCR-14 voice profile (SCR-1027): one file under scr14/.
  ...voiceNames,
] as const;

// SCR-9's two screens: their test titles, compared with design/scr-9-webhooks/png/p10-* and p11-*.
export const webhookTitles: Record<string, string> = {
  'p10-settings-with-webhooks': 'parity: P10 settings with webhooks',
  'p11-keep-one-recording-out': 'parity: P11 keep one recording out',
};
