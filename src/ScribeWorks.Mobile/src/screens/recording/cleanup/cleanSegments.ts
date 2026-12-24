import type { CleanSegment, CleanupFix, CleanupView } from '../../../core/cleanup/types';
import type { Segment } from '../../../core/recordings/types';
import type { TranscriptVersion } from './useCleanup';

// One line of the plain transcript list, from either the phone's raw segments or the server's clean text.
export interface TranscriptRow {
  // The raw segment this line stands for.
  index: number;
  startMs: number;
  text: string;
  paragraphStart: boolean;
  // Offsets into `text`; empty for raw lines.
  fixes: CleanupFix[];
}

export function rawRows(segments: Segment[]): TranscriptRow[] {
  return segments.map((s, index) => ({
    index,
    startMs: s.startMs,
    text: s.text,
    paragraphStart: false,
    fixes: [],
  }));
}

export function cleanRows(segments: CleanSegment[]): TranscriptRow[] {
  return segments.map((s) => ({
    index: s.index,
    startMs: s.startMs,
    text: s.text,
    paragraphStart: s.paragraphStart,
    fixes: s.fixes,
  }));
}

// Only a ready or partial run carries segments (C-CL2). A state this build doesn't know shows the raw text, whatever segments came with it.
function cleanSegmentsOf(view: CleanupView | null): CleanSegment[] | null {
  return view && view.state !== 'unknown' ? view.segments : null;
}

export function hasCleanText(view: CleanupView | null): boolean {
  return cleanSegmentsOf(view) !== null;
}

export function transcriptRows(
  segments: Segment[],
  view: CleanupView | null,
  version: TranscriptVersion,
): TranscriptRow[] {
  const clean = cleanSegmentsOf(view);
  return version === 'clean' && clean ? cleanRows(clean) : rawRows(segments);
}

// The clean line for each raw segment index, for the speakers list. Empty on Raw, so the list shows the raw words.
export function cleanLinesByIndex(
  view: CleanupView | null,
  version: TranscriptVersion,
): ReadonlyMap<number, TranscriptRow> | undefined {
  const clean = cleanSegmentsOf(view);
  if (version !== 'clean' || !clean) return undefined;
  return new Map(cleanRows(clean).map((r) => [r.index, r]));
}

// A line's text cut at its vocabulary fixes. Offsets that do not fit the text are ignored, so a bad span never hides words.
export function textParts(text: string, fixes: CleanupFix[]): { text: string; fix: boolean }[] {
  const parts: { text: string; fix: boolean }[] = [];
  let at = 0;
  for (const fix of [...fixes].sort((a, b) => a.start - b.start)) {
    if (fix.start < at || fix.end <= fix.start || fix.end > text.length) continue;
    if (fix.start > at) parts.push({ text: text.slice(at, fix.start), fix: false });
    parts.push({ text: text.slice(fix.start, fix.end), fix: true });
    at = fix.end;
  }
  if (at < text.length) parts.push({ text: text.slice(at), fix: false });
  return parts.length > 0 ? parts : [{ text, fix: false }];
}
