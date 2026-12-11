import { scenario } from './lazy';
import type { Services } from '../../src/services/Services';
import type { CleanupView } from '../../src/core/cleanup/types';
import type { PipelineStage } from '../../src/core/recordings/types';
import type { Scenario } from '../scenario';

export const names = [
  'p4-recording-transcribing',
  'p4b-synced-server-finding-speakers',
  'p4e-status-line-steps',
  'p4f-banner-needs-action',
] as const;

// The harness recording (seeds.seedRecording) in a stage the pipeline is still in.
async function seedProcessing(stage: PipelineStage, progress: number): Promise<Partial<Services>> {
  const seeds = await import('../seeds');
  const services = await seeds.seedRecording();
  // The phone could not find the speakers, so P4's line says they are on the server and P4e's first step is the problem.
  const speakers = {
    state: 'failed',
    tries: 2,
    engine: null,
    expected: null,
    count: 0,
    names: {},
    where: 'server',
  } as const;
  await services.repo?.update('r1', { stage, progress, audioUploaded: false, speakers });
  return services;
}

// P4b: the transcript is synced and the server is still finding the speakers.
async function seedServerFindingSpeakers(): Promise<Partial<Services>> {
  const seeds = await import('../seeds');
  const services = await seeds.seedNeedsAudio();
  // P4b's tab row ends in the quiet "Not set up" label.
  const notSetUp = (await import('../../../contracts/cleanup/cleanup-not-set-up.json')).default;
  (services.api as ReturnType<typeof seeds.apiWithNoSummary> | undefined)?.cleanups.set(
    'server-1',
    notSetUp as CleanupView,
  );
  const read = services.speakers?.get;
  if (services.speakers && read) {
    services.speakers.get = async (serverId) => {
      const view = await read(serverId);
      return { ...view, speakers: { ...view.speakers, state: 'running', progressPct: 0 } };
    };
  }
  return services;
}

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'p4-recording-transcribing': scenario({
    screen: (s) => s.recordingAt1048,
    seed: () => () => seedProcessing('transcribing', 0.54),
    nav: { title: 'Design review: onboarding', back: true },
  }),
  'p4b-synced-server-finding-speakers': scenario({
    screen: (s) => s.recordingAt1048,
    seed: () => seedServerFindingSpeakers,
    nav: { title: '1:1 with Sam', back: true },
  }),
  // The steps open in the shared sheet when the status line is tapped.
  'p4e-status-line-steps': scenario({
    screen: (s) => s.recordingAt1048,
    seed: () => () => seedProcessing('transcribing', 0.54),
    nav: { title: 'Design review: onboarding', back: true },
    sheet: {
      open: async (page) => {
        await page.getByRole('button', { name: /^(Transcribing|Waiting)/ }).click();
      },
      ready: 'Processing',
    },
  }),
  // The audio stayed on the phone: one banner with Upload audio.
  'p4f-banner-needs-action': scenario({
    screen: (s) => s.recordingAt1048,
    seed: (s) => s.seedNeedsAudio,
    nav: { title: '1:1 with Sam', back: true },
  }),
};
