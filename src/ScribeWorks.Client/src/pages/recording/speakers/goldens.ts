// Every golden recording view, by name. They all describe the same recording.
export type GoldenName =
  | 'none'
  | 'speakers'
  | 'identifying'
  | 'failed'
  | 'needs-audio'
  | 'one-speaker'
  | 'many-speakers'
  | 'speakers-phone'
  | 'speakers-matched'
  | 'speakers-shared-owner'
  | 'speakers-shared-viewer'
  | 'speakers-shared-named';

export const goldenRecordingId = '0b6f3a52-6c1e-4d0b-9a77-2f5f1c8e4d11';

export const goldenFile = (name: GoldenName) =>
  name === 'none' ? 'recordings/recording-page.json' : `speakers/recording-page-${name}.json`;
