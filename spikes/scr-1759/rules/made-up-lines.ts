// SCR-1756: the made-up line rules, plugged in at the lines seam (K2).
//
// The app's own createAfterDecode still does everything it does today (noise lines, quiet polite phrases, joining). This module
// only changes what is handed to it:
//   1. a short phrase said `repeatLimit` times or more in a row, inside one line, is cut down to `keep` copies;
//   2. a line that is only a video ending is dropped, at any level and with no level.
// Polite phrases are left to the app: it drops them only when the line is quiet, and never when the level is unknown.
// With `repeatLimit` null and `videoEndings` false the module is the app's own.
//
// What it does not do: a phrase repeated across several lines is left alone, and so is a repeat of more than MAX_WORDS words.
// The words are found without Intl.Segmenter, which the phone's JavaScript engine does not have. Thai has no spaces, so each
// Thai letter with its marks counts as one unit.
import { createAfterDecode as appAfterDecode } from '../../../src/ScribeWorks.Mobile/src/transcribe/afterDecode';
import type { Segment, AfterDecode } from '../seams.ts';

export const VIDEO_ENDINGS = ['thanks for watching', 'thank you for watching'];
export const MAX_WORDS = 8; // the longest phrase that counts as short
export const MAX_THAI_UNITS = 32; // about the same length in Thai letters

interface Options {
  repeatLimit: number | null;
  keep: number;
  videoEndings: boolean;
}

const OFF: Options = { repeatLimit: null, keep: 1, videoEndings: false };
let options: Options = { ...OFF };

export function configure(given: Record<string, unknown>): void {
  const next = { ...OFF, ...given } as Options;
  const unknown = Object.keys(given).filter((key) => !(key in OFF));
  if (unknown.length) throw new Error(`made-up-lines: unknown option ${unknown.join(', ')}`);
  if (!Number.isInteger(next.keep) || next.keep < 1) throw new Error('made-up-lines: keep is a whole number of 1 or more');
  if (next.repeatLimit !== null && (!Number.isInteger(next.repeatLimit) || next.repeatLimit <= next.keep)) {
    throw new Error('made-up-lines: repeatLimit is null or a whole number above keep');
  }
  if (typeof next.videoEndings !== 'boolean') throw new Error('made-up-lines: videoEndings is true or false');
  options = next;
}

export interface Token {
  value: string;
  from: number;
  to: number;
  thai: boolean;
}

// A number with its separators is one token (1,000,000 is not a repeat of 000). A Thai letter and its marks is one token.
const TOKEN = /\p{N}+(?:[.,:]\p{N}+)*|(?![\p{N}])[\u0E01-\u0E4E]\p{M}*|(?:(?![\u0E00-\u0E7F])[\p{L}\p{M}'’])+/gu;
const THAI = /^[\u0E01-\u0E4E]/u;

export function tokens(text: string): Token[] {
  return [...text.matchAll(TOKEN)].map((m) => ({
    value: m[0].toLowerCase().replaceAll('’', "'"),
    from: m.index,
    to: m.index + m[0].length,
    thai: THAI.test(m[0]),
  }));
}

export interface Repeat {
  first: number; // index of the first token
  period: number; // tokens in one copy
  count: number; // whole copies in a row
}

// Every run of `least` or more copies, left to right without overlap. Where several phrase lengths fit at one place, the one
// that covers most wins, and the shortest of those.
export function findRepeats(list: Token[], least: number): Repeat[] {
  const out: Repeat[] = [];
  let at = 0;
  while (at < list.length) {
    let best: Repeat | null = null;
    for (let period = 1; period <= MAX_THAI_UNITS && at + period * least <= list.length; period++) {
      const unit = list.slice(at, at + period);
      const thai = unit.some((t) => t.thai);
      if (period > (thai ? MAX_THAI_UNITS : MAX_WORDS)) continue;
      let count = 1;
      while (
        at + (count + 1) * period <= list.length &&
        unit.every((t, i) => list[at + count * period + i].value === t.value)
      ) {
        count++;
      }
      // One Thai letter held down is a drawn-out word, not a phrase: it counts only when the copies are written apart.
      if (thai && period === 1 && list.slice(at, at + count).some((t, i, all) => i > 0 && all[i - 1].to === t.from)) continue;
      if (count >= least && (!best || count * period > best.count * best.period)) best = { first: at, period, count };
    }
    if (best) {
      out.push(best);
      at += best.period * best.count;
    } else {
      at++;
    }
  }
  return out;
}

export function collapseRepeats(text: string, limit: number, keep: number): string {
  const list = tokens(text);
  let out = '';
  let done = 0;
  for (const { first, period, count } of findRepeats(list, limit)) {
    out += text.slice(done, list[first + keep * period - 1].to);
    done = list[first + count * period - 1].to;
  }
  return out + text.slice(done);
}

// True when the line is a video ending, said once or several times, and nothing else.
export function isVideoEnding(text: string): boolean {
  let words = tokens(text)
    .map((t) => t.value)
    .join(' ');
  if (!words) return false;
  while (words) {
    const ending = VIDEO_ENDINGS.find((e) => words === e || words.startsWith(`${e} `));
    if (!ending) return false;
    words = words.slice(ending.length + 1);
  }
  return true;
}

export function createAfterDecode(onSegment: (segment: Segment) => void): AfterDecode {
  const after = appAfterDecode(onSegment);
  return {
    push: (line) => {
      const { repeatLimit, keep, videoEndings } = options;
      const given = line.segment.text;
      const text = repeatLimit === null ? given : collapseRepeats(given, repeatLimit, keep);
      if (videoEndings && isVideoEnding(text)) return;
      after.push(text === given ? line : { ...line, segment: { ...line.segment, text } });
    },
    flush: () => after.flush(),
  };
}
