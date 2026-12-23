// Ported from SlideWorks' phraseSegmenter.ts, for audio that is already decoded rather than live: no growing partial
// phrases, a cap (capMs, 15 s unless the caller gives one), and a cut at the quietest point in the last 2 s of a phrase
// that reaches the cap.
//
// An energy voice detector in JS that cuts 16 kHz mono audio into phrases. The level of a frame is measured after a
// first-order high-pass, so rumble does not hide speech. The room's level is the 10th percentile of the last 10 s of
// frame levels, speech included: speech starts when a few frames in a row rise over twice that, and a frame counts as
// silent when it drops under 1.4 times it. A pause of TRAILING_SILENCE_FRAMES ends the phrase. A phrase that reaches
// the cap is cut at its quietest moment in the last SPLIT_WINDOW_FRAMES (between words, not mid-word), and
// the audio after the cut carries straight on as the next phrase, so nothing is lost or repeated.
//
// A finished phrase is held, with the silence after it, until the next one starts: if that is within MERGE_GAP_MS and
// the two with the silence between them fit the cap, they go on as one phrase. The held phrase is let go when the
// gap passes, when the cap can no longer be met, or on flush(). The cut samples are the raw audio; only the level is
// measured after the high-pass. The clock is the audio itself (sample counts).
import type { Phrase } from './types';

export const TARGET_RATE = 16000;
export const FRAME_SAMPLES = 320; // 20 ms
export const START_FRAMES = 3;
export const PREROLL_FRAMES = 10;
export const TRAILING_SILENCE_FRAMES = 15; // 300 ms
export const MAX_PHRASE_SAMPLES = 15 * TARGET_RATE;
export const SPLIT_WINDOW_FRAMES = 100; // 2 s: a capped phrase ends between 13 and 15 s

const INITIAL_FLOOR = 0.004;
const HIGH_PASS = Math.fround(0.97); // SCR-1513 D12
const ROLL_FRAMES = 500; // SCR-1513 D12: 10 s of frame levels
const ROLL_SHARE = 0.1; // SCR-1513 D12: the 10th percentile
const ROLL_START = 2; // SCR-1513 D12
const ROLL_STOP = 1.4; // SCR-1513 D12
const ROLL_MIN = 1 / 32768; // SCR-1513 D12: one 16-bit step, for digital silence
export const MERGE_GAP_MS = 1000; // SCR-1513 D13
// A phrase that starts later can begin at most this many frames before the frame being read: a pre-roll and a loud run.
const START_REACH_FRAMES = PREROLL_FRAMES + START_FRAMES;

export interface PhraseSegmenter {
  push(samples: Float32Array): void;
  // Gives the room's noise level audio from before the origin, before any push: no phrase starts in it, takes pre-roll
  // from it or has its times moved. For a run that starts in the middle of a recording, where the level is not known.
  warm(samples: Float32Array): void;
  // Ends an open phrase (the audio ran out).
  flush(): void;
  // For tests and diagnostics.
  readonly noiseFloor: number;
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

// The level of the room now: a low percentile of the last ROLL_FRAMES frame levels, kept in order.
function createRollingFloor() {
  const recent: number[] = [];
  const ordered: number[] = [];
  const indexOf = (value: number) => {
    let low = 0;
    let high = ordered.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (ordered[mid]! < value) low = mid + 1;
      else high = mid;
    }
    return low;
  };
  return {
    add(level: number): number {
      recent.push(level);
      ordered.splice(indexOf(level), 0, level);
      if (recent.length > ROLL_FRAMES) ordered.splice(indexOf(recent.shift()!), 1);
      return Math.max(ordered[Math.floor(ordered.length * ROLL_SHARE)]!, ROLL_MIN);
    },
  };
}

interface Piece {
  start: number; // first frame
  end: number; // frame after the last
  frames: Float32Array[];
}

export function createPhraseSegmenter(
  originMs: number,
  onPhrase: (phrase: Phrase) => void,
  capMs = (MAX_PHRASE_SAMPLES * 1000) / TARGET_RATE,
): PhraseSegmenter {
  const capSamples = Math.round((capMs * TARGET_RATE) / 1000);
  let floor = INITIAL_FLOOR;
  const room = createRollingFloor();
  let pending = new Float32Array(0);
  let framesSeen = 0;
  let previous: number | null = null; // the last sample of the frame before, for the high-pass
  // Frames not in a phrase: the last few (the pre-roll), and all those since the held phrase ended.
  let quiet: { frame: Float32Array; level: number }[] = [];
  let quietFrom = 0;
  let loudRun = 0;
  let preroll = 0;

  let inPhrase = false;
  // The open piece: its frames, and each one's level after the high-pass (for the split).
  let start = 0;
  let chunks: Float32Array[] = [];
  let levels: number[] = [];
  let silentRun = 0;
  let joining: Float32Array[] | null = null; // the silence between the held phrase and the open piece, when they may join

  let held: Piece | null = null;
  let phraseId = 0;

  const msAt = (frameIndex: number) => originMs + (frameIndex * FRAME_SAMPLES * 1000) / TARGET_RATE;

  const release = () => {
    if (!held) return;
    const length = held.frames.reduce((n, f) => n + f.length, 0);
    phraseId++;
    onPhrase({
      id: phraseId,
      samples: join(held.frames, length),
      startedAtMs: msAt(held.start),
      endedAtMs: msAt(held.end),
    });
    held = null;
    joining = null;
  };

  // A piece is finished: it joins the held phrase when it started within the gap and the whole fits the cap.
  const finish = (end: number) => {
    const piece: Piece = { start, end, frames: chunks };
    if (held && joining && (end - held.start) * FRAME_SAMPLES <= capSamples) {
      held = { start: held.start, end, frames: [...held.frames, ...joining, ...piece.frames] };
    } else {
      release();
      held = piece;
    }
    joining = null;
    chunks = [];
    levels = [];
    quiet = [];
    quietFrom = end;
  };

  // The open piece starts at `at`; the held phrase may join it.
  const begin = (at: number, lead: Float32Array[]) => {
    start = at;
    chunks = lead;
    joining = null;
    if (held) {
      if ((at - held.end) * 20 <= MERGE_GAP_MS) {
        // `quiet` starts at the held phrase's end, so the silence between is everything in it before the piece.
        joining = quiet.slice(0, at - quietFrom).map((q) => q.frame);
      } else release();
    }
  };

  // The piece is at the cap: end it at the quietest frame boundary in the last SPLIT_WINDOW_FRAMES (each level smoothed
  // over its neighbours, the later one on a tie), and start the next piece with the frames after the cut.
  const split = () => {
    let cut = chunks.length;
    let quietest = Infinity;
    for (let i = Math.max(1, chunks.length - SPLIT_WINDOW_FRAMES); i < chunks.length; i++) {
      const around = levels.slice(Math.max(0, i - 2), i + 3);
      let sum = 0;
      for (const x of around) sum += x;
      const smoothed = sum / around.length;
      if (smoothed <= quietest) {
        quietest = smoothed;
        cut = i;
      }
    }
    const rest = chunks.slice(cut);
    const restLevels = levels.slice(cut);
    const at = start + cut;
    chunks = chunks.slice(0, cut);
    finish(at);
    begin(at, rest);
    levels = restLevels;
  };

  // The level of a frame after a first-order high-pass, rounded to 32 bits as the harness's twin does.
  const levelOf = (frame: Float32Array): number => {
    let sum = 0;
    for (let k = 0; k < frame.length; k++) {
      const x = frame[k]!;
      const y = previous === null ? x : Math.fround(x - Math.fround(HIGH_PASS * previous));
      previous = x;
      sum += y * y;
    }
    return Math.sqrt(sum / FRAME_SAMPLES);
  };

  const frameIn = (frame: Float32Array) => {
    const level = levelOf(frame);
    const index = framesSeen;
    framesSeen++;
    floor = room.add(level);
    const startLine = floor * ROLL_START;
    const stopLine = floor * ROLL_STOP;

    if (!inPhrase) {
      quiet.push({ frame, level });
      if (level > startLine) {
        loudRun++;
        if (loudRun >= START_FRAMES) {
          inPhrase = true;
          const from = index + 1 - loudRun - preroll;
          silentRun = 0;
          loudRun = 0;
          preroll = 0;
          const lead = quiet.slice(from - quietFrom);
          begin(
            from,
            lead.map((q) => q.frame),
          );
          levels = lead.map((q) => q.level);
          quiet = [];
          quietFrom = framesSeen;
          return;
        }
      } else {
        preroll = Math.min(PREROLL_FRAMES, preroll + loudRun + 1);
        loudRun = 0;
      }
      // Let the held phrase go once no phrase that starts from here on can join it.
      if (held && (framesSeen - held.end - START_REACH_FRAMES) * 20 > MERGE_GAP_MS) release();
      // Keep the pre-roll, and everything since the held phrase ended while it may still be joined.
      const keepFrom = held ? held.end : framesSeen - START_REACH_FRAMES;
      const drop = Math.min(quiet.length, Math.max(0, keepFrom - quietFrom));
      if (drop > 0) {
        quiet = quiet.slice(drop);
        quietFrom += drop;
      }
      return;
    }

    chunks.push(frame);
    levels.push(level);
    silentRun = level < stopLine ? silentRun + 1 : 0;
    if (silentRun >= TRAILING_SILENCE_FRAMES) {
      finish(framesSeen);
      inPhrase = false;
    } else if (chunks.length * FRAME_SAMPLES >= capSamples) {
      split();
    } else if (
      held &&
      joining &&
      (framesSeen - SPLIT_WINDOW_FRAMES - held.start) * FRAME_SAMPLES > capSamples
    ) {
      // This piece ends at the current frame at the earliest, or up to SPLIT_WINDOW_FRAMES before it when the cap cuts
      // it: however it ends, the two can no longer fit the cap.
      release();
    }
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
    warm(samples) {
      for (let at = 0; samples.length - at >= FRAME_SAMPLES; at += FRAME_SAMPLES)
        floor = room.add(levelOf(samples.subarray(at, at + FRAME_SAMPLES)));
    },
    flush() {
      if (inPhrase) {
        finish(framesSeen);
        inPhrase = false;
      }
      release();
      pending = new Float32Array(0);
    },
  };
}
