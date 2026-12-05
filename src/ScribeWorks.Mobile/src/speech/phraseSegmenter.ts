// Ported from SlideWorks' phraseSegmenter.ts, for audio that is already decoded rather than live: no growing partial
// phrases, a 15 s cap, and a cut at the quietest point in the last 2 s of a phrase that reaches the cap.
//
// An energy voice detector in JS that cuts 16 kHz mono audio into phrases. It tracks an adaptive noise floor and uses
// two thresholds (hysteresis): speech starts when a few frames in a row rise well above the floor, and counts as silent
// only when a frame drops under a lower line. A pause of TRAILING_SILENCE_FRAMES ends the phrase. A phrase that reaches
// MAX_PHRASE_SAMPLES is cut at its quietest moment in the last SPLIT_WINDOW_FRAMES (between words, not mid-word), and
// the audio after the cut carries straight on as the next phrase, so nothing is lost or repeated. The floor learns only
// from quiet frames: it is frozen while a loud run is pending and during a phrase. The one way back from a false
// trigger (steady noise) is the recovery path: a phrase whose level has stayed almost constant for RECOVER_FRAMES is
// not speech, so the floor is re-learned from it and the phrase ends. The clock is the audio itself (sample counts).
import type { Phrase } from './types';

export const TARGET_RATE = 16000;
export const FRAME_SAMPLES = 320; // 20 ms
export const START_FRAMES = 3;
export const PREROLL_FRAMES = 10;
export const TRAILING_SILENCE_FRAMES = 15; // 300 ms
export const MAX_PHRASE_SAMPLES = 15 * TARGET_RATE;
export const SPLIT_WINDOW_FRAMES = 100; // 2 s: a capped phrase ends between 13 and 15 s

const INITIAL_FLOOR = 0.004;
const START_RATIO = 3;
const STOP_RATIO = 1.6;
const MIN_START = 0.012;
const MIN_STOP = 0.007;
const FLOOR_FALL = 0.2;
const FLOOR_RISE = 0.01;
export const RECOVER_FRAMES = 150; // 3 s
const SMOOTH_FRAMES = 5; // 100 ms, so the ripple of noise itself does not count as variation
const STEADY_RATIO = 1.25; // loudest over quietest smoothed level, about 2 dB

export interface PhraseSegmenter {
  push(samples: Float32Array): void;
  // Ends an open phrase (the audio ran out).
  flush(): void;
  // For tests and diagnostics.
  readonly noiseFloor: number;
}

function rms(frame: Float32Array): number {
  let sum = 0;
  for (const x of frame) sum += x * x;
  return Math.sqrt(sum / frame.length);
}

function join(chunks: Float32Array[], length: number): Float32Array {
  const out = new Float32Array(length);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

export function createPhraseSegmenter(
  originMs: number,
  onPhrase: (phrase: Phrase) => void,
): PhraseSegmenter {
  let floor = INITIAL_FLOOR;
  const lastLevels: number[] = [];
  let held: number[] = [];
  let pending = new Float32Array(0);
  let framesSeen = 0;
  const preroll: Float32Array[] = [];
  let loudRun = 0;
  let runFrames: Float32Array[] = [];

  let inPhrase = false;
  // The phrase's frames, and each one's level (for the split).
  let chunks: Float32Array[] = [];
  let levels: number[] = [];
  let length = 0;
  let silentRun = 0;
  let phraseId = 0;
  let startedAt = 0;

  const msAt = (frameIndex: number) => originMs + (frameIndex * FRAME_SAMPLES * 1000) / TARGET_RATE;

  const emit = (endedAtMs: number) =>
    onPhrase({ id: phraseId, samples: join(chunks, length), startedAtMs: startedAt, endedAtMs });

  const end = (endFrame: number) => {
    emit(msAt(endFrame));
    inPhrase = false;
    chunks = [];
    levels = [];
    length = 0;
    silentRun = 0;
    loudRun = 0;
    runFrames = [];
    held = [];
    lastLevels.length = 0;
  };

  const add = (frame: Float32Array, level = rms(frame)) => {
    chunks.push(frame);
    levels.push(level);
    length += frame.length;
  };

  // The phrase is at the cap: end it at the quietest frame boundary in the last SPLIT_WINDOW_FRAMES (each level
  // smoothed over its neighbours, the later one on a tie), and start the next phrase with the frames after the cut.
  const split = () => {
    let cut = chunks.length;
    let quietest = Infinity;
    for (let i = Math.max(1, chunks.length - SPLIT_WINDOW_FRAMES); i < chunks.length; i++) {
      const around = levels.slice(Math.max(0, i - 2), i + 3);
      const smoothed = around.reduce((sum, x) => sum + x, 0) / around.length;
      if (smoothed <= quietest) {
        quietest = smoothed;
        cut = i;
      }
    }
    const restChunks = chunks.slice(cut);
    const restLevels = levels.slice(cut);
    chunks = chunks.slice(0, cut);
    length = chunks.reduce((n, c) => n + c.length, 0);
    const cutAt = startedAt + (length * 1000) / TARGET_RATE;
    emit(cutAt);
    phraseId++;
    startedAt = cutAt;
    chunks = [];
    levels = [];
    length = 0;
    held = [];
    restChunks.forEach((frame, i) => add(frame, restLevels[i]));
  };

  const frameIn = (frame: Float32Array) => {
    const level = rms(frame);
    framesSeen++;
    if (!inPhrase) {
      const startLine = Math.max(floor * START_RATIO, MIN_START);
      if (level > startLine) {
        loudRun++;
        runFrames.push(frame);
        if (loudRun >= START_FRAMES) {
          inPhrase = true;
          phraseId++;
          // The pre-roll is the quiet audio just before the loud run; it keeps a soft first consonant.
          const lead = preroll.slice(-PREROLL_FRAMES);
          startedAt = msAt(framesSeen - runFrames.length - lead.length);
          chunks = [];
          levels = [];
          length = 0;
          silentRun = 0;
          held = [];
          lastLevels.length = 0;
          for (const f of [...lead, ...runFrames]) add(f);
          preroll.length = 0;
          runFrames = [];
          loudRun = 0;
        }
        return;
      }
      // Not loud: the floor follows quiet audio (down fast, up slowly), and any short loud run is put back as quiet.
      floor += (level - floor) * (level < floor ? FLOOR_FALL : FLOOR_RISE);
      floor = Math.max(floor, 0.0005);
      for (const f of runFrames) preroll.push(f);
      runFrames = [];
      loudRun = 0;
      preroll.push(frame);
      if (preroll.length > PREROLL_FRAMES) preroll.splice(0, preroll.length - PREROLL_FRAMES);
      return;
    }

    add(frame, level);
    lastLevels.push(level);
    if (lastLevels.length > SMOOTH_FRAMES) lastLevels.shift();
    held.push(lastLevels.reduce((sum, x) => sum + x, 0) / lastLevels.length);
    if (held.length >= RECOVER_FRAMES) {
      const recent = held.slice(-RECOVER_FRAMES);
      const quietest = Math.min(...recent);
      if (Math.max(...recent) < quietest * STEADY_RATIO) {
        // Not speech: re-learn the floor from it and let the phrase go.
        floor = Math.max(recent.reduce((sum, x) => sum + x, 0) / recent.length, 0.0005);
        end(framesSeen);
        return;
      }
      held = recent;
    }
    silentRun = level < Math.max(floor * STOP_RATIO, MIN_STOP) ? silentRun + 1 : 0;
    if (silentRun >= TRAILING_SILENCE_FRAMES) end(framesSeen);
    else if (length >= MAX_PHRASE_SAMPLES) split();
  };

  return {
    get noiseFloor() {
      return floor;
    },
    push(samples) {
      const all = new Float32Array(pending.length + samples.length);
      all.set(pending, 0);
      all.set(samples, pending.length);
      let at = 0;
      while (all.length - at >= FRAME_SAMPLES) {
        frameIn(all.subarray(at, at + FRAME_SAMPLES));
        at += FRAME_SAMPLES;
      }
      pending = all.slice(at);
    },
    flush() {
      if (inPhrase) end(framesSeen);
      pending = new Float32Array(0);
    },
  };
}
