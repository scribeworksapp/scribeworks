import { clockLabel } from '../../../core/format/clockLabel';
import { lineTags } from '../languages/languageSummary';
import type { Segment, SpeakerTurn } from '../../../core/recordings/types';
import type { SpeakerRow, SpeakerSegment } from '../../../core/speakers/SpeakersApi';

export interface PhoneSpeakerView {
  rows: SpeakerRow[];
  segments: SpeakerSegment[];
}

const shortUnderMs = 20_000;
const maxSamples = 3;

export function speakerIdOf(number: number): string {
  return `speaker-${number}`;
}

export function numberOfSpeakerId(id: string): number {
  return Number(id.replace('speaker-', ''));
}

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}

function talkLabel(ms: number): string {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

// The speakers screen's rows and lines for what the phone found: talk time from the turns (the segments when there are
// none), lines and samples from the segments, names from the phone's own names. Rows are in speaker-number order.
export function phoneSpeakerRows(
  segments: Segment[],
  turns: SpeakerTurn[],
  names: Record<number, string>,
  // The speaker the phone's voice print matched, if any: that row is marked as suggested until it is named.
  ownerNumber?: number | null,
): PhoneSpeakerView {
  const talk = new Map<number, number>();
  const spans =
    turns.length > 0
      ? turns.map((t) => ({ speaker: t.speaker as number | null, ms: t.endMs - t.startMs }))
      : segments.map((s) => ({ speaker: s.speaker ?? null, ms: s.endMs - s.startMs }));
  for (const span of spans)
    if (span.speaker !== null) talk.set(span.speaker, (talk.get(span.speaker) ?? 0) + span.ms);
  for (const s of segments) if (s.speaker != null && !talk.has(s.speaker)) talk.set(s.speaker, 0);

  const totalMs = [...talk.values()].reduce((sum, ms) => sum + ms, 0);
  const rows = [...talk.keys()]
    .sort((a, b) => a - b)
    .map((number): SpeakerRow => {
      const talkMs = talk.get(number) as number;
      const name = names[number]?.trim() || null;
      const mine = segments.filter((s) => s.speaker === number);
      const samples = [...mine]
        .sort((a, b) => b.endMs - b.startMs - (a.endMs - a.startMs))
        .slice(0, maxSamples)
        .sort((a, b) => a.startMs - b.startMs)
        .map((s) => ({ startMs: s.startMs, endMs: s.endMs, text: s.text }));
      return {
        id: speakerIdOf(number),
        number,
        name,
        label: name ?? `Speaker ${number}`,
        initials: name ? initialsOf(name) : String(number),
        tint: number <= 6 ? number : 0,
        isYou: false,
        talkLabel: talkLabel(talkMs),
        sharePct: totalMs > 0 ? Math.round((talkMs / totalMs) * 100) : 0,
        lines: mine.length,
        isShort: talkMs < shortUnderMs,
        samples,
        // A name given on the phone wins (SCR-1027 D43), so naming the owner's speaker clears the mark.
        match: number === ownerNumber && !name ? 'suggested' : null,
        matchTip: null,
        unmatch: null,
        unmatchLabel: null,
      };
    });

  const tags = lineTags(segments);
  return {
    rows,
    segments: segments.map((s, index) => ({
      index,
      startMs: s.startMs,
      endMs: s.endMs,
      timeLabel: clockLabel(s.startMs),
      text: s.text,
      speakerId: s.speaker == null ? null : speakerIdOf(s.speaker),
      languageTag: tags[index],
    })),
  };
}
