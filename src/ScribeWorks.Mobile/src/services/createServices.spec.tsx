/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories are hoisted above the imports, so they load modules with require(). */
import { windowsFourSpeakers } from '../core/speakers/windows.fixture';
import { rowWithSpeakers } from '../core/recordings/speakerRows.fixture';
import type { LocalRecording } from '../core/recordings/types';
import { isHostedPipeline } from './pipeline';
import { createServices } from './createServices';
import { createLiveJobs } from './liveJobs';

// What the fake engines saw: who was inside, and how many at once.
const mockEngineLog: { events: string[]; inside: number; mostInside: number } = {
  events: [],
  inside: 0,
  mostInside: 0,
};

async function mockWork<T>(name: string, result: T): Promise<T> {
  mockEngineLog.events.push(`${name}:start`);
  mockEngineLog.mostInside = Math.max(mockEngineLog.mostInside, ++mockEngineLog.inside);
  await new Promise((resolve) => setTimeout(resolve, 20));
  mockEngineLog.inside--;
  mockEngineLog.events.push(`${name}:end`);
  return result;
}

jest.mock('./speakerEngine', () => {
  const { createFakeDiarizer } = require('../core/speakers/fakeDiarizer');
  const { windowsFourSpeakers: windows } = require('../core/speakers/windows.fixture');
  const fake = createFakeDiarizer(windows);
  return {
    createSpeakerEngine: () => ({
      diarizer: {
        available: fake.available,
        diarizeWindow: async (...args: unknown[]) =>
          mockWork('speakers', await fake.diarizeWindow(...args)),
      },
      embedder: () => ({ available: async () => true, embed: async () => new Float32Array() }),
    }),
  };
});
jest.mock('./transcriber', () => ({
  createTranscriber: () => ({
    transcribe: async (_rec: unknown, options: { onSegment(s: unknown): void }) => {
      options.onSegment({ startMs: 0, endMs: 1000, text: 'Some words' });
      return mockWork('transcribe', {
        language: 'en',
        engine: 'fake',
        words: 2,
        decodeMs: 0,
        vocabularyHints: false,
      });
    },
  }),
}));
jest.mock('./liveJobs', () => ({
  createLiveJobs: jest.fn(() => ({
    findSpeakers: async () => null,
    transcription: () => ({ advance: async () => ({}) }),
  })),
}));
jest.mock('./decoder', () => ({
  createDecoder: () => require('../core/audio/fakeAudioDecoder').createFakeAudioDecoder(),
}));
jest.mock('./models', () => ({
  createModels: () => require('../core/transcribe/fakeTranscribe').createFakeModelStore(),
}));
jest.mock('./speakerModels', () => ({
  createSpeakerModels: () => require('../core/transcribe/fakeTranscribe').createFakeModelStore(),
}));
jest.mock('./speakerSettings', () => ({
  createSpeakerSettings: () =>
    require('../core/speakers/fakeSpeakerSettings').createFakeSpeakerSettings({ onPhone: true }),
}));
jest.mock('./repo', () => {
  // The pipeline and the services share one repo, as they share the database in the app.
  const repo = require('../core/recordings/memoryRepo').createMemoryRepo();
  return { createRepo: () => repo };
});
jest.mock('../speakers/fileWindowStore', () => ({
  createFileWindowStore: () =>
    require('../core/speakers/memoryWindowStore').createMemoryWindowStore(),
}));

const MIN = 60_000;

async function waitFor(done: () => boolean | Promise<boolean>): Promise<void> {
  for (let tries = 0; tries < 200; tries++) {
    if (await done()) return;
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
  throw new Error('Gave up waiting');
}

async function failedSpeakersRow(services: ReturnType<typeof createServices>) {
  const row = rowWithSpeakers('failed', { speakers: { tries: 1, where: 'phone' } });
  const { recording } = await services.repo.add({
    sourceKind: row.sourceKind,
    sourceName: row.sourceName,
    externalId: row.externalId,
    title: row.title,
    recordedAt: row.recordedAt,
    durationMs: 25 * MIN,
    audioUri: row.audioUri,
    mimeType: row.mimeType,
    stage: 'transcribed',
  });
  await services.repo.update(recording.id, { speakers: row.speakers });
  await services.repo.appendSegments(
    recording.id,
    Array.from({ length: 25 }, (_, i) => ({ startMs: i * MIN, endMs: (i + 1) * MIN, text: 'x' })),
  );
  return recording as LocalRecording;
}

describe('createServices', () => {
  beforeEach(() => {
    mockEngineLog.events.length = 0;
    mockEngineLog.inside = 0;
    mockEngineLog.mostInside = 0;
  });

  it('CreateServices_StagesAndRetryShareOneTurn: a speaker window from Try again and a transcription never run together', async () => {
    const services = createServices();
    const retryRow = await failedSpeakersRow(services);
    const { recording: queued } = await services.repo.add({
      sourceKind: 'mic',
      sourceName: 'Phone',
      externalId: 'queued-1',
      title: 'Queued',
      recordedAt: '2026-12-05T00:00:00Z',
      durationMs: MIN,
      audioUri: 'file:///queued.m4a',
      mimeType: 'audio/mp4',
      stage: 'queued',
    });
    const ctx = { repo: services.repo, signal: new AbortController().signal, onProgress: () => {} };

    const retrying = services.speakerRetry.retry(retryRow.id);
    const transcribing = services.transcribeStage.run(queued as LocalRecording, ctx);
    await Promise.all([retrying, transcribing]);

    expect(windowsFourSpeakers.length).toBeGreaterThan(1);
    expect(mockEngineLog.events.filter((e) => e === 'speakers:start')).toHaveLength(
      windowsFourSpeakers.length,
    );
    expect(mockEngineLog.events).toContain('transcribe:start');
    expect(mockEngineLog.mostInside).toBe(1);
  });

  it('a transcription waiting for the turn when the pipeline stops is left to resume, not failed', async () => {
    const services = createServices();
    const retryRow = await failedSpeakersRow(services);
    const { recording: queued } = await services.repo.add({
      sourceKind: 'mic',
      sourceName: 'Phone',
      externalId: 'queued-2',
      title: 'Queued',
      recordedAt: '2026-12-05T00:00:00Z',
      durationMs: MIN,
      audioUri: 'file:///queued.m4a',
      mimeType: 'audio/mp4',
      stage: 'queued',
    });
    const pipeline = services.pipeline;
    if (!isHostedPipeline(pipeline)) throw new Error('The app pipeline is the hosted one');

    const retrying = services.speakerRetry.retry(retryRow.id);
    await waitFor(() => mockEngineLog.events.includes('speakers:start'));
    pipeline.kick();
    await waitFor(async () => (await services.repo.get(queued.id))?.stage === 'transcribing');
    expect(mockEngineLog.events).not.toContain('transcribe:start');
    await pipeline.stop();
    await retrying;

    const stopped = await services.repo.get(queued.id);
    expect(stopped?.stage).toBe('transcribing');
    expect(stopped?.error).toBeUndefined();
    expect(mockEngineLog.events).not.toContain('transcribe:start');
    await pipeline.resume();
    expect((await services.repo.get(queued.id))?.stage).toBe('queued');
  });

  it('the live jobs share the turn with the transcriber, and their engine does not take it again', async () => {
    const services = createServices();
    const deps = jest.mocked(createLiveJobs).mock.calls.at(-1)?.[0];
    if (!deps) throw new Error('createLiveJobs was not called');

    const transcribing = services.transcriber.transcribe(
      {} as never,
      { onSegment: () => {}, onProgress: () => {}, signal: new AbortController().signal } as never,
    );
    const live = deps.turn.run('live', null, () => mockWork('live', 1));
    await Promise.all([transcribing, live]);

    expect(mockEngineLog.events).toContain('live:start');
    expect(mockEngineLog.events).toContain('transcribe:start');
    expect(mockEngineLog.mostInside).toBe(1);

    const window = { index: 0, startMs: 0, endMs: MIN, chunks: (async function* () {})() };
    const onDiarizer = deps.turn.run('live', null, () =>
      deps.speakerEngine.diarizer.diarizeWindow(
        window,
        {} as never,
        () => {},
        new AbortController().signal,
      ),
    );
    const outcome = await Promise.race([
      onDiarizer.then(() => 'finished'),
      new Promise((resolve) => setTimeout(() => resolve('locked up'), 500)),
    ]);
    expect(outcome).toBe('finished');
  });
});
