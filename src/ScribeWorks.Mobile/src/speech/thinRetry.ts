import { speechWords } from '../core/languages/languages';
import { isNoiseLine } from './noiseLines';
import { phraseLevelDb } from './phraseLevel';
import type { Decoded } from './types';

// SCR-1513 D11: the second-decode rule the retry trial picked ("whisper-thirds@2"). A piece is thin when it holds at
// least 2 s of voice and fewer than one word per second of that voice. A thin piece is cut in thirds at its quietest
// points and decoded again; the second result is kept only when it has more words and isn't a label or silence phrase.
//
// SCR-1752: Parakeet has its own rule. A piece with at least 1 s of voice that comes back with fewer than 2 letters is
// decoded once more with silence around it; the second result is kept only when it has letters and isn't noise.

const FRAME = 320; // 20 ms at 16 kHz, the frame of K4
const VOICE_MARGIN = 10 ** (10 / 20); // SCR-1513 D11: voice is 10 dB over the piece's own 10th percentile frame
const FLOOR_PERCENTILE = 0.1; // SCR-1513 D11: nearest rank
const MIN_VOICE_S = 2; // SCR-1513 D11
const MAX_WORDS_PER_VOICE_S = 1; // SCR-1513 D11
const FRAMES_PER_SECOND = 50;
const SMOOTH_FRAMES = 5; // SCR-1513 D11: cut points come from a 5-frame mean of the frame levels
const TWELFTHS = 12;
const RATE = 16000;
const EMPTY_MIN_VOICE_S = 1; // SCR-1752
const MIN_LETTERS = 2; // SCR-1752: fewer is empty
const SIDE_SILENCE = 2 * RATE; // SCR-1752: samples of silence on each side
const MIN_PADDED = 8 * RATE; // SCR-1752: and more on both sides until the whole is this long
// SCR-1513 D11: a cut falls in twelfths 3 to 5 and 7 to 9 of the piece.
const CUT_WINDOWS: readonly (readonly [number, number])[] = [
  [3, 5],
  [7, 9],
];

function frameLevels(samples: Float32Array): number[] {
  const levels: number[] = [];
  for (let at = 0; at + FRAME <= samples.length; at += FRAME) {
    let sum = 0;
    for (let i = at; i < at + FRAME; i++) sum += samples[i] * samples[i];
    levels.push(Math.sqrt(sum / FRAME));
  }
  return levels;
}

function voiceSeconds(levels: readonly number[]): number {
  if (levels.length === 0) return 0;
  const sorted = [...levels].sort((a, b) => a - b);
  const floor = sorted[Math.max(0, Math.ceil(FLOOR_PERCENTILE * sorted.length) - 1)];
  const least = floor * VOICE_MARGIN;
  return levels.filter((level) => level > 0 && level >= least).length / FRAMES_PER_SECOND;
}

// Words the way every language counts them, so text without spaces (Thai, Japanese) isn't one long word.
function countWords(text: string): number {
  return speechWords(text);
}

// The cut points as sample offsets into the piece: the quietest smoothed frame in each window.
function quietCuts(levels: readonly number[]): number[] {
  const n = levels.length;
  const half = Math.floor(SMOOTH_FRAMES / 2);
  const smooth = levels.map((_, i) => {
    let sum = 0;
    for (let j = i - half; j <= i + half; j++) if (j >= 0 && j < n) sum += levels[j];
    return sum / SMOOTH_FRAMES;
  });
  return CUT_WINDOWS.map(([from, to]) => {
    const first = Math.floor((from * n) / TWELFTHS);
    const last = Math.floor((to * n) / TWELFTHS);
    let best = first;
    for (let i = first + 1; i < last; i++) if (smooth[i] < smooth[best]) best = i;
    return best * FRAME;
  });
}

function isWhisper(modelId: string): boolean {
  return modelId.startsWith('whisper-');
}

function isParakeet(modelId: string): boolean {
  return modelId.startsWith('parakeet-');
}

function hasLetters(text: string): boolean {
  return (text.match(/\p{L}/gu)?.length ?? 0) >= MIN_LETTERS;
}

// The samples with silence on both sides. An odd sample of the fill goes behind.
function withSilence(samples: Float32Array): Float32Array {
  const fill = Math.max(0, MIN_PADDED - samples.length - 2 * SIDE_SILENCE);
  const front = SIDE_SILENCE + Math.floor(fill / 2);
  const out = new Float32Array(front + samples.length + SIDE_SILENCE + Math.ceil(fill / 2));
  out.set(samples, front);
  return out;
}

async function retryEmpty(
  decode: (samples: Float32Array) => Promise<Decoded>,
  first: Decoded,
  raw: Float32Array,
  gained: Float32Array,
): Promise<Decoded> {
  if (hasLetters(first.text) || voiceSeconds(frameLevels(raw)) < EMPTY_MIN_VOICE_S) return first;

  const second = await decode(withSilence(gained));
  const ms = first.ms + second.ms;
  const kept = hasLetters(second.text) && !isNoiseLine(second.text, phraseLevelDb(raw));
  return kept ? { text: second.text, language: second.language, ms } : { ...first, ms };
}

// Decodes one piece. `raw` is the piece as cut (the retry tests read only this), `gained` is what phraseGain made of it
// and is what the engine decodes, and `decode` runs the engine on whatever it is given. The engine's own language and
// length retries stay inside `decode`.
export async function decodeWithRetry(
  decode: (samples: Float32Array) => Promise<Decoded>,
  raw: Float32Array,
  gained: Float32Array,
  modelId: string,
): Promise<Decoded> {
  const first = await decode(gained);
  if (isParakeet(modelId)) return retryEmpty(decode, first, raw, gained);
  if (!isWhisper(modelId)) return first;

  const levels = frameLevels(raw);
  const voice = voiceSeconds(levels);
  if (voice < MIN_VOICE_S || countWords(first.text) >= MAX_WORDS_PER_VOICE_S * voice) return first;

  const cuts = quietCuts(levels);
  const edges = [0, ...cuts, gained.length];
  const texts: string[] = [];
  let ms = first.ms;
  for (let i = 0; i + 1 < edges.length; i++) {
    const part = await decode(gained.subarray(edges[i], edges[i + 1]));
    ms += part.ms;
    if (part.text) texts.push(part.text);
  }
  const text = texts.join(' ');
  // The trial rejects a label or a silence phrase at any level, so the level is passed as the quietest there is.
  const fuller =
    countWords(text) > countWords(first.text) && !isNoiseLine(text, Number.NEGATIVE_INFINITY);
  return fuller ? { text, language: first.language, ms } : { ...first, ms };
}
