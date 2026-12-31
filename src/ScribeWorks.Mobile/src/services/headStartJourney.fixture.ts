// The set-up for the whole-path tests of the head start: a made-up recording, scripted engines, and an app put together
// from the real stages, pipeline, rules, jobs and runner. Only native code is faked: the lock card, the speech engine and
// the files. Import this file before any other module that loads expo-file-system, so its mock is the one they get.
import type { AudioDecoder } from '../core/audio/AudioDecoder';
import {
  createEngineTurn,
  turnedDiarizer,
  turnedTranscriber,
  type EngineTurn,
  type TurnHolder,
} from '../core/headStart/engineTurn';
import { createFakeHeadStartSettings } from '../core/headStart/fakeHeadStartSettings';
import type { HeadStart, HeadStartRunner, HeadStartStore } from '../core/headStart/HeadStart';
import type { HeadStartSettings } from '../core/headStart/HeadStartSettings';
import { createMemoryHeadStartStore } from '../core/headStart/memoryHeadStartStore';
import { createFakeLockedSyncSettings } from '../core/lockedSync/fakeLockedSyncSettings';
import type { LockedSyncSettings } from '../core/lockedSync/LockedSyncSettings';
import type { MicSource } from '../core/recorder/MicSource';
import { createFakeLockCard, type FakeLockCard } from '../core/recorder/fakeLockCard';
import { createMemoryRepo } from '../core/recordings/memoryRepo';
import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import type { LocalRecording, Segment } from '../core/recordings/types';
import type { Decoder } from '../speech/types';
import type { Diarizer, WindowAudio, WindowResult } from '../core/speakers/Diarizer';
import { createFakeSpeakerSettings } from '../core/speakers/fakeSpeakerSettings';
import { createMemoryWindowStore } from '../core/speakers/memoryWindowStore';
import type { SpeakerEngine } from '../core/speakers/SpeakerEngine';
import type { SpeakerWindowStore } from '../core/speakers/SpeakerWindowStore';
import { createFakeThermal, type FakeThermal } from '../core/transcribe/fakeThermal';
import {
  createFakeModelStore,
  createFakePowerPolicy,
  type FakePowerPolicy,
} from '../core/transcribe/fakeTranscribe';
import type { ModelStore } from '../core/transcribe/ModelStore';
import { createFakeRecordingsApi, createFakeUploadSettings } from '../core/upload/fakeUpload';
import type { FakeRecordingsApi } from '../core/upload/fakeUpload';
import { createFakeVocabularyStore } from '../core/vocabulary/fakeVocabularyStore';
import { createFakeVoicePrintStore } from '../core/voice/fakeVoicePrintStore';
import type { HostEnv } from '../lockedSync/host';
import { createNativeMicSource } from '../sources/mic/nativeMicSource';
import { defaultSpansOf } from '../sources/mic/defaultSpans';
import { createUploadStage } from '../upload/uploadStage';
import type { LockCardNative, PendingStop } from '../../modules/lock-card';
import { createDiarizeStage } from './diarizeStage';
import { createHeadStartRules } from './headStartRules';
import { createHeadStarts } from './headStarts';
import { createLiveJobs } from './liveJobs';
import { createPipeline, type HostedPipeline } from './pipeline';
import { createTranscribeStage } from './transcribeStage';
import { createTranscriber } from './transcriber';

// jest.mock calls in this file are hoisted above its imports. The holders are read only when a mocked function runs.
const mockSherpa: { decoder: Decoder | null } = { decoder: null };
const mockFiles: { open: ((uri: string) => MockHandle) | null } = { open: null };

interface MockHandle {
  offset: number;
  readBytes(length: number): Promise<Uint8Array>;
  close(): void;
}

// The sherpa decoder is the one native part of transcription: the real transcriber and jobs get the scripted one.
jest.mock('../speech/createSherpaDecoder', () => ({
  createSherpaDecoder: async () => {
    if (!mockSherpa.decoder) throw new Error('No journey is running');
    return mockSherpa.decoder;
  },
}));

// The live copy is opened through expo-file-system's File.open(mode), with a settable offset, readBytes and close.
jest.mock('expo-file-system', () => {
  class MockFile {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts
        .map((part) => (typeof part === 'string' ? part : part.uri))
        .reduce((joined, next) => `${joined.replace(/\/$/, '')}/${next}`);
    }
    exists = false;
    size = 0;
    create = jest.fn();
    write = jest.fn(async () => undefined);
    delete = jest.fn();
    bytes = jest.fn(async () => new Uint8Array());
    text = jest.fn(async () => '');
    open(): MockHandle {
      if (!mockFiles.open) throw new Error('No journey is running');
      return mockFiles.open(this.uri);
    }
  }
  class MockDirectory {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts.map((part) => (typeof part === 'string' ? part : part.uri)).join('/');
    }
    exists = false;
    create = jest.fn();
    delete = jest.fn();
    list = jest.fn(() => []);
  }
  return {
    File: MockFile,
    Directory: MockDirectory,
    FileMode: { ReadOnly: 'r', WriteOnly: 'w', ReadWrite: 'rw' },
    Paths: {
      document: new MockDirectory('file:///documents'),
      cache: new MockDirectory('file:///cache'),
    },
  };
});

const SAMPLES_PER_MS = 16;
const FRAME = 512;
const WAV_HEADER_BYTES = 44;
const CHUNK_MS = 30_000;
const ROOM_LEVEL = 0.003;
const MAX_BURSTS = 120;
const FIRST_BIN = 16;
const NOW = '2026-12-06T00:00:00Z';
const MODEL_ID = 'parakeet-tdt-0.6b-int8';

// Twelve minutes forty, as the brief has it.
export const JOURNEY_MS = 760_000;

export type Variant = 0 | 1;
// 'spaced': pauses long enough for every burst to be a phrase of its own. 'dense': pauses of 0.4 to 0.9 s, so the phrase
// finder joins bursts and cuts the long ones at its cap, and the head start finds no gap of 600 ms near its end.
export type JourneyLayout = 'spaced' | 'dense';

export interface Burst {
  variant: Variant;
  id: number;
  // What the scripted decoder writes for it: a0, a1.. for variant 0 and b0, b1.. for variant 1.
  tag: string;
  // 0 to 2. The speaker numbers of a finished transcript are this plus 1, because the first three bursts are by speakers
  // 0, 1 and 2 in turn.
  speaker: 0 | 1 | 2;
  startMs: number;
  endMs: number;
}

export interface JourneyAudio {
  variant: Variant;
  layout: JourneyLayout;
  totalMs: number;
  bursts: readonly Burst[];
  // 16 kHz mono, as the m4a decodes. The copy is this shifted by the offset that was set.
  samples: Int16Array;
}

const tagOf = (variant: Variant, id: number) => `${variant === 0 ? 'a' : 'b'}${id}`;
const binOf = (variant: Variant, id: number) => FIRST_BIN + 2 * id + variant;

function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

// Room noise by sample index, for a position outside the audio. The sample loops below use `quiet`, because Math.imul and
// Math.round cost 100 times more under Jest than the same arithmetic written out.
function roomNoise(index: number): number {
  const fraction = Math.sin(index * 12.9898) * 43758.5453;
  return ((fraction - Math.floor(fraction)) * 2 - 1) * ROOM_LEVEL;
}

const toInt16 = (value: number) => ((value * 32767 + 32768.5) | 0) - 32768;

// Fixed by the burst, not by the layout, so the diarizer needs only the tone to know the speaker.
function speakerOfBurst(variant: Variant, id: number): 0 | 1 | 2 {
  if (id < 3) return id as 0 | 1 | 2;
  return ((Math.imul(id * 2 + variant + 1, 2654435761) >>> 29) % 3) as 0 | 1 | 2;
}

function layoutBursts(variant: Variant, layout: JourneyLayout, totalMs: number): Burst[] {
  const next = random(variant * 7919 + (layout === 'dense' ? 104_729 : 15_485_863));
  const lengthOf = () =>
    layout === 'dense' ? 9000 + Math.floor(next() * 10_000) : 6000 + Math.floor(next() * 7500);
  const pauseOf = () =>
    layout === 'dense' ? 400 + Math.floor(next() * 500) : 2200 + Math.floor(next() * 1600);
  const spans: { startMs: number; endMs: number }[] = [];
  let at = 1500;
  while (at + 2000 < totalMs) {
    const endMs = Math.min(totalMs - 500, at + lengthOf());
    spans.push({ startMs: at, endMs });
    at = endMs + pauseOf();
  }
  // One burst runs across each 5 minutes: it starts 2 s before the edge and ends 2 s after.
  for (const edge of [300_000, 600_000]) {
    const at = spans.findLastIndex((span) => span.startMs < edge);
    const span = spans[at]!;
    const before = spans[at - 1];
    const pause = layout === 'dense' ? 700 : 2000;
    span.startMs = Math.max((before?.endMs ?? 0) + pause, Math.min(span.startMs, edge - 2000));
    span.endMs = Math.max(span.endMs, edge + 2000);
    for (let i = at + 1; i < spans.length; i++) {
      const shift = spans[i - 1]!.endMs + pause - spans[i]!.startMs;
      if (shift <= 0) break;
      spans[i]!.startMs += shift;
      spans[i]!.endMs += shift;
    }
  }
  const kept = spans.filter((span) => span.endMs <= totalMs - 500).slice(0, MAX_BURSTS);
  return kept.map((span, id) => ({
    variant,
    id,
    tag: tagOf(variant, id),
    speaker: speakerOfBurst(variant, id),
    startMs: span.startMs,
    endMs: span.endMs,
  }));
}

const SINE = Float64Array.from({ length: FRAME }, (_, i) => Math.sin((2 * Math.PI * i) / FRAME));
const audioCache = new Map<string, JourneyAudio>();

// Bursts of a tone, each at its own frequency (the decoder tells them apart by it), spoken in words of 250 to 800 ms at
// levels from 0.25 to 1 of the top, with gaps of 60 to 180 ms between them in which the tone is 25 times quieter. The
// phrase finder takes its room level from the quiet part of the last 10 s, so with a flat level it never sees a burst
// that it starts in the middle of rise above the noise and loses the rest of it, which real speech does not do. Pauses
// between bursts are room noise.
export function journeyAudio(options: { variant?: Variant; layout?: JourneyLayout } = {}) {
  const variant = options.variant ?? 0;
  const layout = options.layout ?? 'spaced';
  const key = `${variant}/${layout}`;
  const cached = audioCache.get(key);
  if (cached) return cached;
  const total = JOURNEY_MS * SAMPLES_PER_MS;
  const samples = new Int16Array(total);
  let state = 12345 + variant;
  for (let i = 0; i < total; i++) {
    state = (state * 1664525 + 1013904223) >>> 0;
    samples[i] = toInt16(((state / 0x100000000) * 2 - 1) * ROOM_LEVEL);
  }
  const bursts = layoutBursts(variant, layout, JOURNEY_MS);
  const next = random(variant + 31);
  const SHAPE = 320;
  for (const burst of bursts) {
    const bin = binOf(burst.variant, burst.id);
    const first = burst.startMs * SAMPLES_PER_MS;
    const last = burst.endMs * SAMPLES_PER_MS;
    const frames = Math.ceil((last - first) / SHAPE) + 2;
    const levels = new Float64Array(frames);
    for (let at = 0; at < frames;) {
      const word = 13 + ((next() * 28) | 0);
      const level = 0.25 + 0.75 * next();
      for (let f = 0; f < word && at < frames; f++) levels[at++] = level;
      const gap = 3 + ((next() * 7) | 0);
      for (let f = 0; f < gap && at < frames; f++) levels[at++] = 0.04;
    }
    for (let i = first; i < last; i++) {
      const position = (i - first) / SHAPE;
      const low = position | 0;
      const level = levels[low]! + (levels[low + 1]! - levels[low]!) * (position - low);
      state = (state * 1664525 + 1013904223) >>> 0;
      const noise = ((state / 0x100000000) * 2 - 1) * 0.08;
      const value = 0.8 * level * (SINE[(i * bin) % FRAME]! + noise);
      samples[i] = toInt16(value > 1 ? 1 : value < -1 ? -1 : value);
    }
  }
  const audio: JourneyAudio = { variant, layout, totalMs: JOURNEY_MS, bursts, samples };
  audioCache.set(key, audio);
  return audio;
}

// What `heardBursts` reads back from the lines.
export interface HeardBurst {
  tag: string;
  // Milliseconds of this burst the decoder heard, over all the lines.
  heardMs: number;
  // The speaker of each line that holds a piece of it.
  speakers: (number | null)[];
  lines: number;
}

// The bursts a transcript holds, with how much of each the decoder heard. A burst cut in two phrases appears in two lines
// with the milliseconds of each; summed they are its length, and more than that means some of it was decoded twice.
export function heardBursts(
  segments: readonly Pick<Segment, 'text' | 'speaker'>[],
): Map<string, HeardBurst> {
  const heard = new Map<string, HeardBurst>();
  for (const segment of segments) {
    for (const [, tag, ms] of segment.text.matchAll(/([ab]\d+):(\d+)/g)) {
      const entry = heard.get(tag!) ?? { tag: tag!, heardMs: 0, speakers: [], lines: 0 };
      entry.heardMs += Number(ms);
      entry.speakers.push(segment.speaker ?? null);
      entry.lines++;
      heard.set(tag!, entry);
    }
  }
  return heard;
}

// A sample of the audio at a position of the m4a, which is the recording's own clock. The copy runs `leadMs` ahead of it, so
// its sample n holds what the m4a holds at n / 16 - leadMs. Outside the audio there is room noise.
function sampleAt(audio: JourneyAudio, index: number): number {
  return index >= 0 && index < audio.samples.length
    ? audio.samples[index]!
    : toInt16(roomNoise(index));
}

function floatsFrom(audio: JourneyAudio, fromMs: number, toMs: number, leadMs: number) {
  const first = Math.round(fromMs * SAMPLES_PER_MS);
  const count = Math.max(0, Math.round(toMs * SAMPLES_PER_MS) - first);
  const lead = Math.round(leadMs * SAMPLES_PER_MS);
  const out = new Float32Array(count);
  for (let i = 0; i < count; i++) out[i] = sampleAt(audio, first + i - lead) / 32768;
  return out;
}

function copyBytes(audio: JourneyAudio, leadMs: number, from: number, to: number): Uint8Array {
  const out = new Uint8Array(Math.max(0, to - from));
  const lead = Math.round(leadMs * SAMPLES_PER_MS);
  const firstSample = Math.max(0, Math.floor((from - WAV_HEADER_BYTES) / 2));
  const lastSample = Math.ceil((to - WAV_HEADER_BYTES) / 2);
  for (let s = firstSample; s < lastSample; s++) {
    const value = sampleAt(audio, s - lead);
    const low = WAV_HEADER_BYTES + 2 * s;
    if (low >= from && low < to) out[low - from] = value & 0xff;
    if (low + 1 >= from && low + 1 < to) out[low + 1 - from] = (value >> 8) & 0xff;
  }
  return out;
}

// ---- Reading tones --------------------------------------------------------------------------------------------------

const BINS = FRAME / 2;
const twiddle = Array.from({ length: BINS }, (_, k) => ({
  cos: Math.cos((-2 * Math.PI * k) / FRAME),
  sin: Math.sin((-2 * Math.PI * k) / FRAME),
}));
const reversed = Array.from({ length: FRAME }, (_, i) => {
  let out = 0;
  for (let bit = 0; bit < Math.log2(FRAME); bit++)
    out |= ((i >> bit) & 1) << (Math.log2(FRAME) - 1 - bit);
  return out;
});

// Which burst's tone fills a frame of 256 samples, as variant * MAX_BURSTS + id, or -1. A tone that fills at least half
// of the frame's energy counts, so the level of the audio does not matter.
function toneOf(samples: Float32Array, at: number): number {
  const re = new Float64Array(FRAME);
  const im = new Float64Array(FRAME);
  for (let i = 0; i < FRAME; i++) re[reversed[i]!] = samples[at + i]!;
  for (let size = 2; size <= FRAME; size *= 2) {
    const half = size / 2;
    const step = FRAME / size;
    for (let start = 0; start < FRAME; start += size) {
      for (let k = 0; k < half; k++) {
        const w = twiddle[k * step]!;
        const a = start + k;
        const b = a + half;
        const tr = re[b]! * w.cos - im[b]! * w.sin;
        const ti = re[b]! * w.sin + im[b]! * w.cos;
        re[b] = re[a]! - tr;
        im[b] = im[a]! - ti;
        re[a] = re[a]! + tr;
        im[a] = im[a]! + ti;
      }
    }
  }
  let total = 0;
  let top = 0;
  let topBin = -1;
  for (let k = 1; k < BINS; k++) {
    const power = re[k]! * re[k]! + im[k]! * im[k]!;
    total += power;
    if (k >= FIRST_BIN && power > top) {
      top = power;
      topBin = k;
    }
  }
  if (topBin < 0 || total === 0) return -1;
  const around = (k: number) => (k >= 1 && k < BINS ? re[k]! * re[k]! + im[k]! * im[k]! : 0);
  const share = (top + around(topBin - 1) + around(topBin + 1)) / total;
  if (share < 0.5) return -1;
  const id = (topBin - FIRST_BIN) >> 1;
  return id < MAX_BURSTS ? ((topBin - FIRST_BIN) & 1) * MAX_BURSTS + id : -1;
}

const tagOfTone = (tone: number) => tagOf(tone >= MAX_BURSTS ? 1 : 0, tone % MAX_BURSTS);

// ---- The scripted engines --------------------------------------------------------------------------------------------

export type EngineKind = 'diarize' | 'decode';

export interface EngineCall {
  // 1 for the first call of either engine.
  n: number;
  kind: EngineKind;
  // The turn it ran under: null when it ran outside any turn, as the two engines do when a test calls them directly.
  who: TurnHolder | null;
  // 'recording' while the recorder was not idle when the call began, 'afterStop' after.
  phase: 'recording' | 'afterStop';
  // The audio the call got, in seconds.
  seconds: number;
  // A speaker window: its index and its place in the recording.
  index?: number;
  startMs?: number;
  endMs?: number;
  // What a decode wrote.
  text?: string;
  // Positions in the order everything started and ended, not times: one counter for both engines, so two calls overlap
  // when their intervals do.
  startedAt: number;
  endedAt: number | null;
}

export interface EngineHold {
  // Resolves once a call is held.
  entered: Promise<void>;
  release(): void;
}

export interface EngineLog {
  readonly calls: readonly EngineCall[];
  // The most calls of both engines that were running at once.
  readonly maxConcurrent: number;
  secondsOf(kind: EngineKind, filter?: Partial<Pick<EngineCall, 'who' | 'phase'>>): number;
  // Pairs of calls whose intervals overlap.
  overlaps(): [EngineCall, EngineCall][];
  // The next call of this kind waits after it began, until release(). Holds queue in order.
  hold(kind: EngineKind): EngineHold;
  // The engines with no turn and no life: for a test that runs them on its own.
  readonly diarizer: Diarizer;
  readonly decoder: Decoder;
}

interface Life {
  alive: boolean;
}

interface EngineContext {
  who(): TurnHolder | null;
  recording(): boolean;
}

const forever = () => new Promise<never>(() => undefined);

function abortError(): Error {
  const error = new Error('Aborted');
  error.name = 'AbortError';
  return error;
}

const voice = (axis: number, wobble: number): number[] => {
  const v = [0, 0, 0, 0].map((_, i) => (i === axis ? 1 : 0.02 * (i + 1) * wobble));
  const n = Math.hypot(...v);
  return v.map((x) => Math.round((x / n) * 1e4) / 1e4);
};

// A frame is 32 ms; a run of the same tone is a turn.
const FRAME_MS = FRAME / SAMPLES_PER_MS;

function createEngineLog(context: EngineContext) {
  const calls: EngineCall[] = [];
  const holds: { kind: EngineKind; entered(): void; gate: Promise<void> }[] = [];
  let tick = 0;
  let running = 0;
  let maxConcurrent = 0;

  const begin = async (kind: EngineKind, life: Life, extra: Partial<EngineCall> = {}) => {
    const call: EngineCall = {
      n: calls.length + 1,
      kind,
      who: context.who(),
      phase: context.recording() ? 'recording' : 'afterStop',
      seconds: 0,
      startedAt: ++tick,
      endedAt: null,
      ...extra,
    };
    calls.push(call);
    running++;
    maxConcurrent = Math.max(maxConcurrent, running);
    const at = holds.findIndex((held) => held.kind === kind);
    if (at >= 0) {
      const [held] = holds.splice(at, 1);
      held!.entered();
      await held!.gate;
    }
    if (!life.alive) await forever();
    return call;
  };
  const end = (call: EngineCall) => {
    call.endedAt = ++tick;
    running--;
  };

  const diarizerFor = (life: Life): Diarizer => ({
    available: async () => true,
    async diarizeWindow(window: WindowAudio, _options, onProgress, signal) {
      const call = await begin('diarize', life, {
        index: window.index,
        startMs: window.startMs,
        endMs: window.endMs,
      });
      if (signal.aborted) {
        end(call);
        throw abortError();
      }
      const turns: { startMs: number; endMs: number; tone: number; speaker: number }[] = [];
      let carried = new Float32Array(0);
      let carriedFrom = window.startMs;
      for await (const chunk of window.chunks) {
        if (signal.aborted) {
          end(call);
          throw abortError();
        }
        call.seconds += chunk.samples.length / (SAMPLES_PER_MS * 1000);
        const all = new Float32Array(carried.length + chunk.samples.length);
        all.set(carried);
        all.set(chunk.samples, carried.length);
        if (carried.length === 0) carriedFrom = chunk.startMs;
        let at = 0;
        for (; at + FRAME <= all.length; at += FRAME) {
          const tone = toneOf(all, at);
          if (tone < 0) continue;
          const startMs = carriedFrom + at / SAMPLES_PER_MS;
          const last = turns[turns.length - 1];
          if (last && last.tone === tone && last.endMs === startMs) last.endMs = startMs + FRAME_MS;
          else
            turns.push({
              startMs,
              endMs: startMs + FRAME_MS,
              tone,
              speaker: speakerOfBurst(tone >= MAX_BURSTS ? 1 : 0, tone % MAX_BURSTS),
            });
        }
        carried = all.slice(at);
        carriedFrom += at / SAMPLES_PER_MS;
      }
      const speakers = [...new Set(turns.map((turn) => turn.speaker))];
      const rotate = (speaker: number) => (speaker + window.index) % 3;
      const result: WindowResult = {
        index: window.index,
        startMs: window.startMs,
        endMs: window.endMs,
        turns: turns.map((turn) => ({
          startMs: turn.startMs,
          endMs: turn.endMs,
          local: rotate(turn.speaker),
        })),
        speakers: speakers.map((speaker) => {
          const own = turns.filter((turn) => turn.speaker === speaker);
          const longest = Math.max(...own.map((turn) => turn.endMs - turn.startMs));
          return {
            local: rotate(speaker),
            centroid: longest >= 1000 ? voice(speaker, 1 + window.index * 0.1) : null,
            speechMs: own.reduce((sum, turn) => sum + (turn.endMs - turn.startMs), 0),
          };
        }),
      };
      onProgress(1);
      end(call);
      return result;
    },
  });

  const decoderFor = (life: Life): Decoder => ({
    modelId: MODEL_ID,
    hotwords: false,
    async decode(samples) {
      const call = await begin('decode', life, {
        seconds: samples.length / (SAMPLES_PER_MS * 1000),
      });
      const heard = new Map<string, number>();
      for (let at = 0; at + FRAME <= samples.length; at += FRAME) {
        const tone = toneOf(samples, at);
        if (tone >= 0) heard.set(tagOfTone(tone), (heard.get(tagOfTone(tone)) ?? 0) + FRAME_MS);
      }
      // "ms" gives a lone burst two letters, so Parakeet's retry of an empty result leaves it alone.
      const text = [...heard].map(([tag, ms]) => `${tag}:${ms}ms`).join(' ');
      call.text = text;
      end(call);
      return { text, language: '', ms: Math.max(1, Math.round(call.seconds * 10)) };
    },
    release: async () => undefined,
  });

  const open: Life = { alive: true };
  const log: EngineLog = {
    calls,
    get maxConcurrent() {
      return maxConcurrent;
    },
    secondsOf: (kind, filter = {}) =>
      calls
        .filter(
          (call) =>
            call.kind === kind &&
            (filter.who === undefined || call.who === filter.who) &&
            (filter.phase === undefined || call.phase === filter.phase),
        )
        .reduce((sum, call) => sum + call.seconds, 0),
    overlaps() {
      const pairs: [EngineCall, EngineCall][] = [];
      for (const [i, a] of calls.entries())
        for (const b of calls.slice(i + 1))
          if (b.startedAt < (a.endedAt ?? Infinity) && a.startedAt < (b.endedAt ?? Infinity))
            pairs.push([a, b]);
      return pairs;
    },
    hold(kind) {
      let entered: () => void = () => undefined;
      let release: () => void = () => undefined;
      const reached = new Promise<void>((resolve) => (entered = resolve));
      const gate = new Promise<void>((resolve) => (release = resolve));
      holds.push({ kind, entered, gate });
      return { entered: reached, release };
    },
    diarizer: diarizerFor(open),
    decoder: decoderFor(open),
  };
  return { log, diarizerFor, decoderFor };
}

// ---- The app ---------------------------------------------------------------------------------------------------------

// Wraps a store or native module of one app generation: once the generation is dead, a call that has not started never
// does, and one that has never answers, as the calls of a process that was killed do. `sync` names what answers at once.
function mortal<T extends object>(life: Life, target: T, sync: readonly string[] = []): T {
  return new Proxy(target, {
    get(object, key) {
      const value = Reflect.get(object, key, object);
      if (typeof value !== 'function' || sync.includes(String(key))) return value;
      return (...args: unknown[]) => {
        if (!life.alive) return forever();
        const result = (value as (...a: unknown[]) => unknown).apply(object, args);
        if (!(result instanceof Promise)) return result;
        return result.then(
          (answer) => (life.alive ? answer : forever()),
          (error: unknown) => (life.alive ? Promise.reject(error) : forever()),
        );
      };
    },
  });
}

const flush = async () => {
  for (let i = 0; i < 3; i++) await new Promise<void>((resolve) => setImmediate(resolve));
};

export interface App {
  readonly pipeline: HostedPipeline;
  readonly mic: MicSource;
  readonly headStarts: HeadStartRunner;
  // Held by the jobs as 'live' and by the stages as 'pipeline'.
  readonly turn: EngineTurn;
}

export interface JourneyOptions {
  // The Start while recording switch. Default off.
  switchOn?: boolean;
  platform?: 'android' | 'ios';
  // How far the copy runs ahead of the m4a, in ms: the copy's sample n holds what the m4a holds at n / 16 - copyLeadMs.
  // 0, 300 or -300 in the tests. Can be changed later with setCopyLeadMs.
  copyLeadMs?: number;
  // The audio of the first recording.
  audio?: { variant?: Variant; layout?: JourneyLayout };
}

export interface Journey {
  readonly card: FakeLockCard;
  readonly repo: RecordingsRepo;
  readonly headStartStore: HeadStartStore;
  readonly windows: SpeakerWindowStore;
  readonly api: FakeRecordingsApi;
  readonly engines: EngineLog;
  readonly power: FakePowerPolicy;
  readonly thermal: FakeThermal;
  readonly models: ModelStore;
  readonly settings: HeadStartSettings;
  readonly lockedSync: LockedSyncSettings;
  // The audio files that exist: the m4a of each stopped recording. Delete one to lose it.
  readonly files: Set<string>;
  // The app now running. A kill ends it and restart() builds the next on the same stores.
  readonly app: App;

  // Turns the switch on or off and lets the rules tell native.
  setSwitch(on: boolean): Promise<void>;
  // The app state the rules see. The pipeline is gated off in the background as PipelineHost does, without the locked sync
  // windows, which are not modelled here.
  setAppState(state: 'active' | 'inactive' | 'background'): void;
  setCopyLeadMs(ms: number): void;
  // The audio of the next recording to start.
  useAudio(audio: { variant?: Variant; layout?: JourneyLayout }): void;

  // Starts a recording from the app, or from the lock screen. Gives the native id.
  startRecording(options?: { fromLockScreen?: boolean }): Promise<string>;
  // Adds recorded time, with no wait: onLiveAudio comes at each full 30 s, and jobs run beside it.
  advance(ms: number): void;
  // Records for `ms`, starting one if none is running: in steps of 30 s, each waiting until the head start has done what
  // it can. Without a hold the head start has finished its work for the time recorded when this returns.
  record(ms: number): Promise<void>;
  // Stop in the app: the native stop, then the row saved. Gives the row. Call settle() to let the stages run.
  stopInApp(): Promise<LocalRecording>;
  // Stop on the lock card: the same path as a stop pressed there. Gives the row.
  stopFromCard(): Promise<LocalRecording>;
  // A Stop in native's order (card.stopLikeNative): the stop hidden while the copy's end is told, `drifted` if asked, then
  // onStopped. Waits like stopFromCard() and gives the row.
  stopLikeNative(options?: { drifted?: boolean }): Promise<LocalRecording>;
  // Waits until the recorder's stops are saved and the pipeline is idle.
  settle(): Promise<void>;

  // The process dies: native goes idle with its copy left behind, and nothing of this app answers again. Stores, files and
  // the copy stay. Call restart() for the next.
  kill(): void;
  // Only the app dies. The recording goes on in native, nobody hears its events, and a stop pressed now is a pending stop
  // that no runtime has seen.
  killJs(): void;
  // Builds the app again on the same stores, starts the head start, returns the rows a stage left half done to their
  // stage and drains the pending stops, as the app does when it opens.
  // `drain: false` leaves the pending stops and leftover copies for the test to drain with app.mic.drain().
  restart(options?: { drain?: boolean }): Promise<App>;
  // killJs(), then the native stop. Gives the pending stop. restart() finds it.
  stopBehindTheAppsBack(): Promise<PendingStop>;
  // Runs `then` right after the repo stored this many more lines (a kill, for one).
  afterStoredLines(count: number, then: () => void | Promise<void>): void;

  // The row of a recording by native id, its lines, and what the lines hold of each burst.
  rowOf(nativeId: string): Promise<LocalRecording | undefined>;
  transcriptOf(nativeId: string): Promise<Segment[]>;
  heardOf(nativeId: string): Promise<Map<string, HeardBurst>>;
  // The audio a recording was made with.
  audioOf(nativeId: string): JourneyAudio;
  audioUri(nativeId: string, extension?: 'm4a' | 'wav'): string;
  // Deletes the m4a: a decode of it fails from now on.
  deleteAudio(nativeId: string): void;
  // Saves a head start record as the runner would have, for a test that needs one in a state a run never leaves.
  seedHeadStart(headStart: Partial<HeadStart> & { recordingId: string }): Promise<HeadStart>;
}

const recordingUri = (id: string, extension: string) =>
  `file:///documents/recordings/${id}.${extension}`;
const idOfUri = (uri: string) => /\/([^/]+)\.(?:m4a|wav)$/.exec(uri)?.[1];
const liveIdOfUri = (uri: string) => /\/live\/([^/]+)\.wav$/.exec(uri)?.[1];

export async function createJourney(options: JourneyOptions = {}): Promise<Journey> {
  const platform = options.platform ?? 'android';
  let copyLeadMs = options.copyLeadMs ?? 0;
  let nextAudio = options.audio ?? {};
  let appState: string = 'active';
  const appStateListeners = new Set<(state: string) => void>();
  const env: HostEnv = {
    platform,
    appState: () => appState,
    onAppState(listener) {
      appStateListeners.add(listener);
      return () => void appStateListeners.delete(listener);
    },
    onNetwork: () => () => undefined,
    now: () => 0,
  };

  const card = createFakeLockCard();
  const repo = createMemoryRepo({ now: () => NOW });
  const headStartStore = createMemoryHeadStartStore();
  const windows = createMemoryWindowStore();
  const api = createFakeRecordingsApi();
  const models = createFakeModelStore();
  await models.select(MODEL_ID);
  const speakerModels = createFakeModelStore();
  const power = createFakePowerPolicy();
  const thermal = createFakeThermal();
  const settings = createFakeHeadStartSettings(
    { whileRecording: options.switchOn ?? false },
    platform,
  );
  const lockedSync = createFakeLockedSyncSettings();
  const files = new Set<string>();

  const recordings = new Map<string, { audio: JourneyAudio; elapsedMs: number }>();
  const copyGone = new Set<string>();
  const infoOf = (id: string) =>
    recordings.get(id) ?? { audio: journeyAudio(), elapsedMs: JOURNEY_MS };

  const holder: { who: TurnHolder | null } = { who: null };
  const { log, diarizerFor, decoderFor } = createEngineLog({
    who: () => holder.who,
    recording: () => card.getStatus().phase !== 'idle',
  });

  // What the native recorder does besides what the fake models: the m4a exists after a stop, the copy's file is gone once
  // it is removed or discarded, and the length of what was recorded is known.
  const watchCard = () => {
    card.addListener('onStopped', (stop) => void files.add(stop.fileUri));
    card.addListener('onStatus', (status) => {
      if (status.phase === 'idle' || !status.id || recordings.has(status.id)) return;
      recordings.set(status.id, {
        audio: journeyAudio(nextAudio),
        elapsedMs: status.elapsedMs,
      });
    });
  };
  watchCard();
  const original = {
    advance: card.advance,
    removeLiveCopy: card.removeLiveCopy,
    discard: card.discard,
    endLiveCopy: card.endLiveCopy,
    recoverLiveCopy: card.recoverLiveCopy,
  };
  card.advance = (ms) => {
    original.advance(ms);
    const { id, elapsedMs } = card.getStatus();
    if (id) infoOf(id).elapsedMs = elapsedMs;
  };
  card.removeLiveCopy = async (id) => {
    await original.removeLiveCopy(id);
    if (card.getLiveAudio()?.id !== id) copyGone.add(id);
  };
  card.discard = async () => {
    const { id } = card.getStatus();
    await original.discard();
    if (id) copyGone.add(id);
  };
  card.endLiveCopy = (reason) => {
    const id = card.getLiveAudio()?.id;
    original.endLiveCopy(reason);
    if (id) copyGone.add(id);
  };
  card.recoverLiveCopy = async (id) => {
    await original.recoverLiveCopy(id);
    if (card.movedFiles.has(recordingUri(id, 'wav'))) copyGone.add(id);
  };

  // A native copy reports what it has written, in whole 30 s, never the recorded time. The fake reports the recorded time,
  // which is right for a copy that is level with or ahead of the m4a; for one that runs behind (a negative lead) the
  // report is the copy's own length rounded down to 30 s, and a step the copy has not made yet is not reported.
  const STEP_MS = 30_000;
  const lastReported = new Map<string, number>();
  const honest = <T extends { id: string; readyMs: number }>(audio: T): T => {
    if (copyLeadMs >= 0) return audio;
    const readyMs = Math.floor(Math.max(0, audio.readyMs + copyLeadMs) / STEP_MS) * STEP_MS;
    return { ...audio, readyMs };
  };
  const addListener = card.addListener.bind(card) as (event: string, listener: unknown) => unknown;
  const getLiveAudio = card.getLiveAudio.bind(card);
  Object.assign(card, {
    addListener: (event: string, listener: (audio: { id: string; readyMs: number }) => void) =>
      event === 'onLiveAudio'
        ? addListener(event, (audio: { id: string; readyMs: number }) => {
            const told = honest(audio);
            if (copyLeadMs < 0 && told.readyMs <= (lastReported.get(told.id) ?? 0)) return;
            lastReported.set(told.id, told.readyMs);
            listener(told);
          })
        : addListener(event, listener),
    getLiveAudio: () => {
      const audio = getLiveAudio();
      return audio && honest(audio);
    },
  });
  const stopLikeNative = card.stopLikeNative.bind(card);
  card.stopLikeNative = (stopOptions) => {
    const { id } = card.getStatus();
    const stop = stopLikeNative(stopOptions);
    if (stopOptions?.drifted && id) copyGone.add(id);
    return stop;
  };

  // The copy file, as File.open(mode) gives it: what is written so far, readable from any offset.
  mockFiles.open = (uri) => {
    const id = liveIdOfUri(uri);
    if (!id || copyGone.has(id) || !recordings.has(id)) throw new Error(`No file at ${uri}`);
    const handle: MockHandle = {
      offset: 0,
      async readBytes(length) {
        const info = infoOf(id);
        const written =
          WAV_HEADER_BYTES + Math.max(0, info.elapsedMs + copyLeadMs) * 2 * SAMPLES_PER_MS;
        const to = Math.min(handle.offset + length, written);
        if (to <= handle.offset) return new Uint8Array(0);
        const bytes = copyBytes(info.audio, copyLeadMs, handle.offset, to);
        handle.offset = to;
        return bytes;
      },
      close: () => undefined,
    };
    return handle;
  };

  // What the audio decoder reads: the m4a on the recording's own clock, the recovered wav on the copy's.
  const decoder: AudioDecoder = {
    decode: async function* (uri, { fromMs, signal }) {
      const id = idOfUri(uri);
      const isWav = uri.endsWith('.wav');
      if (!id || !(isWav ? card.movedFiles.has(uri) : files.has(uri)))
        throw new Error(`The audio file ${uri} is missing`);
      const { audio, elapsedMs } = infoOf(id);
      for (
        let at = Math.max(0, Math.round(fromMs));
        at < elapsedMs && !signal.aborted;
        at += CHUNK_MS
      ) {
        yield {
          startMs: at,
          samples: floatsFrom(
            audio,
            at,
            Math.min(elapsedMs, at + CHUNK_MS),
            isWav ? copyLeadMs : 0,
          ),
        };
      }
    },
  };

  const lineHooks: { left: number; then: () => void | Promise<void> }[] = [];
  const hookedRepo: RecordingsRepo = {
    ...repo,
    async appendSegments(id, segments) {
      await repo.appendSegments(id, segments);
      for (const hook of lineHooks.splice(0)) {
        hook.left -= segments.length;
        if (hook.left > 0) lineHooks.push(hook);
        else await hook.then();
      }
    },
  };

  let life: Life = { alive: true };
  const subscriptions: { remove(): void }[] = [];
  let app: App;

  const build = (): App => {
    const mine = life;
    const guardedCard = {
      ...mortal(mine, card as LockCardNative, ['getStatus', 'getLiveAudio', 'addListener']),
      addListener(event: 'onStatus', listener: never) {
        const subscription = card.addListener(event, listener);
        subscriptions.push(subscription);
        return subscription;
      },
    } as LockCardNative;
    const guardedRepo = mortal(mine, hookedRepo, ['subscribe']);
    const guardedStore = mortal(mine, headStartStore);
    const guardedWindows = mortal(mine, windows);
    const turn: EngineTurn = (() => {
      const base = createEngineTurn();
      return {
        run: (who, signal, work) =>
          base.run(who, signal, async () => {
            holder.who = who;
            try {
              return await work();
            } finally {
              holder.who = null;
            }
          }),
      };
    })();
    const diarizer = diarizerFor(mine);
    const scripted = decoderFor(mine);
    mockSherpa.decoder = scripted;
    const speakerEngine: SpeakerEngine = {
      diarizer,
      embedder: () => ({ available: async () => true, embed: async () => new Float32Array(4) }),
    };
    const speakerSettings = {
      ...createFakeSpeakerSettings({ onPhone: true }),
      ready: Promise.resolve(),
    };
    const vocabularyStore = createFakeVocabularyStore();
    const rules = createHeadStartRules({
      lockCard: guardedCard,
      settings,
      lockedSyncSettings: { ...lockedSync, ready: Promise.resolve() },
      models,
      power,
      thermal,
      ramBytes: 8_000_000_000,
      serverWillTranscribe: async () => false,
      onServerChoice: () => () => undefined,
    });
    const headStarts = createHeadStarts({
      lockCard: guardedCard,
      repo: guardedRepo,
      rules,
      jobs: createLiveJobs({ speakerEngine, turn, models, speakerModels, vocabularyStore }),
      store: guardedStore,
      models,
      speakerModels,
      speakerSettings,
      languages: () => mic.languages(),
    });
    const transcriber = turnedTranscriber(createTranscriber(vocabularyStore), turn, 'pipeline');
    const stages = [
      createDiarizeStage({
        repo: guardedRepo,
        decoder,
        engine: { ...speakerEngine, diarizer: turnedDiarizer(diarizer, turn, 'pipeline') },
        windows: guardedWindows,
        speakerModels,
        speakerSettings,
        power,
        thermal,
        voicePrints: createFakeVoicePrintStore(null),
        headStarts,
      }),
      createTranscribeStage({
        transcriber,
        decoder,
        models,
        power,
        thermal,
        headStarts,
        windows: guardedWindows,
      }),
      createUploadStage({
        api,
        settings: createFakeUploadSettings(),
        phoneName: 'Pixel 9',
        networkAllowed: async () => true,
        sleep: async () => undefined,
        random: () => 1,
        removeFile: async () => undefined,
        windows: guardedWindows,
        now: () => NOW,
      }),
    ];
    const pipeline = createPipeline({ repo: guardedRepo, stages });
    const mic = createNativeMicSource(guardedCard, {
      repo: guardedRepo,
      pipeline,
      headStarts,
      micPermission: {
        get: async () => ({ granted: true, canAskAgain: true }),
        request: async () => ({ granted: true, canAskAgain: true }),
      },
      fileExists: async (uri) => files.has(uri) || card.movedFiles.has(uri),
      defaultSpans: defaultSpansOf(models),
    });
    headStarts.start(env);
    // What PipelineHost does besides gating on the app state: a change of power or heat kicks the pipeline.
    pipeline.setActive(appState !== 'background');
    subscriptions.push(
      { remove: power.subscribe(() => pipeline.kick()) },
      { remove: thermal.subscribe(() => pipeline.kick()) },
    );
    return { pipeline, mic, headStarts, turn };
  };
  app = build();

  const noSignal = () => new AbortController().signal;
  // The app saves a stop that native reported by itself (onStopped drains); the kit only waits for the row, it does not
  // drain for the app.
  const savedRow = async (nativeId: string) => {
    let row = await rowOf(nativeId);
    for (let i = 0; i < 50 && !row; i++) {
      await flush();
      row = await rowOf(nativeId);
    }
    if (!row) throw new Error(`Recording ${nativeId} was not saved`);
    return row;
  };
  const rowOf = async (nativeId: string) =>
    (await repo.list()).find((row) => row.externalId === nativeId);

  const killJs = () => {
    life.alive = false;
    subscriptions.splice(0).forEach((subscription) => subscription.remove());
  };

  const journey: Journey = {
    card,
    repo,
    headStartStore,
    windows,
    api,
    engines: log,
    power,
    thermal,
    models,
    settings,
    lockedSync,
    files,
    get app() {
      return app;
    },
    async setSwitch(on) {
      await settings.set({ whileRecording: on });
      await flush();
    },
    setAppState(state) {
      appState = state;
      app.pipeline.setActive(state !== 'background');
      if (state === 'active') app.pipeline.kick();
      appStateListeners.forEach((listener) => listener(state));
    },
    setCopyLeadMs(ms) {
      copyLeadMs = ms;
    },
    useAudio(audio) {
      nextAudio = audio;
    },
    async startRecording(startOptions = {}) {
      if (startOptions.fromLockScreen) await card.startFromLockScreen();
      else await app.mic.start();
      await flush();
      return card.getStatus().id!;
    },
    advance: (ms) => card.advance(ms),
    async record(ms) {
      if (card.getStatus().phase === 'idle') await journey.startRecording();
      const id = card.getStatus().id!;
      for (let left = ms; left > 0;) {
        const step = Math.min(CHUNK_MS, left);
        left -= step;
        card.advance(step);
        await flush();
        await app.headStarts.finish(id, noSignal());
      }
    },
    async stopInApp() {
      return app.mic.stop();
    },
    async stopFromCard() {
      const { id } = card.getStatus();
      card.emitStoppedFromCard();
      return savedRow(id!);
    },
    async stopLikeNative(stopOptions) {
      const { id } = card.getStatus();
      card.stopLikeNative(stopOptions);
      return savedRow(id!);
    },
    async settle() {
      for (let i = 0; i < 3; i++) {
        await flush();
        await app.pipeline.idle();
        await flush();
      }
    },
    kill() {
      killJs();
      card.kill();
      watchCard();
    },
    killJs,
    async restart({ drain = true } = {}) {
      life = { alive: true };
      app = build();
      await flush();
      await app.pipeline.resume();
      if (drain) await app.mic.drain();
      return app;
    },
    async stopBehindTheAppsBack() {
      killJs();
      return card.stop();
    },
    afterStoredLines(count, then) {
      lineHooks.push({ left: count, then });
    },
    rowOf,
    async transcriptOf(nativeId) {
      const row = await rowOf(nativeId);
      return row ? repo.segments(row.id) : [];
    },
    async heardOf(nativeId) {
      return heardBursts(await journey.transcriptOf(nativeId));
    },
    audioOf: (nativeId) => infoOf(nativeId).audio,
    audioUri: (nativeId, extension = 'm4a') => recordingUri(nativeId, extension),
    deleteAudio(nativeId) {
      files.delete(recordingUri(nativeId, 'm4a'));
    },
    async seedHeadStart(partial) {
      const headStart: HeadStart = {
        version: 1,
        cut: 'turns',
        windows: [],
        modelId: MODEL_ID,
        pieces: [],
        coveredToMs: 0,
        decodeMs: 0,
        vocabularyHints: false,
        ...partial,
      };
      await headStartStore.save(headStart);
      return headStart;
    },
  };
  await flush();
  return journey;
}

// The samples of a span of a recording's audio as the m4a decodes it, or as the copy holds it with a lead.
export const audioSlice = floatsFrom;
