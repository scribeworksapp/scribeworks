import { languageName } from './languages';

export interface LanguageSpan {
  fromMs: number;
  codes: readonly string[];
}

const MERGE_WINDOW_MS = 10_000;

const sameSet = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((code) => b.includes(code));

// The codes in force at `ms`; a boundary belongs to the later span.
export function codesAt(spans: readonly LanguageSpan[], ms: number): readonly string[] {
  let codes: readonly string[] = [];
  for (const span of spans) {
    if (span.fromMs <= ms) codes = span.codes;
    else break;
  }
  return codes;
}

// A change less than 10 s after the previous change replaces it; one equal to what came before it is dropped (D3).
export function withChange(
  spans: readonly LanguageSpan[],
  atMs: number,
  codes: readonly string[],
): LanguageSpan[] {
  if (spans.length === 0) return [{ fromMs: 0, codes: [...codes] }];
  const last = spans[spans.length - 1];
  const result = spans.map((span) => ({ fromMs: span.fromMs, codes: [...span.codes] }));
  if (atMs - last.fromMs < MERGE_WINDOW_MS) {
    result[result.length - 1] = { fromMs: last.fromMs, codes: [...codes] };
    if (result.length > 1 && sameSet(result[result.length - 2].codes, codes)) result.pop();
    return result;
  }
  if (sameSet(last.codes, codes)) return result;
  result.push({ fromMs: atMs, codes: [...codes] });
  return result;
}

function clock(ms: number): string {
  const total = Math.floor(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, '0');
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`
    : `${minutes}:${seconds}`;
}

function names(codes: readonly string[]): string {
  const list = codes.map(languageName);
  if (list.length === 0) return 'any language';
  if (list.length === 1) return list[0];
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

// "English and Thai, then English only from 12:47"
export function spansLabel(spans: readonly LanguageSpan[]): string {
  if (spans.length === 0) return 'any language';
  return spans
    .map((span, index) => {
      const previous = spans[index - 1];
      const text =
        previous && span.codes.length === 1 && previous.codes.length > 1
          ? `${names(span.codes)} only`
          : names(span.codes);
      return index === 0 ? text : `then ${text} from ${clock(span.fromMs)}`;
    })
    .join(', ');
}
