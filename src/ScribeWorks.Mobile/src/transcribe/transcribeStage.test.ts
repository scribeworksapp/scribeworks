import type { WindowResult } from '../core/speakers/Diarizer';
import { windowSimilarVoices } from '../core/speakers/windows.fixture';
import type { SpeakerWindowStore } from '../core/speakers/SpeakerWindowStore';
import { createMemoryWindowStore } from '../core/speakers/memoryWindowStore';
import { createFakeHeadStarts } from '../core/headStart/fakeHeadStarts';
import { describe, expect, it } from 'vitest';
import type { AudioDecoder, PcmChunk } from '../core/audio/AudioDecoder';
import { createFakeAudioDecoder } from '../core/audio/fakeAudioDecoder';
import { runPipeline } from '../core/pipeline/runPipeline';
import { createMemoryRepo } from '../core/recordings/memoryRepo';
import type { PipelineStage, SpeakersState } from '../core/recordings/types';
import { turnsFourSpeakers } from '../core/recordings/speakerRows.fixture';
import { createFakeThermal } from '../core/transcribe/fakeThermal';
import type { LanguageSpan } from '../core/languages/spans';
import { createFakeModelStore, createFakePowerPolicy } from '../core/transcribe/fakeTranscribe';
import type { Decoder } from '../speech/types';
import { concat, hiss, speech } from '../speech/test-support/synthetic';
import { createSherpaTranscriber } from './sherpaTranscriber';
import { createTranscribeStage } from './transcribeStage';

// Three phrases: speech at about 0.5 s, 3.6 s and 6.7 s, with pauses longer than the 1 s merge between them.
const audio = concat(
  hiss(500, 0.002),
  speech(800),
  hiss(2000, 0.002, 2),
  speech(800),
  hiss(2000, 0.002, 3),
  speech(800),
  hiss(1200, 0.002, 4),
);

// Serves the audio from fromMs on, half a second at a time, and records where each read started.
function scriptedDecoder(starts: number[] = [], pcm: Float32Array = audio): AudioDecoder {
  return {
    decode: async function* (_uri, { fromMs }): AsyncGenerator<PcmChunk> {
      starts.push(fromMs);
      const step = 8000;
      for (let at = Math.round((fromMs * 16000) / 1000); at < pcm.length; at += step)
        yield { startMs: (at * 1000) / 16000, samples: pcm.subarray(at, at + step) };
    },
  };
}

// Says "phrase N" for the Nth phrase it is given; onDecode runs after each one.
function fakeEngine(onDecode: (n: number) => void = () => {}, failAt = 0) {
  let n = 0;
  const engine: Decoder = {
    modelId: 'whisper-small',
    decode: async () => {
      n++;
      if (n === failAt) throw new Error('The model failed.');
      onDecode(n);
      return { text: `phrase ${n}.`, language: 'en', ms: 1 };
    },
    release: async () => undefined,
  };
  return engine;
}

async function setup(options: {
  stage?: PipelineStage;
  // The row's speakers state; 'old' is a row from before speakers. Defaults to skipped.
  speakers?: SpeakersState | 'old';
  decoder?: AudioDecoder;
  engine?: Decoder;
  models?: ReturnType<typeof createFakeModelStore>;
  languages?: LanguageSpan[];
  power?: ReturnType<typeof createFakePowerPolicy>;
  thermal?: ReturnType<typeof createFakeThermal>;
  device?: { appVersion: string; osVersion: string };
  windows?: SpeakerWindowStore;
}) {
  const repo = createMemoryRepo({ now: () => '2026-12-05T00:00:00Z' });
  const power = options.power ?? createFakePowerPolicy();
  const stage = createTranscribeStage({
    windows: options.windows ?? createMemoryWindowStore(),
    headStarts: createFakeHeadStarts(),
    transcriber: createSherpaTranscriber({
      createDecoder: async () => options.engine ?? fakeEngine(),
    }),
    decoder: options.decoder ?? scriptedDecoder(),
    models: options.models ?? createFakeModelStore(),
    power,
    thermal: options.thermal,
    device: options.device,
    now: () => '2026-12-05T08:29:00+07:00',
  });
  const { recording } = await repo.add({
    sourceKind: 'mic',
    sourceName: 'Phone mic',
    externalId: 'r1',
    title: 'r1',
    recordedAt: '2026-12-05T07:15:00+07:00',
    durationMs: 6000,
    audioUri: 'file:///a.m4a',
    mimeType: 'audio/mp4',
    stage: options.stage ?? 'queued',
    languages: options.languages,
  });
  // Speakers are settled unless a test says otherwise, so the gate lets transcription start.
  const settled = options.speakers ?? 'skipped';
  await repo.update(recording.id, {
    speakers: settled === 'old' ? undefined : { ...recording.speakers!, state: settled },
  });
  const controller = new AbortController();
  const pipeline = runPipeline([stage], {
    repo,
    signal: controller.signal,
    now: () => '2026-12-05T00:00:00Z',
  });
  const run = async () => {
    pipeline.kick();
    await pipeline.idle();
    return (await repo.get(recording.id))!;
  };
  return { repo, power, recording, run, stage, pipeline };
}

describe('transcribeStage', () => {
  it('appends segments and ends transcribed', async () => {
    const { repo, recording, run } = await setup({});
    const done = await run();
    const segments = await repo.segments(recording.id);
    expect(segments.map((s) => s.text)).toEqual(['phrase 1.', 'phrase 2.', 'phrase 3.']);
    segments.forEach((s, i) => {
      expect(s.endMs).toBeGreaterThan(s.startMs);
      if (i > 0) expect(s.startMs).toBeGreaterThanOrEqual(segments[i - 1]!.endMs);
    });
    expect(done).toMatchObject({
      stage: 'transcribed',
      progress: 1,
      words: 6,
      language: 'en',
      engine: 'sherpa-onnx:whisper-small',
    });
  });

  it('resumes from last segment', async () => {
    const starts: number[] = [];
    const { repo, recording, run } = await setup({
      decoder: scriptedDecoder(starts),
      engine: fakeEngine(),
    });
    await repo.appendSegments(recording.id, [{ startMs: 500, endMs: 1700, text: 'earlier' }]);
    const done = await run();
    expect(starts).toEqual([1700]);
    const segments = await repo.segments(recording.id);
    expect(segments[0]!.text).toBe('earlier');
    expect(segments.length).toBe(3);
    expect(segments.slice(1).every((s) => s.startMs >= 1700)).toBe(true);
    expect(done.stage).toBe('transcribed');
    expect(done.words).toBe(5);
  });

  it('pauses below 20% unless charging', async () => {
    // Already low at the start: nothing is decoded.
    const low = await setup({ power: createFakePowerPolicy({ level: 0.19, charging: false }) });
    expect((await low.run()).stage).toBe('paused_battery');
    expect(await low.repo.segments(low.recording.id)).toEqual([]);

    // Charging at 5% is fine.
    const charging = await setup({ power: createFakePowerPolicy({ level: 0.05, charging: true }) });
    expect((await charging.run()).stage).toBe('transcribed');

    // The battery drops between phrases: the segment already decoded is kept and the stage stops.
    const power = createFakePowerPolicy();
    const mid = await setup({
      power,
      engine: fakeEngine((n) => {
        if (n === 1) power.set({ level: 0.1, charging: false });
      }),
    });
    const paused = await mid.run();
    expect(paused.stage).toBe('paused_battery');
    expect((await mid.repo.segments(mid.recording.id)).map((s) => s.text)).toEqual(['phrase 1.']);
  });

  it('picks up paused_battery when charging', async () => {
    const power = createFakePowerPolicy({ level: 0.1, charging: false });
    const { repo, recording, run } = await setup({ power });
    expect((await run()).stage).toBe('paused_battery');
    power.set({ charging: true });
    const done = await run();
    expect(done.stage).toBe('transcribed');
    expect((await repo.segments(recording.id)).length).toBe(3);
  });

  it('decoder failure throws for failed', async () => {
    const failing: AudioDecoder = {
      decode: () => ({
        [Symbol.asyncIterator]: () => ({
          next: () => Promise.reject(new Error('Cannot decode this file.')),
        }),
      }),
    };
    const { stage, recording, repo, run } = await setup({ decoder: failing });
    // The stage throws, and the runner is what turns that into a failed row.
    const rec = (await repo.get(recording.id))!;
    await expect(
      stage.run(rec, { repo, signal: new AbortController().signal, onProgress: () => {} }),
    ).rejects.toThrow('Cannot decode this file.');
    await repo.update(recording.id, { stage: 'queued' });
    const done = await run();
    expect(done.stage).toBe('failed');
    expect(done.error).toEqual({ stage: 'transcribe', message: 'Cannot decode this file.' });
  });

  it('model failure throws for failed', async () => {
    const { run } = await setup({ engine: fakeEngine(() => {}, 2) });
    const done = await run();
    expect(done.stage).toBe('failed');
    expect(done.error?.message).toBe('The model failed.');
  });

  it('works with the fake audio decoder (silence gives no segments)', async () => {
    const { run } = await setup({ decoder: createFakeAudioDecoder() });
    const done = await run();
    expect(done).toMatchObject({ stage: 'transcribed', words: 0, language: 'und' });
  });

  it('transcribeStage_HotAtStartPausesHot', async () => {
    const thermal = createFakeThermal(true);
    const { repo, recording, run } = await setup({ thermal });
    expect((await run()).stage).toBe('paused_hot');
    expect(await repo.segments(recording.id)).toEqual([]);
  });

  it('transcribeStage_HotMidRunPausesAndKeepsSegments', async () => {
    const thermal = createFakeThermal();
    const { repo, recording, run } = await setup({
      thermal,
      engine: fakeEngine((n) => {
        if (n === 1) thermal.set(true);
      }),
    });
    expect((await run()).stage).toBe('paused_hot');
    expect((await repo.segments(recording.id)).map((s) => s.text)).toEqual(['phrase 1.']);
  });

  it('transcribeStage_CoolResumesFromLastSegment', async () => {
    const thermal = createFakeThermal();
    const starts: number[] = [];
    const { repo, recording, run } = await setup({
      thermal,
      decoder: scriptedDecoder(starts),
      engine: fakeEngine((n) => {
        if (n === 1) thermal.set(true);
      }),
    });
    expect((await run()).stage).toBe('paused_hot');
    const kept = await repo.segments(recording.id);
    expect(kept.map((s) => s.text)).toEqual(['phrase 1.']);

    thermal.set(false);
    const done = await run();
    expect(done.stage).toBe('transcribed');
    // The second read starts where the kept segment ended, and the kept segment is not decoded again.
    expect(starts).toEqual([0, kept[0]!.endMs]);
    expect((await repo.segments(recording.id)).length).toBe(3);
    expect((await repo.segments(recording.id))[0]).toEqual(kept[0]);
  });

  it('transcribeStage_BatteryWinsOverHot', async () => {
    // Both at the start.
    const both = await setup({
      power: createFakePowerPolicy({ level: 0.1, charging: false }),
      thermal: createFakeThermal(true),
    });
    expect((await both.run()).stage).toBe('paused_battery');

    // Both turn up during the same phrase.
    const power = createFakePowerPolicy();
    const thermal = createFakeThermal();
    const mid = await setup({
      power,
      thermal,
      engine: fakeEngine((n) => {
        if (n === 1) {
          thermal.set(true);
          power.set({ level: 0.1, charging: false });
        }
      }),
    });
    expect((await mid.run()).stage).toBe('paused_battery');
  });

  it.each(['pending', 'running'] as const)(
    'speakers: a %s row waits for them',
    async (speakers) => {
      const { stage, repo, recording, run } = await setup({ speakers });
      expect(stage.accepts((await repo.get(recording.id))!)).toBe(false);
      expect((await run()).stage).toBe('queued');
    },
  );

  it.each(['done', 'skipped', 'failed', 'old'] as const)(
    'speakers: a %s row goes on to transcription',
    async (speakers) => {
      const { stage, repo, recording, run } = await setup({ speakers });
      expect(stage.accepts((await repo.get(recording.id))!)).toBe(true);
      expect((await run()).stage).toBe('transcribed');
    },
  );
});

describe('transcribeStage speaker per segment', () => {
  it('gives every segment a speaker from the saved turns', async () => {
    const { repo, recording, run } = await setup({ speakers: 'done' });
    await repo.saveTurns(recording.id, turnsFourSpeakers);
    await run();
    const segments = await repo.segments(recording.id);
    expect(segments.length).toBe(3);
    expect(segments.every((s) => s.speaker === 1)).toBe(true);
  });

  it('cuts a phrase at a speaker change and decodes each piece', async () => {
    const decoded: number[] = [];
    const engine: Decoder = {
      modelId: 'whisper-small',
      decode: async (samples) => {
        decoded.push(samples.length);
        return { text: `piece ${decoded.length}.`, language: 'en', ms: 1 };
      },
      release: async () => undefined,
    };
    // One 3 s phrase, split by a change at 2 s into pieces of about 1.3 s and 1.7 s.
    const long = concat(hiss(500, 0.002), speech(3000), hiss(1200, 0.002, 2));
    const { repo, recording, run } = await setup({
      speakers: 'done',
      engine,
      decoder: scriptedDecoder([], long),
    });
    await repo.saveTurns(recording.id, [
      { startMs: 0, endMs: 2000, speaker: 1 },
      { startMs: 2000, endMs: 6000, speaker: 2 },
    ]);
    await run();
    const segments = await repo.segments(recording.id);
    expect(segments.map((s) => s.speaker)).toEqual([1, 2]);
    expect(segments[0]!.endMs).toBe(segments[1]!.startMs);
    expect(decoded[0]! + decoded[1]!).toBeGreaterThan(2.9 * 16000);
  });
});

describe('transcribeStage where to cut (SCR-1817)', () => {
  // One 3 s phrase; the rule's turns change speaker at 2 s of the recording.
  const pcm = concat(hiss(500, 0.002), speech(3000), hiss(1200, 0.002, 2));
  const ruleTurns = [
    { startMs: 0, endMs: 2000, speaker: 1 },
    { startMs: 2000, endMs: 6000, speaker: 2 },
  ];

  async function run(options: {
    model: string;
    windows: 'saved' | 'none' | 'unreadable';
    expected?: number;
    window?: WindowResult;
  }) {
    const models = createFakeModelStore();
    await models.select(options.model);
    let decodes = 0;
    const saved = createMemoryWindowStore();
    const windows: SpeakerWindowStore =
      options.windows === 'unreadable'
        ? { ...saved, load: () => Promise.reject(new Error('Not JSON.')) }
        : saved;
    const t = await setup({
      speakers: 'done',
      engine: fakeEngine(() => decodes++),
      decoder: scriptedDecoder([], pcm),
      models,
      windows,
    });
    if (options.windows === 'saved')
      await saved.append(t.recording.id, options.window ?? windowSimilarVoices(2000, 6000));
    const row = (await t.repo.get(t.recording.id))!;
    await t.repo.update(t.recording.id, {
      speakers: { ...row.speakers!, expected: options.expected ?? null },
    });
    await t.repo.saveTurns(t.recording.id, ruleTurns);
    const done = await t.run();
    expect(done.stage).toBe('transcribed');
    expect(await t.repo.turns(t.recording.id)).toEqual(ruleTurns);
    return { decodes, speakers: (await t.repo.segments(t.recording.id)).map((s) => s.speaker) };
  }

  it('cuts at the join without the rule where the rule only names the speakers', async () => {
    const got = await run({ model: 'parakeet-tdt-0.6b-int8', windows: 'saved' });
    expect(got).toEqual({ decodes: 1, speakers: [2] });
  });

  it.each(['none', 'unreadable'] as const)(
    'cuts at the stored turns with %s saved windows',
    async (windows) => {
      const got = await run({ model: 'parakeet-tdt-0.6b-int8', windows });
      expect(got).toEqual({ decodes: 2, speakers: [1, 2] });
    },
  );

  it('cuts at the stored turns for a model that keeps the rule', async () => {
    const got = await run({ model: 'whisper-small', windows: 'saved' });
    expect(got).toEqual({ decodes: 2, speakers: [1, 2] });
  });

  // A second voice nothing like the first: 2 s of speech, under the fold's 10, beside 28 s.
  const littleSpeech: WindowResult = {
    index: 0,
    startMs: 0,
    endMs: 30_000,
    turns: [
      { startMs: 0, endMs: 2000, local: 0 },
      { startMs: 2000, endMs: 30_000, local: 1 },
    ],
    speakers: [
      { local: 0, centroid: [1, 0], speechMs: 2000 },
      { local: 1, centroid: [0, 1], speechMs: 28_000 },
    ],
  };

  it('cuts at a join that folds a voice with little speech', async () => {
    const got = await run({
      model: 'parakeet-tdt-0.6b-int8',
      windows: 'saved',
      window: littleSpeech,
    });
    expect(got.decodes).toBe(1);
  });

  it('cuts for the People number set by hand', async () => {
    // Two voices nothing alike, both with enough speech not to be folded: found as two, one when People says one.
    const window: WindowResult = {
      index: 0,
      startMs: 0,
      endMs: 60_000,
      turns: [
        { startMs: 0, endMs: 2000, local: 0 },
        { startMs: 2000, endMs: 30_000, local: 1 },
        { startMs: 30_000, endMs: 60_000, local: 0 },
      ],
      speakers: [
        { local: 0, centroid: [1, 0], speechMs: 32_000 },
        { local: 1, centroid: [0, 1], speechMs: 28_000 },
      ],
    };
    const options = { model: 'parakeet-tdt-0.6b-int8', windows: 'saved', window } as const;
    expect((await run(options)).decodes).toBe(2);
    expect((await run({ ...options, expected: 1 })).decodes).toBe(1);
  });
});

describe('transcribeStage without turns', () => {
  it.each(['skipped', 'failed', 'pending', 'old'] as const)(
    'leaves speaker absent on a %s row',
    async (state) => {
      const { repo, recording, run } = await setup({
        speakers: state === 'pending' ? 'skipped' : state,
      });
      await repo.saveTurns(recording.id, turnsFourSpeakers);
      await run();
      const segments = await repo.segments(recording.id);
      expect(segments.length).toBe(3);
      segments.forEach((s) => expect(s).not.toHaveProperty('speaker'));
    },
  );
});

describe('transcribeStage languages', () => {
  function codesEngine(seen: (readonly string[])[]): Decoder {
    return {
      modelId: 'whisper-small',
      decode: async (_samples, codes) => {
        seen.push(codes);
        return { text: 'x.', language: 'en', ms: 1 };
      },
      release: async () => undefined,
    };
  }

  it('passes the codes of the span in force at each phrase', async () => {
    const seen: (readonly string[])[] = [];
    const { run } = await setup({
      engine: codesEngine(seen),
      languages: [
        { fromMs: 0, codes: ['en'] },
        { fromMs: 3000, codes: ['en', 'th'] },
      ],
    });
    await run();
    expect(seen.length).toBe(3);
    expect(seen[0]).toEqual(['en']);
    expect(seen.at(-1)).toEqual(['en', 'th']);
  });

  it('uses the list of the phone for a recording without spans', async () => {
    const seen: (readonly string[])[] = [];
    const models = createFakeModelStore();
    await models.setLanguages([
      { code: 'th', on: true },
      { code: 'en', on: false },
      { code: 'fr', on: true },
    ]);
    const { run } = await setup({ engine: codesEngine(seen), models });
    await run();
    expect(seen).toEqual([
      ['th', 'fr'],
      ['th', 'fr'],
      ['th', 'fr'],
    ]);
  });
});

describe('transcribeStage language on every line', () => {
  // Says the Nth entry of the script for the Nth phrase.
  function scripted(script: [string, string][], onDecode: (n: number) => void = () => {}): Decoder {
    let n = 0;
    return {
      modelId: 'whisper-small',
      decode: async () => {
        const [text, language] = script[n]!;
        n++;
        onDecode(n);
        return { text, language, ms: 1 };
      },
      release: async () => undefined,
    };
  }

  const english = 'The release is on track for next week and the store copy is ready.';
  const thai = 'สวัสดีทุกคนเรามาเริ่มประชุมกันเลย.';
  const mixed: [string, string][] = [
    [english, 'en'],
    [thai, 'th'],
    [english, 'en'],
  ];
  const spans = [{ fromMs: 0, codes: ['en', 'th'] }];

  it('keeps the language of every line, with en as the main one', async () => {
    const { repo, recording, run } = await setup({
      engine: scripted(mixed),
      languages: spans,
    });
    const done = await run();
    expect((await repo.segments(recording.id)).map((s) => s.language)).toEqual(['en', 'th', 'en']);
    expect(done.language).toBe('en');
  });

  it('picks en when Thai comes first but the recording is mostly English', async () => {
    const { run } = await setup({
      engine: scripted([
        [thai, 'th'],
        [english, 'en'],
        [english, 'en'],
      ]),
      languages: [{ fromMs: 0, codes: ['th', 'en'] }],
    });
    expect((await run()).language).toBe('en');
  });

  it('gives a run stopped by a low battery and resumed the main language of one run', async () => {
    const whole = await setup({ engine: scripted(mixed), languages: spans });
    const expected = (await whole.run()).language;

    const power = createFakePowerPolicy();
    const stopped = await setup({
      power,
      engine: scripted(mixed, (n) => {
        if (n === 1) power.set({ level: 0.1, charging: false });
      }),
      languages: spans,
    });
    expect((await stopped.run()).stage).toBe('paused_battery');
    power.set({ level: 1, charging: true });
    // The phrases after the stop are decoded by a fresh engine that continues the script.
    const resumedStage = createTranscribeStage({
      windows: createMemoryWindowStore(),
      headStarts: createFakeHeadStarts(),
      transcriber: createSherpaTranscriber({
        createDecoder: async () => scripted(mixed.slice(1)),
      }),
      decoder: scriptedDecoder(),
      models: createFakeModelStore(),
      power,
    });
    const row = (await stopped.repo.get(stopped.recording.id))!;
    await resumedStage.run(row, {
      repo: stopped.repo,
      signal: new AbortController().signal,
      onProgress: () => {},
    });

    const done = (await stopped.repo.get(stopped.recording.id))!;
    expect(done.stage).toBe('transcribed');
    expect(done.language).toBe(expected);
    expect(done.language).toBe('en');
  });

  it('gives lines no language and the first code as main when Parakeet is on with two languages', async () => {
    const models = createFakeModelStore();
    await models.select('parakeet-tdt-0.6b-int8');
    await models.setLanguages([
      { code: 'en', on: true },
      { code: 'fr', on: true },
    ]);
    const { repo, recording, run } = await setup({
      models,
      engine: scripted(mixed.map(([text]) => [text, ''] as [string, string])),
    });
    const done = await run();
    (await repo.segments(recording.id)).forEach((s) => expect(s).not.toHaveProperty('language'));
    expect(done.language).toBe('en');
  });

  it('writes the spans a row without any to the row', async () => {
    const models = createFakeModelStore();
    await models.setLanguages([
      { code: 'th', on: true },
      { code: 'en', on: true },
    ]);
    const { run } = await setup({ models });
    expect((await run()).languages).toEqual([{ fromMs: 0, codes: ['th', 'en'] }]);
  });
});

// D32, D33: the model a transcription started with, and what was measured while it ran.
describe('transcribeStage transcription details', () => {
  const engineMs = (ms: number, onDecode: (n: number) => void = () => {}): Decoder => {
    let n = 0;
    return {
      modelId: 'whisper-small',
      hotwords: true,
      decode: async () => {
        n++;
        onDecode(n);
        return { text: `phrase ${n}.`, language: 'en', ms };
      },
      release: async () => undefined,
    };
  };

  // Records which model each ensure() call asked for.
  function spyOnModels(models = createFakeModelStore()) {
    const asked: string[] = [];
    const spy: ReturnType<typeof createFakeModelStore> = {
      ...models,
      ensure: async (id, onProgress, signal) => {
        asked.push(id);
        return models.ensure(id, onProgress, signal);
      },
    };
    return { models, spy, asked };
  }

  it('TranscribeStage_WhenModelChangedMidway_FinishesWithStartingModel', async () => {
    const power = createFakePowerPolicy();
    const { models, spy, asked } = spyOnModels();
    const { repo, recording, run } = await setup({
      power,
      models: spy,
      engine: engineMs(1, (n) => {
        if (n === 1) power.set({ level: 0.1, charging: false });
      }),
    });
    expect((await run()).stage).toBe('paused_battery');
    expect((await repo.get(recording.id))?.transcription?.modelId).toBe('whisper-small');

    await models.select('parakeet-tdt-0.6b-int8');
    power.set({ level: 1, charging: true });
    const done = await run();

    expect(asked).toEqual(['whisper-small', 'whisper-small']);
    expect(done).toMatchObject({ stage: 'transcribed', engine: 'sherpa-onnx:whisper-small' });
    expect(done.transcription?.modelId).toBe('whisper-small');
  });

  it('TranscribeStage_WhenStartingModelRemoved_StartsAgainWithSelected', async () => {
    const power = createFakePowerPolicy();
    const { spy, asked } = spyOnModels();
    const { repo, recording, run } = await setup({
      power,
      models: spy,
      engine: engineMs(1, (n) => {
        if (n === 1) power.set({ level: 0.1, charging: false });
      }),
    });
    expect((await run()).stage).toBe('paused_battery');
    expect(await repo.segments(recording.id)).toHaveLength(1);

    // The starting model is deleted from the phone and another one is selected.
    spy.state = (id) =>
      id === 'whisper-small'
        ? { status: 'missing', progress: 0 }
        : { status: 'ready', progress: 1 };
    spy.selectedId = () => 'parakeet-tdt-0.6b-int8';
    power.set({ level: 1, charging: true });
    const done = await run();

    expect(asked.at(-1)).toBe('parakeet-tdt-0.6b-int8');
    expect(done.transcription?.modelId).toBe('parakeet-tdt-0.6b-int8');
    // The first line was thrown away and the transcript starts from the beginning: three lines, none of the old one.
    expect((await repo.segments(recording.id)).map((l) => l.text)).toEqual([
      'phrase 2.',
      'phrase 3.',
      'phrase 4.',
    ]);
  });

  it('TranscribeStage_SumsDecodeTimeAcrossResume', async () => {
    const power = createFakePowerPolicy();
    const { run } = await setup({
      power,
      engine: engineMs(40, (n) => {
        if (n === 1) power.set({ level: 0.1, charging: false });
      }),
      device: { appVersion: '1.14.0 (212)', osVersion: 'Android 16' },
    });
    const paused = await run();
    expect(paused.transcription?.transcribingMs).toBe(40);
    expect(paused.transcription?.finishedAt).toBeUndefined();
    power.set({ level: 1, charging: true });
    const done = await run();
    // One phrase before the pause, two after: three decodes of 40 ms.
    expect(done.transcription).toMatchObject({
      transcribingMs: 120,
      vocabularyHints: true,
      appVersion: '1.14.0 (212)',
      osVersion: 'Android 16',
      finishedAt: '2026-12-05T08:29:00+07:00',
      modelFileVersion: 'whisper-small@8f3c18b',
    });
  });

  it('TranscribeStage_CountsHeatAndBatteryPauses', async () => {
    const power = createFakePowerPolicy();
    const thermal = createFakeThermal();
    const { run } = await setup({
      power,
      thermal,
      engine: engineMs(1, (n) => {
        if (n === 1) thermal.set(true);
      }),
    });
    expect((await run()).transcription).toMatchObject({ heatPauses: 1, batteryPauses: 0 });
    thermal.set(false);
    power.set({ level: 0.1, charging: false });
    // Low at the start of the run: the start-of-run pause counts too.
    expect((await run()).transcription).toMatchObject({ heatPauses: 1, batteryPauses: 1 });
    power.set({ level: 1, charging: true });
    expect((await run()).transcription).toMatchObject({ heatPauses: 1, batteryPauses: 1 });
  });

  it('keeps a pause counted at the start of a run on a row with no lines (B1)', async () => {
    const power = createFakePowerPolicy({ level: 0.15, charging: false });
    const { run } = await setup({ power });
    expect((await run()).transcription?.batteryPauses).toBe(1);
    power.set({ level: 1, charging: true });
    expect((await run()).transcription).toMatchObject({ batteryPauses: 1, heatPauses: 0 });
  });

  it('counts one pause however often a paused row is kicked (B2)', async () => {
    const power = createFakePowerPolicy();
    const { run } = await setup({
      power,
      engine: engineMs(1, (n) => {
        if (n === 1) power.set({ level: 0.1, charging: false });
      }),
    });
    expect((await run()).transcription?.batteryPauses).toBe(1);
    for (let kick = 0; kick < 3; kick++) expect((await run()).transcription?.batteryPauses).toBe(1);
    power.set({ level: 1, charging: true });
    expect((await run()).transcription?.batteryPauses).toBe(1);
  });

  it('keeps the decode time of a run that was stopped from outside (B4)', async () => {
    const holder: { pipeline?: { stop(): Promise<void> } } = {};
    const { pipeline, repo, recording, run } = await setup({
      engine: engineMs(40, (n) => {
        if (n === 1) void holder.pipeline?.stop();
      }),
    });
    holder.pipeline = pipeline;
    pipeline.kick();
    await pipeline.idle();
    expect((await repo.get(recording.id))?.transcription?.transcribingMs).toBe(40);

    await pipeline.resume();
    await pipeline.idle();
    const done = await run();
    expect(done.stage).toBe('transcribed');
    expect(done.transcription?.transcribingMs).toBe(120);
  });

  it('says hints were used when any run used them (N1)', async () => {
    const power = createFakePowerPolicy();
    let hints = true;
    const { run } = await setup({
      power,
      engine: {
        ...engineMs(1, (n) => {
          if (n === 1) power.set({ level: 0.1, charging: false });
        }),
        get hotwords() {
          return hints;
        },
      },
    });
    await run();
    hints = false;
    power.set({ level: 1, charging: true });
    expect((await run()).transcription?.vocabularyHints).toBe(true);
  });

  it('waits for the model store to load before it decides about the model (B3)', async () => {
    const power = createFakePowerPolicy();
    const { spy, asked } = spyOnModels();
    const { repo, recording, run } = await setup({
      power,
      models: spy,
      engine: engineMs(1, (n) => {
        if (n === 1) power.set({ level: 0.1, charging: false });
      }),
    });
    expect((await run()).stage).toBe('paused_battery');
    expect(await repo.segments(recording.id)).toHaveLength(1);

    // As after an app restart: until the scan ends every model is missing and the first one is selected.
    let loaded = false;
    const ready = spy.state;
    const chosen = spy.selectedId;
    spy.state = (id) => (loaded ? ready(id) : { status: 'missing', progress: 0 });
    spy.selectedId = () => (loaded ? chosen() : 'gigaspeech2-thai');
    spy.whenLoaded = async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      loaded = true;
    };
    power.set({ level: 1, charging: true });
    const done = await run();

    expect(asked.at(-1)).toBe('whisper-small');
    expect(done.transcription?.modelId).toBe('whisper-small');
    expect((await repo.segments(recording.id)).map((l) => l.text)).toEqual([
      'phrase 1.',
      'phrase 2.',
      'phrase 3.',
    ]);
  });
});
