// SCR-861 parity slot (speakers): this file's screen names and scenarios, spread into screenNames.ts and scenarios.ts.
import { createElement } from 'react';
import { createMemoryRepo } from '../../src/core/recordings/memoryRepo';
import { createFakeSpeakerRerun } from '../../src/core/speakers/fakeSpeakerRerun';
import type { Services } from '../../src/services/Services';
import { harness } from '../harnessState';
import type { Scenario } from '../scenarios';

export const names = ['p3-phone-speakers', 'p4-change-people'] as const;

// The mock-up's 1:1 with Sam: two speakers the phone found, nothing uploaded yet.
const lines: [number, number, number, string][] = [
  [4, 9, 1, 'Thanks for doing this at the end of the day.'],
  [9, 16, 2, 'No problem. I wanted to talk about the on-call rota.'],
  [16, 20, 1, "Sure. What's not working?"],
  [20, 28, 2, 'Two of us cover every weekend in December.'],
];

// screens.spec.ts imports this file in node for the names, so the screen (React Native code) loads from the seed.
let RecordingScreen: typeof import('../../src/screens/recording/RecordingScreen').RecordingScreen;

async function seedPhoneSpeakers(synced: boolean): Promise<Partial<Services>> {
  ({ RecordingScreen } = await import('../../src/screens/recording/RecordingScreen'));
  const repo = createMemoryRepo({ newId: () => 'r1' });
  const { recording } = await repo.add({
    title: synced ? 'Weekly planning' : '1:1 with Sam',
    sourceKind: 'mic',
    sourceName: 'Phone mic',
    recordedAt: '2026-12-05T10:00:00+07:00',
    durationMs: 1694000,
    externalId: 'a',
    audioUri: 'file:///harness/a.m4a',
    mimeType: 'audio/mp4',
  });
  await repo.update(recording.id, {
    // P3 is a recording whose transcript is done and waits for Wi-Fi to upload.
    stage: synced ? 'uploaded' : 'waiting_network',
    ...(synced ? { serverId: 'server-1', audioUploaded: false } : {}),
    speakers: {
      state: 'done',
      tries: 1,
      engine: 'phone:pyannote-segmentation-3.0',
      expected: 5,
      count: 2,
      names: {},
      where: 'phone',
    },
  });
  await repo.appendSegments(
    recording.id,
    lines.map(([s, e, speaker, text]) => ({ startMs: s * 1000, endMs: e * 1000, text, speaker })),
  );
  await repo.saveTurns(
    recording.id,
    lines.map(([s, e, speaker]) => ({ startMs: s * 1000, endMs: e * 1000, speaker })),
  );
  harness.params = { id: recording.id };
  harness.player = { playing: true, currentTime: 27 };
  return { repo, speakerRerun: createFakeSpeakerRerun(() => 'phone') };
}

const screen = () =>
  createElement(RecordingScreen, { now: () => new Date('2026-12-05T10:48:00+07:00') });

const frame = () => new Promise((resolve) => setTimeout(resolve, 60));

// The Change link opens the sheet; the harness runs this once the screen is mounted.
async function openPeopleSheet(): Promise<void> {
  for (let i = 0; i < 20 && !document.querySelector('[data-testid="change-people"]'); i++)
    await frame();
  document.querySelector<HTMLElement>('[data-testid="change-people"]')?.click();
  await frame();
}

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'p3-phone-speakers': { Screen: screen, seed: () => seedPhoneSpeakers(false) },
  'p4-change-people': {
    Screen: screen,
    seed: () => seedPhoneSpeakers(true),
    after: openPeopleSheet,
    sheet: { ready: 'Runs on this phone' },
  },
};
