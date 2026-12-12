import { scenario } from '../areas/lazy';
import { harness } from '../harnessState';
import type { Scenario } from '../scenario';

// Stability scenarios of the recording lane. Names start `stab-recording-`. Seeds import the app lazily: screens.spec.ts
// loads this file in plain Node.

const nav = { title: 'Design review: onboarding', back: true };
// A very long recording: the player shows up to "-1:00:00" and the header "1:01:40".
const longMs = 3_700_000;
const longSource = 'Conference room recorder, second floor';

// The harness recording with the given parts changed.
async function recording(
  update: Record<string, unknown>,
  playedSeconds = 0,
): Promise<Partial<import('../../src/services/Services').Services>> {
  const seeds = await import('../seeds');
  const services = await seeds.seedRecording();
  await services.repo?.update('r1', update);
  harness.player = { playing: true, currentTime: playedSeconds };
  return services;
}

export const scenarios: Record<string, Scenario> = {
  // ?live= is the seconds left to play; the recording is 1:01:40 long.
  'stab-recording-player': scenario({
    screen: (s) => s.recordingAt1048,
    nav,
    seed: () => () => {
      const remaining = Number(harness.live ?? 9);
      return recording({ durationMs: longMs }, longMs / 1000 - remaining);
    },
  }),
  // ?live= is the transcribing progress (0 to 1), with the longest header the meta line can hold.
  'stab-recording-header': scenario({
    screen: (s) => s.recordingAt1048,
    nav,
    seed: () => () =>
      recording({
        stage: 'transcribing',
        progress: Number(harness.live ?? 0),
        durationMs: longMs,
        sourceName: longSource,
        startedFrom: 'lockScreen',
        audioUploaded: false,
      }),
  }),
  // ?live= is the transcribing progress (0 to 1): the status line under the tabs.
  'stab-recording-notices': scenario({
    screen: (s) => s.recordingAt1048,
    nav,
    seed: () => () =>
      recording({
        stage: 'transcribing',
        progress: Number(harness.live ?? 0),
        audioUploaded: false,
      }),
  }),
  // ?live= is the parts done of 12 while a summary runs.
  'stab-recording-summary': scenario({
    screen: (s) => s.recordingScreen,
    nav,
    seed: () => async () => {
      const seeds = await import('../seeds');
      const running = (await import('../../../contracts/summaries/summary-card-running.json'))
        .default;
      const done = Number(harness.live ?? 1);
      return seeds.seedSummaryRecording(
        {
          ...running,
          stateLabel: `Summarising part ${done + 1} of 12`,
          partsDone: done,
          partsTotal: 12,
        } as never,
        'Lecture 6: Consensus and Raft',
        ['file', 'Files'],
      )();
    },
  }),
};
