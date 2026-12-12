import type { Segment } from '../recordings/types';
import { speechWords } from './languages';
import type { LanguageSpan } from './spans';

export interface LanguageShare {
  code: string;
  // 0 to 1 of the words in lines that carry a language.
  share: number;
}

// Which languages were heard, by speech words (D18), largest first; equal shares keep the order they first appear in.
// A line without a language is left out of the total.
export function languageShares(segments: readonly Segment[]): LanguageShare[] {
  const words = new Map<string, number>();
  for (const line of segments) {
    if (!line.language) continue;
    words.set(line.language, (words.get(line.language) ?? 0) + speechWords(line.text));
  }
  const total = [...words.values()].reduce((sum, n) => sum + n, 0);
  if (total === 0) return [];
  return [...words]
    .map(([code, n]) => ({ code, share: n / total }))
    .sort((a, b) => b.share - a.share);
}

// The language spoken most; else the first language of the spans; else 'und'.
export function mainLanguage(segments: readonly Segment[], spans: readonly LanguageSpan[]): string {
  return (
    languageShares(segments)[0]?.code ?? spans.find((s) => s.codes.length > 0)?.codes[0] ?? 'und'
  );
}
