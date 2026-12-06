// The screens with a baseline: scenarios.ts has the scenario of each. Adding a screen is a name here plus its scenario entry.
export const screenNames = [
  'p1-sign-in',
  'p2-recordings',
  'p2-recordings-search',
  'p3-record',
  'p4-recording',
  'p5-sources',
  'p10-recording-speakers',
  'p11-name-speaker',
  'p13-needs-audio',
  'p6-settings',
  'p7-connect-plaud',
  'p8-plaud-device',
  'p9-shared',
  'p10-settings-with-webhooks',
  'p11-keep-one-recording-out',
] as const;

// SCR-9's two screens: their test titles, compared with design/scr-9-webhooks/png/p10-* and p11-*.
export const webhookTitles: Record<string, string> = {
  'p10-settings-with-webhooks': 'parity: P10 settings with webhooks',
  'p11-keep-one-recording-out': 'parity: P11 keep one recording out',
};
