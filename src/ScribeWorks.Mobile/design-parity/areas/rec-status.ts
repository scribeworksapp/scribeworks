import { scenario } from './lazy';
import type { Services } from '../../src/services/Services';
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
  await services.repo?.update('r1', { stage, progress, audioUploaded: false });
  return services;
}

// P4b: the transcript is synced and the server is still finding the speakers.
async function seedServerFindingSpeakers(): Promise<Partial<Services>> {
  const seeds = await import('../seeds');
  const services = await seeds.seedNeedsAudio();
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
      ready: "What's happening",
    },
  }),
  // The audio stayed on the phone: one banner with Upload audio.
  'p4f-banner-needs-action': scenario({
    screen: (s) => s.recordingAt1048,
    seed: (s) => s.seedNeedsAudio,
    nav: { title: '1:1 with Sam', back: true },
  }),
};
