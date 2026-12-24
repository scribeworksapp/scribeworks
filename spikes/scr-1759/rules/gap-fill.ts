// SCR-1753: listen again to the gaps between Parakeet's words. A piece module (K2).
// The settings and the steps are those of SCR-1555's arm `F-same-p1.5@D-gap` (spikes/scr-1555/detectors.py `gaps_of` and `gap_sites`,
// fillers.py `_window`, `_redecode` and `apply_edits`), with two differences: voice is measured inside the piece (voice.ts), as a phone
// would, and the silence-phrase and label test is the app's own `isNoiseLine`.
// Only words are added. A word of the first decode is never changed or removed. Pieces with no text are left alone (SCR-1752's).
import { isNoiseLine } from '../../../src/ScribeWorks.Mobile/src/speech/noiseLines';
import type { DecodedPiece, PieceDecoder, PieceInput } from '../seams';
import { voiceBetween } from './voice';

const RATE = 16000;
const PARAKEET = 'parakeet-tdt-0.6b-int8';
const VOICE_SHARE = 0.5; // a gap holds voice in at least this share of its length
const MIN_WINDOW_SAMPLES = 0.2 * RATE;
const WORDS_PER_SECOND = 4; // more new words than this a second, plus one, is not speech
const MIN_WORD_S = 0.08;

const options = { gapS: 0.5, padS: 1.5 };

export function configure(given: { gapS?: number; padS?: number }): void {
  if (given.gapS !== undefined) options.gapS = given.gapS;
  if (given.padS !== undefined) options.padS = given.padS;
}

export interface Word {
  word: string; // a scorer token: lower case, letters, digits and apostrophes
  start: number; // seconds from the start of the piece
  end: number;
}

export interface Gap {
  after: number; // the index of the word before the gap; -1 at the start of the piece
  start: number;
  end: number;
}

// The scorer's tokens (spikes/scr-1355/paired.py `WORDS`), with where each sits in the lower-cased text.
function scorerTokens(text: string): { word: string; from: number; to: number }[] {
  return [...text.toLowerCase().matchAll(/[a-z0-9']+/g)].map((m) => ({ word: m[0], from: m.index, to: m.index + m[0].length }));
}

// Model tokens to timed words, as spikes/scr-1555/core.py `parakeet_words`.
export function timedWords(tokens: readonly string[], times: readonly number[], durations: readonly number[]): Word[] {
  if (times.length !== tokens.length || (durations.length !== 0 && durations.length !== tokens.length)) {
    throw new Error(`a piece has ${tokens.length} tokens, ${times.length} times and ${durations.length} durations`);
  }
  const joined: { text: string; start: number; end: number }[] = [];
  tokens.forEach((token, k) => {
    const start = times[k];
    const end = start + (durations.length ? durations[k] : MIN_WORD_S);
    const last = joined[joined.length - 1];
    if (last && !token.startsWith(' ') && !token.startsWith('▁')) {
      last.text += token;
      last.end = Math.max(last.end, end);
    } else {
      joined.push({ text: token, start, end });
    }
  });
  return joined.flatMap((w) =>
    scorerTokens(w.text).map(({ word }) => ({ word, start: w.start, end: Math.max(w.end, w.start + MIN_WORD_S) })),
  );
}

// Every stretch without a word that is long enough and holds voice in half of it, the piece's two ends included.
export function voicedGaps(words: readonly Word[], samples: Float32Array, gapS: number): Gap[] {
  if (words.length === 0) return [];
  const gaps: Gap[] = [{ after: -1, start: 0, end: words[0].start }];
  for (let k = 0; k + 1 < words.length; k++) gaps.push({ after: k, start: words[k].end, end: words[k + 1].start });
  gaps.push({ after: words.length - 1, start: words[words.length - 1].end, end: samples.length / RATE });
  return gaps.filter(
    (g) => g.end - g.start >= gapS && voiceBetween(samples, g.start, g.end) >= VOICE_SHARE * (g.end - g.start),
  );
}

// Python's difflib.SequenceMatcher(autojunk=False).get_opcodes(), which SCR-1555 lined the words up with.
export function opcodes(a: readonly string[], b: readonly string[]): [string, number, number, number, number][] {
  const where = new Map<string, number[]>();
  b.forEach((word, j) => where.set(word, [...(where.get(word) ?? []), j]));
  const longest = (alo: number, ahi: number, blo: number, bhi: number): [number, number, number] => {
    let best: [number, number, number] = [alo, blo, 0];
    let ending = new Map<number, number>();
    for (let i = alo; i < ahi; i++) {
      const next = new Map<number, number>();
      for (const j of where.get(a[i]) ?? []) {
        if (j < blo || j >= bhi) continue;
        const size = (ending.get(j - 1) ?? 0) + 1;
        next.set(j, size);
        if (size > best[2]) best = [i - size + 1, j - size + 1, size];
      }
      ending = next;
    }
    return best;
  };
  const blocks: [number, number, number][] = [];
  const queue: [number, number, number, number][] = [[0, a.length, 0, b.length]];
  while (queue.length) {
    const [alo, ahi, blo, bhi] = queue.pop()!;
    const [i, j, size] = longest(alo, ahi, blo, bhi);
    if (size === 0) continue;
    blocks.push([i, j, size]);
    if (alo < i && blo < j) queue.push([alo, i, blo, j]);
    if (i + size < ahi && j + size < bhi) queue.push([i + size, ahi, j + size, bhi]);
  }
  blocks.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  const merged: [number, number, number][] = [];
  for (const [i, j, size] of blocks) {
    const last = merged[merged.length - 1];
    if (last && last[0] + last[2] === i && last[1] + last[2] === j) last[2] += size;
    else merged.push([i, j, size]);
  }
  merged.push([a.length, b.length, 0]);
  const out: [string, number, number, number, number][] = [];
  let i = 0;
  let j = 0;
  for (const [ai, bj, size] of merged) {
    const tag = i < ai && j < bj ? 'replace' : i < ai ? 'delete' : j < bj ? 'insert' : '';
    if (tag) out.push([tag, i, ai, j, bj]);
    i = ai + size;
    j = bj + size;
    if (size) out.push(['equal', ai, i, bj, j]);
  }
  return out;
}

// Puts each insertion before the text's word `at` (after the last word when `at` is the number of words). `added` is where the
// new characters sit in the new text, as "from+length", so a test can take them out again.
export function insertWords(text: string, inserts: readonly { at: number; words: string }[]): { text: string; added: string } {
  const spans = scorerTokens(text);
  const planned = inserts
    .map(({ at, words }) =>
      at < spans.length ? { pos: spans[at].from, piece: `${words} ` } : { pos: spans[spans.length - 1].to, piece: ` ${words}` },
    )
    .sort((x, y) => x.pos - y.pos);
  let out = '';
  let done = 0;
  const added: string[] = [];
  for (const { pos, piece } of planned) {
    out += text.slice(done, pos);
    added.push(`${out.length}+${piece.length}`);
    out += piece;
    done = pos;
  }
  return { text: out + text.slice(done), added: added.join(',') };
}

export function createPiece(next: PieceDecoder): PieceDecoder {
  return async (input: PieceInput): Promise<DecodedPiece> => {
    const piece = await next(input);
    if (input.modelId !== PARAKEET || piece.text.trim() === '') return piece;
    const words = timedWords(piece.tokens, piece.times, piece.durations);
    const inText = scorerTokens(piece.text).map((t) => t.word);
    // A word can only be placed when the timed words are the text's words, and lower-casing moves no character.
    if (inText.join(' ') !== words.map((w) => w.word).join(' ') || piece.text.toLowerCase().length !== piece.text.length) {
      return { ...piece, notes: { ...piece.notes, gapWordsDiffer: true } };
    }
    if (words.length === 0) return piece;
    const gaps = voicedGaps(words, input.raw, options.gapS);
    const counts = { gaps: gaps.length, gapDecodes: 0, filled: 0, addedWords: 0, droppedNoise: 0, droppedRate: 0, gapSamples: 0 };
    const inserts: { at: number; words: string }[] = [];
    let ms = piece.ms;
    let decodedSamples = piece.decodedSamples;
    for (const gap of gaps) {
      const from = Math.max(0, Math.trunc(Math.max(0, gap.start - options.padS) * RATE));
      const to = Math.min(input.gained.length, Math.trunc((gap.end + options.padS) * RATE));
      if (to - from < MIN_WINDOW_SAMPLES) continue;
      const again = await input.decode(input.gained.subarray(from, to));
      counts.gapDecodes++;
      counts.gapSamples += again.decodedSamples;
      ms += again.ms;
      decodedSamples += again.decodedSamples;
      const heard = scorerTokens(again.text).map((t) => t.word);
      if (heard.length === 0) continue;
      if (isNoiseLine(again.text, Number.NEGATIVE_INFINITY)) {
        counts.droppedNoise++;
        continue;
      }
      // Line the new words up with the old ones that lie in the window, and take only what is new at the gap's place.
      const at = gap.after + 1;
      const inside = words.flatMap((w, i) => {
        const middle = (w.start + w.end) / 2;
        return middle >= from / RATE && middle <= to / RATE ? [i] : [];
      });
      const lo = inside.length ? Math.min(inside[0], at) : at;
      const hi = inside.length ? Math.max(inside[inside.length - 1] + 1, at) : at;
      for (const [tag, i1, , j1, j2] of opcodes(words.slice(lo, hi).map((w) => w.word), heard)) {
        if (tag !== 'insert' || lo + i1 !== at) continue;
        const fresh = heard.slice(j1, j2);
        if (fresh.length > WORDS_PER_SECOND * (gap.end - gap.start) + 1) {
          counts.droppedRate++;
          continue;
        }
        inserts.push({ at, words: fresh.join(' ') });
        counts.filled++;
        counts.addedWords += fresh.length;
      }
    }
    const notes = { ...piece.notes, ...counts };
    if (inserts.length === 0) return { ...piece, ms, decodedSamples, notes };
    // The tokens and times stay those of the first decode.
    const { text, added } = insertWords(piece.text, inserts);
    return { ...piece, text, ms, decodedSamples, notes: { ...notes, added } };
  };
}
