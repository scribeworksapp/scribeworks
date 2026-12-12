import { languageName, languageTag } from '../../../core/languages/languages';
import { languageShares } from '../../../core/languages/heard';
import type { LanguageSpan } from '../../../core/languages/spans';
import type { Segment } from '../../../core/recordings/types';

// The tag each line carries, by its position in the segments: "TH" on a line not in the main language, only when two
// or more languages were heard (D5). Lines without a language, and the main language, get null.
export function lineTags(segments: readonly Segment[]): (string | null)[] {
  const shares = languageShares(segments);
  if (shares.length < 2) return segments.map(() => null);
  const main = shares[0].code;
  return segments.map((s) => (s.language && s.language !== main ? languageTag(s.language) : null));
}

// The name a tag stands for: the tag is the upper-cased code.
export const tagName = (tag: string): string => languageName(tag.toLowerCase());

// "English, Thai": the languages heard, largest share first; null when no line says its language.
export function heardNames(segments: readonly Segment[]): string | null {
  const shares = languageShares(segments);
  return shares.length > 0 ? shares.map((s) => languageName(s.code)).join(', ') : null;
}

export interface SharePercent {
  code: string;
  // Whole percent; 0 stands for "under 1%".
  percent: number;
  under1: boolean;
}

// Whole percents that add up to 100 (largest remainder), with a language under 1% kept out of the sum.
export function sharePercents(shares: readonly { code: string; share: number }[]): SharePercent[] {
  const big = shares.filter((s) => s.share >= 0.01);
  const floors = big.map((s) => Math.floor(s.share * 100));
  let left = 100 - floors.reduce((a, b) => a + b, 0);
  const order = big
    .map((s, i) => ({ i, rest: s.share * 100 - floors[i] }))
    .sort((a, b) => b.rest - a.rest);
  for (const { i } of order) {
    if (left <= 0) break;
    floors[i] += 1;
    left -= 1;
  }
  return shares.map((s) => {
    const at = big.indexOf(s);
    return { code: s.code, percent: at >= 0 ? floors[at] : 0, under1: at < 0 };
  });
}

export interface SpanPart {
  fromMs: number;
  toMs: number;
  // "EN + TH"
  short: string;
  // The full name of a stretch in one language ("English"); same as `short` for two or more.
  name: string;
  multiple: boolean;
}

export interface LanguageDetails {
  count: number;
  names: string;
  parts: SpanPart[];
  heard: string | null;
  main: string | null;
}

// The Details row (A2); null for a recording with no spans, which looks as it did before languages.
export function languageDetails(
  spans: readonly LanguageSpan[] | undefined,
  segments: readonly Segment[],
  durationMs: number,
): LanguageDetails | null {
  if (!spans || spans.length === 0) return null;
  const shares = languageShares(segments);
  const codes =
    shares.length > 0 ? shares.map((s) => s.code) : [...new Set(spans.flatMap((s) => s.codes))];
  const mixed = shares.length >= 2;
  const parts = spans.map((span, i) => ({
    fromMs: span.fromMs,
    toMs: Math.max(spans[i + 1]?.fromMs ?? durationMs, span.fromMs + 1),
    short: span.codes.length > 0 ? span.codes.map(languageTag).join(' + ') : 'Any',
    name:
      span.codes.length === 1
        ? languageName(span.codes[0])
        : span.codes.length > 1
          ? span.codes.map(languageTag).join(' + ')
          : 'Any',
    multiple: span.codes.length > 1,
  }));
  const percents = sharePercents(shares);
  return {
    count: codes.length,
    names: codes.length > 0 ? codes.map(languageName).join(', ') : 'Any language',
    parts,
    heard: mixed
      ? `Heard: ${percents
          .map((p) => `${languageName(p.code)} ${p.under1 ? 'under 1%' : `${p.percent}%`}`)
          .join(' · ')} of the words`
      : null,
    main: mixed ? languageName(shares[0].code) : null,
  };
}

// Width in dp that one character of the bar's bold small text needs, and the padding either side of it.
const CHAR_DP = 8;
const PADDING_DP = 16;

// What a bar part says: the full name when it fits the part's measured width, else its code (never a cut-off name).
export function partText(part: Pick<SpanPart, 'short' | 'name'>, widthDp: number): string {
  return part.name !== part.short && widthDp >= part.name.length * CHAR_DP + PADDING_DP
    ? part.name
    : part.short;
}

// The width of each part of a bar `barDp` wide, shared by span length, none narrower than `minDp`.
export function partWidths(parts: readonly SpanPart[], barDp: number, minDp: number): number[] {
  const total = parts.reduce((sum, p) => sum + (p.toMs - p.fromMs), 0);
  return parts.map((p) => Math.max(minDp, total > 0 ? (barDp * (p.toMs - p.fromMs)) / total : 0));
}
