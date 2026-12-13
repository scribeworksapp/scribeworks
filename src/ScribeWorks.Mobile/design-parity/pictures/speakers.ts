// The "Speakers found on the phone" pictures: the recording page with the people the phone found, the sheet that changes
// the number of people, and the Speaker models row. The recording is the sample's finished one, with its speakers
// moved onto the phone. The area files are read in plain Node, so the app's modules load lazily.
import { createElement } from 'react';
import type { Services } from '../../src/services/Services';
import type { ModelState } from '../../src/core/transcribe/ModelStore';
import { harness } from '../harnessState';
import type { Scenario } from '../scenario';

const frame = () => new Promise((resolve) => setTimeout(resolve, 60));

// The sample recording, with the speakers its server copy has handed to the phone: the phone found them, nothing has
// uploaded yet. `youMark` leaves the signed-in person unnamed, so the phone marks which speaker sounds like them.
export async function seedPhoneFound(options: {
  uploaded: boolean;
  youMark: boolean;
}): Promise<Partial<Services>> {
  const [{ seedWeeklyPlanning }, { createFakeSpeakerRerun }, { RecordingScreen }] =
    await Promise.all([
      import('./sample'),
      import('../../src/core/speakers/fakeSpeakerRerun'),
      import('../../src/screens/recording/RecordingScreen'),
    ]);
  RecordingScreenRef.current = RecordingScreen;
  const services = await seedWeeklyPlanning();
  const repo = services.repo!;
  const id = harness.params.id;
  const found = await services.speakers!.get('server-1');
  const rows = found.speakers.rows;
  const numberOf = new Map(rows.map((r, i) => [r.id, i + 1]));
  await repo.updateSegmentSpeakers(
    id,
    found.segments.map((s) => (s.speakerId ? (numberOf.get(s.speakerId) ?? null) : null)),
  );
  await repo.saveTurns(
    id,
    found.speakers.timeline.map((t) => ({
      startMs: t.startMs,
      endMs: t.endMs,
      speaker: numberOf.get(t.speakerId)!,
    })),
  );
  const names: Record<number, string> = {};
  rows.forEach((r, i) => {
    if (!(options.youMark && r.isYou) && r.name) names[i + 1] = r.name;
  });
  const youNumber = rows.findIndex((r) => r.isYou) + 1;
  await repo.update(id, {
    stage: options.uploaded ? 'uploaded' : 'waiting_network',
    ...(options.uploaded ? {} : { serverId: undefined }),
    audioUploaded: false,
    speakers: {
      state: 'done',
      tries: 1,
      engine: 'phone:pyannote-segmentation-3.0',
      expected: null,
      count: rows.length,
      names,
      where: 'phone',
      ...(options.youMark ? { owner: { number: youNumber, score: 0.71, modelSha: 'model' } } : {}),
    },
  });
  harness.player = { playing: false, currentTime: 0 };
  return { ...services, speakerRerun: createFakeSpeakerRerun(() => 'phone') };
}

const RecordingScreenRef: {
  current: typeof import('../../src/screens/recording/RecordingScreen').RecordingScreen | null;
} = { current: null };

const recordingScreen = () =>
  createElement(RecordingScreenRef.current!, {
    now: () => new Date('2026-12-05T10:48:00+07:00'),
  });

async function openPeopleSheet(): Promise<void> {
  for (let i = 0; i < 40 && !document.querySelector('[data-testid="change-people"]'); i++)
    await frame();
  document.querySelector<HTMLElement>('[data-testid="change-people"]')?.click();
  await frame();
}

let GroupScreen: typeof import('../../src/screens/settings/GroupScreen').GroupScreen;
async function seedModels(state: ModelState): Promise<Partial<Services>> {
  ({ GroupScreen } = await import('../../src/screens/settings/GroupScreen'));
  const [{ seedSpeakerModels }, { seedSession }] = await Promise.all([
    import('../scr861/settings'),
    import('./sample'),
  ]);
  return { ...(await seedSpeakerModels(state)), ...seedSession() };
}

export const scenarios: Record<string, Scenario> = {
  'pic-speakers-on-phone-recording': {
    nav: { title: 'Weekly planning', back: true },
    Screen: recordingScreen,
    seed: () => seedPhoneFound({ uploaded: false, youMark: false }),
  },
  'pic-speakers-on-phone-people': {
    nav: { title: 'Weekly planning', back: true },
    Screen: recordingScreen,
    seed: () => seedPhoneFound({ uploaded: false, youMark: false }),
    after: openPeopleSheet,
    sheet: { ready: 'Runs on this phone' },
  },
  'pic-speakers-on-phone-models': {
    params: { group: 'speakers' },
    nav: { title: 'Speakers & voice', back: true },
    Screen: () => createElement(GroupScreen),
    seed: () => seedModels({ status: 'downloading', progress: 0.4 }),
  },
};
