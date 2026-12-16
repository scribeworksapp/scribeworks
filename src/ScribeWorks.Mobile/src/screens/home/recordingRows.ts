import type { LocalRecording } from '../../core/recordings/types';
import type { SharedRecordingRow } from '../../core/upload/RecordingsApi';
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

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dayMs = 86_400_000;

// The calendar day written in an ISO string, in the string's own offset, as a day number.
function dayOf(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / dayMs);
}

function today(now: Date): number {
  return Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / dayMs);
}

export interface RowGroup {
  key: 'today' | 'week' | 'earlier';
  label: string;
  rows: LocalRecording[];
}

// TODAY, THIS WEEK (the six days before) and EARLIER, newest first; empty groups are left out.
export function groupRows(rows: LocalRecording[], now: Date): RowGroup[] {
  const day = today(now);
  const groups: RowGroup[] = [
    { key: 'today', label: 'TODAY', rows: [] },
    { key: 'week', label: 'THIS WEEK', rows: [] },
    { key: 'earlier', label: 'EARLIER', rows: [] },
  ];
  for (const row of rows) {
    const age = day - dayOf(row.recordedAt);
    groups[age <= 0 ? 0 : age < 7 ? 1 : 2].rows.push(row);
  }
  return groups.filter((g) => g.rows.length > 0);
}

// "Plaud · 07:15 · 18:04", or "WhatsApp · Tue · 12:44 · 12:44" outside today: the clock time and the weekday are read
// from the ISO string in its own offset.
export function rowMeta(row: LocalRecording, withDay = false): string {
  const time = /T(\d{2}:\d{2})/.exec(row.recordedAt)?.[1] ?? '';
  const weekday = withDay ? weekdays[(dayOf(row.recordedAt) + 4) % 7] : '';
  return [row.sourceName, weekday, time, durationLabel(row.durationMs)].filter(Boolean).join(' · ');
}

// "07:15", or "Wed 12:44" outside today: when the recording page's header says it was made.
export function rowWhen(row: LocalRecording, withDay = false): string {
  const time = /T(\d{2}:\d{2})/.exec(row.recordedAt)?.[1] ?? '';
  const weekday = withDay ? weekdays[(dayOf(row.recordedAt) + 4) % 7] : '';
  return [weekday, time].filter(Boolean).join(' ');
}

// The pill on a shared row. An access level this build doesn't know gets the server's own words for how it was shared,
// and no pill when the server sent none: it never guesses "Link" or "View".
export function accessLabel(row: SharedRecordingRow): string | null {
  if (row.access === 'link') return 'Link';
  if (row.access === 'view' || row.access === 'owner') return 'View';
  return row.sharingLabel;
}

// "Priya Shah · 2 Dec 2026, 09:05 · 47:31": the owner where the source would be, then the server's own labels.
export function sharedMeta(row: SharedRecordingRow): string {
  return [row.ownerName, row.recordedLabel, row.lengthLabel].join(' · ');
}
