import { createElement } from 'react';
import { scenario } from '../areas/lazy';
import { harness } from '../harnessState';
import type { Scenario } from '../scenario';

// Stability scenarios of the speakers-shared lane. Names start `stab-speakers-shared-`. Seeds import the app lazily:
// screens.spec.ts loads this file in plain Node.

type Pieces = {
  PhoneSpeakersNotice: typeof import('../../src/screens/recording/speakers/PhoneSpeakersNotice').PhoneSpeakersNotice;
  ProcessingSteps: typeof import('../../src/screens/recording/speakers/ProcessingSteps').ProcessingSteps;
  Text: typeof import('react-native').Text;
  View: typeof import('react-native').View;
  rec: import('../../src/core/recordings/types').LocalRecording;
};
let pieces: Pieces | undefined;

// A recording in `stage`, with the phone's speaker run in `state` (`count` speakers once done) and `progress` 0..1.
async function load(
  stage: 'diarizing' | 'transcribing',
  state: 'running' | 'done',
  progress: number,
  count = 0,
) {
  const [{ createMemoryRepo }, { PhoneSpeakersNotice }, { ProcessingSteps }, rn] =
    await Promise.all([
      import('../../src/core/recordings/memoryRepo'),
      import('../../src/screens/recording/speakers/PhoneSpeakersNotice'),
      import('../../src/screens/recording/speakers/ProcessingSteps'),
      import('react-native'),
    ]);
  const day = '2026-12-07';
  const repo = createMemoryRepo({ now: () => `${day}T10:36:00+07:00`, newId: () => 'rec-1' });
  const { recording } = await repo.add({
    title: 'Weekly planning',
    sourceKind: 'plaud',
    sourceName: 'Plaud NOTE',
    recordedAt: `${day}T10:00:00+07:00`,
    durationMs: 1915000,
    externalId: 'a',
    audioUri: 'file:///harness/a.m4a',
    mimeType: 'audio/mp4',
  });
  await repo.update(recording.id, {
    stage,
    progress,
    speakers: {
      state,
      tries: 1,
      engine: 'phone:pyannote-segmentation-3.0',
      expected: null,
      count,
      names: {},
      where: state === 'done' ? 'phone' : null,
    },
  });
  pieces = {
    PhoneSpeakersNotice,
    ProcessingSteps,
    Text: rn.Text,
    View: rn.View,
    rec: (await repo.get(recording.id))!,
  };
  return { repo };
}

// The People panel with `count` speakers found on the phone, one line each, and a rerun that can change the count.
async function loadPanel(count: number) {
  const [{ createMemoryRepo }, { createFakeSpeakerRerun }, { createCoreFakeServices }, panel, rn] =
    await Promise.all([
      import('../../src/core/recordings/memoryRepo'),
      import('../../src/core/speakers/fakeSpeakerRerun'),
      import('../../src/services/coreFakeServices'),
      import('../../src/screens/recording/speakers/PhoneSpeakersPanel'),
      import('react-native'),
    ]);
  const repo = createMemoryRepo({ now: () => '2026-12-07T10:36:00+07:00', newId: () => 'rec-1' });
  const { recording } = await repo.add({
    title: 'Weekly planning',
    sourceKind: 'mic',
    sourceName: 'Phone mic',
    recordedAt: '2026-12-07T10:00:00+07:00',
    durationMs: 1915000,
    externalId: 'a',
    audioUri: 'file:///harness/a.m4a',
    mimeType: 'audio/mp4',
  });
  await repo.update(recording.id, {
    stage: 'transcribed',
    speakers: {
      state: 'done',
      tries: 1,
      engine: 'phone:pyannote-segmentation-3.0',
      expected: null,
      count,
      names: {},
      where: 'phone',
    },
  });
  const turns = Array.from({ length: count }, (_, i) => ({
    startMs: i * 10_000,
    endMs: i * 10_000 + 9_000,
    speaker: i + 1,
  }));
  await repo.appendSegments(
    recording.id,
    turns.map((t) => ({ ...t, text: `Line ${t.speaker}.` })),
  );
  await repo.saveTurns(recording.id, turns);
  panelPieces = {
    Panel: panel.PhoneSpeakersPanel,
    View: rn.View,
    rec: (await repo.get(recording.id))!,
  };
  return { ...createCoreFakeServices(), repo, speakerRerun: createFakeSpeakerRerun(() => 'phone') };
}
let panelPieces:
  | {
      Panel: typeof import('../../src/screens/recording/speakers/PhoneSpeakersPanel').PhoneSpeakersPanel;
      View: typeof import('react-native').View;
      rec: import('../../src/core/recordings/types').LocalRecording;
    }
  | undefined;

const live = () => Number(harness.live ?? 0);

export const scenarios: Record<string, Scenario> = {
  // The People panel's "Found on this phone" line: ?live= is how many people it found.
  'stab-speakers-shared-panel': {
    Screen: () => {
      const { Panel, View, rec } = panelPieces!;
      return createElement(View, { style: { flex: 1 } }, createElement(Panel, { rec }));
    },
    seed: async () => loadPanel(Number(harness.live ?? 1)),
  },
  // The notice while the phone tries again: ?live= is the progress (0 to 1). A line below it shows if it moves.
  'stab-speakers-shared-notice': {
    Screen: () => {
      const { PhoneSpeakersNotice, Text, View, rec } = pieces!;
      return createElement(
        View,
        { style: { padding: 16, gap: 8 } },
        createElement(PhoneSpeakersNotice, {
          speakers: { ...rec.speakers!, state: 'failed' },
          hasLocalAudio: true,
          uploading: false,
          onUploadOnce: () => undefined,
          tryAgain: { progress: live(), error: null, onPress: () => undefined },
        }),
        createElement(Text, { testID: 'below-notice' }, 'Below the notice'),
      );
    },
    seed: async () => load('transcribing', 'done', 1),
  },
  // The steps while the phone finds speakers: ?live= is the progress (0 to 1).
  'stab-speakers-shared-steps': {
    Screen: () => {
      const { ProcessingSteps, rec } = pieces!;
      return createElement(ProcessingSteps, { rec });
    },
    seed: async () => load('diarizing', 'running', live()),
  },
  // The steps once the phone has found speakers: ?live= is how many it found. Transcribing runs at 55%.
  'stab-speakers-shared-found': {
    Screen: () => {
      const { ProcessingSteps, rec } = pieces!;
      return createElement(ProcessingSteps, { rec });
    },
    seed: async () => load('transcribing', 'done', 0.55, Number(harness.live ?? 1)),
  },
  // The shared recording's docked player: ?live= is the seconds left of a two hour recording.
  'stab-speakers-shared-player': scenario({
    screen: (s) => s.SharedRecordingScreen,
    nav: { title: 'Shared recording', back: true },
    seed: (s) => async () => {
      const services = await s.seedSharedSummary();
      const total = 7200;
      const left = Number(harness.live ?? 9);
      harness.player = { playing: false, currentTime: total - left, duration: total } as never;
      const api = services.api!;
      const real = api.getRecording;
      api.getRecording = async (id) => ({
        ...(await real(id)),
        audioUrl: '/audio',
        durationMs: total * 1000,
      });
      return services;
    },
  }),
  // The shared recording's meta line: ?live= is the length label the server sends, under a long owner name.
  'stab-speakers-shared-meta': scenario({
    screen: (s) => s.SharedRecordingScreen,
    nav: { title: 'Shared recording', back: true },
    seed: (s) => async () => {
      const services = await s.seedSharedSummary();
      const api = services.api!;
      const real = api.getRecording;
      api.getRecording = async (id) => ({
        ...(await real(id)),
        ownerName: 'Alexandria Montgomery-Fitzgerald',
        lengthLabel: harness.live ?? '0:09',
      });
      return services;
    },
  }),
};
