import type { Services } from '../../src/services/Services';
import type { Scenario } from '../scenario';
import { scenario } from './lazy';

export const names = [
  'r1-just-started',
  'r2-changed-halfway',
  'r3-everything-off-while-paused',
  'r4-a-longer-list',
  'm9-recording-with-the-thai-only-model',
  'm10-recording-with-parakeet',
] as const;

type Fakes = { mic: import('../../src/core/recorder/fakeMicSource').FakeMicSource };

// The Record screen with a list of languages and a speech model, and a microphone of our own so the scenario can
// pause it and set its defaults. The recorder is started by the same tap a person makes.
let fakes: Fakes;
const seedRecordLanguages =
  (on: string[], codes: string[], modelId: string, finished = 0) =>
  (s: typeof import('../seeds')) =>
  async () => {
    const { createFakeMicSource } = await import('../../src/core/recorder/fakeMicSource');
    const { createFakeCardPermission } = await import('../../src/core/recorder/fakeCardPermission');
    const mic = createFakeMicSource();
    mic.defaultSpans = [{ fromMs: 0, codes: on }];
    fakes = { mic };
    const models = (await s.seedLanguages(
      codes.map((code) => ({ code, on: on.includes(code) })),
      modelId,
    )) as Partial<Services>;
    // The Record screen's hints stop after 3 finished microphone recordings.
    const { createMemoryRepo } = await import('../../src/core/recordings/memoryRepo');
    const repo = createMemoryRepo();
    for (let i = 0; i < finished; i++) {
      await repo.add(
        s.row(
          `Earlier ${i + 1}`,
          'mic',
          'Phone mic',
          `${s.mockupsDay}T09:0${i}:00+07:00`,
          60000,
          `m${i}`,
        ),
      );
    }
    return { ...models, mic, repo, cardPermission: createFakeCardPermission(true) };
  };

const frame = () => new Promise((resolve) => setTimeout(resolve, 60));
const click = (label: string) =>
  document.querySelector<HTMLElement>(`[aria-label="${label}"]`)?.click();

// Starts the recording and lets the recorder say where it is.
async function record(elapsedMs: number, phase: 'recording' | 'paused' = 'recording') {
  await frame();
  click('Record');
  await frame();
  const status = (n: number) => ({
    phase,
    id: 'harness',
    elapsedMs: n,
    meteringDb: phase === 'paused' ? null : -60 + 45 * Math.abs(Math.sin(n / 300)),
    bookmarkCount: 0,
  });
  for (let i = 0; i < 13; i++) {
    fakes.mic.setStatus(status(elapsedMs - (13 - i) * 100));
    await frame();
  }
  fakes.mic.setStatus(status(elapsedMs));
  await new Promise((resolve) => setTimeout(resolve, 400));
}

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'r1-just-started': scenario({
    screen: (s) => s.RecordScreen,
    seed: seedRecordLanguages(['en', 'th'], ['en', 'th', 'ja'], 'whisper-small'),
    after: () => () => record(8000),
    nav: { title: 'New recording', back: true },
  }),
  'r2-changed-halfway': scenario({
    screen: (s) => s.RecordScreen,
    seed: seedRecordLanguages(['en', 'th'], ['en', 'th', 'ja'], 'whisper-small'),
    after: () => async () => {
      await record(767000);
      click('Thai');
      await frame();
    },
    nav: { title: 'New recording', back: true },
  }),
  'r3-everything-off-while-paused': scenario({
    screen: (s) => s.RecordScreen,
    seed: seedRecordLanguages(['en'], ['en', 'th', 'ja'], 'whisper-small'),
    after: () => async () => {
      await record(1110000, 'paused');
      // Straight on the microphone, as the mock-up shows no toast.
      fakes.mic.setLanguages([]);
      await frame();
    },
    nav: { title: 'New recording', back: true },
  }),
  'r4-a-longer-list': {
    ...scenario({
      screen: (s) => s.RecordScreen,
      seed: seedRecordLanguages(
        ['en', 'th', 'hi'],
        ['en', 'th', 'ja', 'zh', 'hi', 'vi'],
        'whisper-small',
        3,
      ),
      after: () => () => record(192000),
      nav: { title: 'New recording', back: true },
    }),
    fontScale13: true,
  },
  'm9-recording-with-the-thai-only-model': scenario({
    screen: (s) => s.RecordScreen,
    seed: seedRecordLanguages(['th'], ['th'], 'gigaspeech2-thai'),
    after: () => () => record(31000),
    nav: { title: 'New recording', back: true },
  }),
  'm10-recording-with-parakeet': scenario({
    screen: (s) => s.RecordScreen,
    seed: seedRecordLanguages(['en', 'de'], ['en', 'de', 'th'], 'parakeet-tdt-0.6b-int8'),
    after: () => () => record(31000),
    nav: { title: 'New recording', back: true },
  }),
};
