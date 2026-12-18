import { scenario } from '../lazy';
import type { Scenario } from '../../scenario';
import type { Services } from '../../../src/services/Services';
import type { NewRecording } from '../../../src/core/recordings/RecordingsRepo';
import type { LocalRecording, PipelineStage } from '../../../src/core/recordings/types';

export const names = ['sx-list', 'sx-list-offline'] as const;

type Seed = Pick<LocalRecording, 'stage' | 'progress' | 'server' | 'error' | 'transcribeOn'>;

const onServer = {
  where: 'server' as const,
  model: 'local/whisper-large-v3-turbo-int8',
  modelLabel: 'Whisper large-v3-turbo · int8',
};

const row = (
  title: string,
  sourceKind: NewRecording['sourceKind'],
  sourceName: string,
  recordedAt: string,
  durationMs: number,
  externalId: string,
): NewRecording => ({
  title,
  sourceKind,
  sourceName,
  recordedAt,
  durationMs,
  externalId,
  audioUri: null,
  mimeType: 'audio/mp4',
});

// A list of rows, each put at its stage, over a repo of its own so the home seed's rows are not in it.
async function seedRows(rows: [NewRecording, Partial<Seed>][]): Promise<Partial<Services>> {
  const { createMemoryRepo } = await import('../../../src/core/recordings/memoryRepo');
  let n = 0;
  const repo = createMemoryRepo({
    now: () => '2026-12-05T10:48:00+07:00',
    newId: () => `rec-${++n}`,
  });
  for (const [input, patch] of rows) {
    const { recording } = await repo.add(input);
    await repo.update(recording.id, patch);
  }
  return { repo };
}

const stage = (value: PipelineStage): Pick<Seed, 'stage'> => ({ stage: value });

// P5: today's pills beside the server's, in one list.
const seedServerList = () =>
  seedRows([
    [
      row('Platform weekly', 'mic', 'Phone mic', '2026-12-05T10:00:00+07:00', 1873000, 'a'),
      { ...stage('uploading'), progress: 0.4, transcribeOn: onServer },
    ],
    [
      row('1:1 with Mara', 'mic', 'Phone mic', '2026-12-05T09:02:00+07:00', 1490000, 'b'),
      {
        ...stage('on_server'),
        transcribeOn: onServer,
        server: { state: 'running', progressPct: 62 },
      },
    ],
    [
      row('Site walk', 'plaud', 'Recorder', '2026-12-05T08:40:00+07:00', 724000, 'c'),
      {
        ...stage('on_server'),
        transcribeOn: onServer,
        server: { state: 'queued', progressPct: null },
      },
    ],
    [
      row('Supplier call', 'file', 'Import', '2026-12-05T08:15:00+07:00', 2497000, 'd'),
      { ...stage('waiting_network'), transcribeOn: onServer },
    ],
    [
      row('Standup', 'mic', 'Phone mic', '2026-12-03T09:30:00+07:00', 862000, 'e'),
      {
        ...stage('failed'),
        transcribeOn: onServer,
        error: { stage: 'server', message: "Server couldn't transcribe" },
        server: { state: 'failed', progressPct: null, errorLabel: "Server couldn't transcribe" },
      },
    ],
    [
      row('Design review', 'mic', 'Phone mic', '2026-12-02T15:00:00+07:00', 3130000, 'f'),
      stage('uploaded'),
    ],
    [
      row('Budget check-in', 'mic', 'Phone mic', '2026-12-01T11:00:00+07:00', 1125000, 'g'),
      stage('uploaded'),
    ],
  ]);

// S5: signed out or offline, the row waits to upload like any other.
const seedWaitsToUpload = () =>
  seedRows([
    [
      row('Platform weekly', 'mic', 'Phone mic', '2026-12-05T10:00:00+07:00', 1873000, 'a'),
      { ...stage('queued'), transcribeOn: onServer },
    ],
  ]);

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'sx-list': scenario({
    screen: (s) => s.recordingsAt1048,
    tabBar: 'recordings',
    seed: () => seedServerList,
    fontScale13: true,
  }),
  'sx-list-offline': scenario({
    screen: (s) => s.recordingsAt1048,
    tabBar: 'recordings',
    seed: () => seedWaitsToUpload,
  }),
};
