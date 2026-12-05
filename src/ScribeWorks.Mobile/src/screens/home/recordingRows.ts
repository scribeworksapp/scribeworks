import type { LocalRecording } from '../../core/recordings/types';
import type { SourceKind } from '../../core/sources/types';

export interface SourceChip {
  kind: SourceKind;
  name: string;
  count: number;
}

// One chip per source that has recordings, in first-seen order.
export function sourceChips(rows: LocalRecording[]): SourceChip[] {
  const chips = new Map<SourceKind, SourceChip>();
  for (const row of rows) {
    const chip = chips.get(row.sourceKind);
    if (chip) chip.count += 1;
    else chips.set(row.sourceKind, { kind: row.sourceKind, name: row.sourceName, count: 1 });
  }
  return [...chips.values()];
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

// "m:ss", or "h:mm:ss" from an hour up.
export function durationLabel(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

// "Plaud · 07:15 · 18:04": the clock time is read from the ISO string in its own offset.
export function rowMeta(row: LocalRecording): string {
  const time = /T(\d{2}:\d{2})/.exec(row.recordedAt)?.[1] ?? '';
  return [row.sourceName, time, durationLabel(row.durationMs)].filter(Boolean).join(' · ');
}
