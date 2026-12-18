import { scenario } from '../lazy';
import type { Scenario } from '../../scenario';
import type { LocalRecording } from '../../../src/core/recordings/types';
import type { Services } from '../../../src/services/Services';

export const names = ['sx-page', 'sx-page-failed', 'sx-page-done'] as const;

const transcribeOn = {
  where: 'server' as const,
  model: 'local/whisper-large-v3-turbo-int8',
  modelLabel: 'Whisper large-v3-turbo',
};

// The page's recording as a row the server transcribes, with the lines it has not written yet taken away.
async function serverPage(
  seedRecording: () => Promise<Partial<Services>>,
  over: Partial<LocalRecording>,
  keepLines = false,
): Promise<Partial<Services>> {
  const services = await seedRecording();
  const repo = services.repo!;
  const [rec] = await repo.list();
  if (!keepLines) await repo.clearSegments(rec.id);
  await repo.update(rec.id, { transcribeOn, ...over });
  return services;
}

// P6: while the server works. P7: it could not transcribe the recording. P8: done, with Details open.
export const scenarios: Record<(typeof names)[number], Scenario> = {
  'sx-page': scenario({
    screen: (s) => s.recordingAt1048,
    nav: { title: '1:1 with Mara', back: true },
    seed: (s) => () =>
      serverPage(s.seedRecording, {
        title: '1:1 with Mara',
        durationMs: 1_490_000,
        stage: 'on_server',
        server: { state: 'running', progressPct: 62 },
      }),
  }),
  'sx-page-failed': scenario({
    screen: (s) => s.recordingAt1048,
    nav: { title: 'Standup', back: true },
    seed: (s) => () =>
      serverPage(s.seedRecording, {
        title: 'Standup',
        durationMs: 862_000,
        stage: 'failed',
        error: { stage: 'server', message: 'The model ran out of memory.' },
        server: { state: 'failed', progressPct: null, errorLabel: 'The model ran out of memory.' },
      }),
  }),
  'sx-page-done': scenario({
    screen: (s) => s.recordingAt1048,
    nav: { title: '1:1 with Mara', back: true },
    seed: (s) => () =>
      serverPage(
        s.seedRecording,
        {
          title: '1:1 with Mara',
          durationMs: 1_490_000,
          stage: 'uploaded',
          server: { state: 'done', progressPct: 100, modelLabel: 'Whisper large-v3-turbo' },
        },
        true,
      ),
    after: (s) => s.openDetails,
    sheet: { ready: 'on your server' },
  }),
};
