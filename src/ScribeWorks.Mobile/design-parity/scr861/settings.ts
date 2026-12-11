// SCR-861 parity slot (settings): this file's screen names and scenarios, spread into screenNames.ts and scenarios.ts.
// Compare with design/scr-861-on-device-speakers/png/p5-*, p6-* and p7-* (light and dark).
// screens.spec.ts imports this file in plain Node, so the app's modules load from the seeds, never at the top level.
import { createElement } from 'react';
import type { ModelState, ModelStore } from '../../src/core/transcribe/ModelStore';
import type { Services } from '../../src/services/Services';
import { harness } from '../harnessState';
import type { Scenario } from '../scenarios';

export const names = [
  'p5-phone-hands-speakers-to-server',
  'p6-settings-transcription-speakers',
  'p7-speaker-models-download',
] as const;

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
function speakerStore(base: ModelStore, state: ModelState): ModelStore {
  return { ...base, state: () => state };
}

async function seedSettings(state: ModelState): Promise<Partial<Services>> {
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

// Scrolls Settings so the Transcription header is at the top of the phone, as in the P6 mock-up.
async function scrollToTranscription(): Promise<void> {
  await frame();
  const page = document.querySelector<HTMLElement>('[data-testid="screen-p6-settings"]');
  const group = document.querySelector<HTMLElement>(
    '[data-testid="section-settings-transcription"]',
  );
  if (page && group)
    page.scrollTop += group.getBoundingClientRect().top - page.getBoundingClientRect().top - 36;
  await frame(50);
}

const settings = () => import('../../src/screens/settings/SettingsScreen');
let SettingsScreen: Awaited<ReturnType<typeof settings>>['SettingsScreen'];
const loadSettings = async () => ({ SettingsScreen } = await settings());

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
  'p6-settings-transcription-speakers': {
    Screen: () => createElement(SettingsScreen),
    seed: async () => {
      await loadSettings();
      return seedSettings({ status: 'ready', progress: 1 });
    },
    after: scrollToTranscription,
  },
  // There is no "Models on this phone" page yet; the closest surface is the Speaker models row, part way through.
  'p7-speaker-models-download': {
    Screen: () => createElement(SettingsScreen),
    seed: async () => {
      await loadSettings();
      return seedSettings({ status: 'downloading', progress: 0.4 });
    },
    after: scrollToTranscription,
  },
};
