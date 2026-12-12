// SCR-861 parity slot (settings): this file's screen names and scenarios, spread into screenNames.ts and scenarios.ts.
// Compare with design/scr-861-on-device-speakers/png/p5-*, p6-* and p7-* (light and dark).
// screens.spec.ts imports this file in plain Node, so the app's modules load from the seeds, never at the top level.
import { createElement } from 'react';
import type { ModelDownloads, ModelState } from '../../src/core/transcribe/ModelStore';
import type { Services } from '../../src/services/Services';
import { harness } from '../harnessState';
import type { Scenario } from '../scenarios';

export const names = ['p5-phone-hands-speakers-to-server'] as const;

const day = '2026-12-05';
const frame = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));

async function signedIn(): Promise<Partial<Services>> {
  const { createFakeSessionStore } = await import('../../src/core/session/fakeSessionStore');
  const { createFakeAuthHeaderSource } = await import('../../src/auth/fakeAuthHeaderSource');
  const session = createFakeSessionStore({
    serverUrl: 'https://scribe.example.com',
    secret: 'swd_harness',
    deviceId: 'd1',
    me: {
      signedIn: true,
      name: 'Joel Dickson',
      email: 'joel@example.com',
      photoUrl: null,
      state: 'approved',
      isAdmin: false,
    },
  });
  return { session, authHeaders: createFakeAuthHeaderSource(session) };
}

// P5: the phone gave up after two tries and the audio is uploading, so the server finds the speakers.
async function seedHandOver(): Promise<Partial<Services>> {
  const { createMemoryRepo } = await import('../../src/core/recordings/memoryRepo');
  const repo = createMemoryRepo({ newId: () => 'r1' });
  const { recording } = await repo.add({
    title: 'All-hands Q&A',
    sourceKind: 'plaud',
    sourceName: 'Plaud NOTE',
    recordedAt: `${day}T11:00:00+07:00`,
    durationMs: 5900000,
    externalId: 'a',
    audioUri: 'file:///harness/a.m4a',
    mimeType: 'audio/mp4',
  });
  await repo.update(recording.id, {
    stage: 'uploading',
    progress: 0.2,
    speakers: {
      state: 'failed',
      tries: 2,
      engine: null,
      expected: null,
      count: 0,
      names: {},
      where: null,
      error: 'out of memory',
    },
  });
  const lines: [number, string][] = [
    [3, "Okay, let's get started. Thanks, everyone, for coming."],
    [9, "We've got about forty questions, so I'll go quickly."],
    [15, 'First one is about the office move in March.'],
    [21, 'Is the date fixed, or could it slip into April?'],
    [27, "It's fixed. The lease on this floor ends on the 31st."],
  ];
  await repo.appendSegments(
    recording.id,
    lines.map(([s, text]) => ({ startMs: s * 1000, endMs: (s + 6) * 1000, text })),
  );
  harness.params = { id: recording.id };
  harness.player = { playing: false, currentTime: 0 };
  return { repo };
}

// A speaker-model store that holds one state, so Settings shows the row ready or half downloaded.
function speakerStore(base: ModelDownloads, state: ModelState): ModelDownloads {
  return { ...base, state: () => state };
}

export async function seedSpeakerModels(state: ModelState): Promise<Partial<Services>> {
  const { createFakeModelStore } = await import('../../src/core/transcribe/fakeTranscribe');
  const { speakerModelCatalog } = await import('../../src/models/speakerModelCatalog');
  const base = createFakeModelStore();
  return {
    ...(await signedIn()),
    speakerModels: speakerStore(
      { ...base, catalog: () => speakerModelCatalog.map((m) => m.info) },
      state,
    ),
  };
}

// The notice sits under the processing steps (the tabs stay while a recording processes); bring it into view.
async function scrollToNotice(): Promise<void> {
  await frame();
  document
    .querySelector<HTMLElement>('[data-testid="phone-speakers-notice"]')
    ?.scrollIntoView({ block: 'center' });
  window.scrollTo(0, 0);
  await frame(50);
}

let RecordingScreen: typeof import('../../src/screens/recording/RecordingScreen').RecordingScreen;

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'p5-phone-hands-speakers-to-server': {
    Screen: () => createElement(RecordingScreen, { now: () => new Date(`${day}T12:40:00+07:00`) }),
    seed: async () => {
      ({ RecordingScreen } = await import('../../src/screens/recording/RecordingScreen'));
      return seedHandOver();
    },
    after: scrollToNotice,
  },
};
