import { scenario } from './lazy';
import type { Scenario } from '../scenario';

export const names = [
  'p4-recording',
  'p10-recording-speakers',
  'p11-name-speaker',
  'p13-needs-audio',
  'p11-keep-one-recording-out',
  'p12-recording-clean-raw',
  'p13-write-as',
  'p10-recording-summary',
  'p10-recording-summary-owners',
  'p11-summary-progress',
  'p12-recording-menu',
  'p15-shared-summary-read-only',
] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'p4-recording': scenario({
    screen: (s) => s.recordingAt1048,
    seed: (s) => s.seedRecording,
  }),
  'p10-recording-speakers': scenario({
    screen: (s) => s.recordingAt1048,
    seed: (s) => s.seedSpeakersDone,
  }),
  // The naming sheet on the unnamed Speaker 4 is opened by screens.spec.ts.
  'p11-name-speaker': scenario({
    screen: (s) => s.recordingAt1048,
    seed: (s) => s.seedSpeakersDone,
    sheet: {
      open: async (page) => {
        await page.getByRole('button', { name: 'Name Speaker 4' }).click();
      },
      ready: 'Who is Speaker 4?',
    },
  }),
  'p13-needs-audio': scenario({
    screen: (s) => s.recordingAt1048,
    seed: (s) => s.seedNeedsAudio,
  }),
  'p11-keep-one-recording-out': scenario({
    screen: (s) => s.recordingAt1048,
    seed: (s) => s.seedKeepOut,
    after: (s) => s.openMenu,
    sheet: { ready: 'Delete recording' },
  }),
  'p12-recording-clean-raw': scenario({
    screen: (s) => s.recordingAt1158,
    seed: (s) => s.seedCleanRecording,
  }),
  'p13-write-as': scenario({
    screen: (s) => s.writeAsSheet,
    seed: (s) => s.seedWriteAs,
    after: (s) => s.typeWriteAs,
    sheet: { ready: 'Always write as' },
  }),
  // SCR-3 P10, P11, P12: the summary tab ready (owner chips), still being made, and the menu over it.
  'p10-recording-summary': scenario({
    screen: (s) => s.recordingScreen,
    seed: (s) => s.seedSummaryReady,
  }),
  'p10-recording-summary-owners': scenario({
    screen: (s) => s.recordingScreen,
    seed: (s) => s.seedSummaryReady,
    after: (s) => s.scrollToActionItems,
  }),
  'p11-summary-progress': scenario({
    screen: (s) => s.recordingScreen,
    seed: (s) => s.seedSummaryRunning,
  }),
  'p12-recording-menu': scenario({
    screen: (s) => s.recordingScreen,
    seed: (s) => s.seedSummaryReady,
    after: (s) => s.openMenu,
    sheet: { ready: 'Delete recording' },
  }),
  'p15-shared-summary-read-only': scenario({
    screen: (s) => s.SharedRecordingScreen,
    seed: (s) => s.seedSharedSummary,
  }),
};
