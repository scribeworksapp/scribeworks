import type { OrUnknown } from '../compat/known';

// K2: the speakers part of the server's recording view, as the phone reads it. Labels are pre-formatted by the server.
// A value this build doesn't know arrives as 'unknown' (see readRecordingPage).
export const speakersStates = [
  'none',
  'needs_audio',
  'queued',
  'running',
  'done',
  'failed',
] as const;
export type SpeakersState = OrUnknown<(typeof speakersStates)[number]>;

export const speakerMatches = ['matched', 'suggested'] as const;
export const speakerUnmatches = ['own', 'them', 'me'] as const;
export const speakersSources = ['phone', 'server'] as const;

export interface SpeakerSample {
  startMs: number;
  endMs: number;
  text: string;
}

export interface SpeakerRow {
  id: string;
  number: number;
  name: string | null;
  label: string;
  initials: string;
  // 1 to 6 for the numbers 1 to 6, 0 (grey) above.
  tint: number;
  isYou: boolean;
  talkLabel: string;
  sharePct: number;
  lines: number;
  isShort: boolean;
  samples: SpeakerSample[];
  // Whether the owner's voice profile named this speaker; null on the phone's own rows.
  match: OrUnknown<(typeof speakerMatches)[number]> | null;
  // Why the name is there; null from an older server and on rows with no match.
  matchTip: string | null;
  // Whose match "Not me" would take the name from: the owner's own, a colleague's ('them'), or the viewer's ('me');
  // null when the person can't. unmatchLabel is the button's words.
  unmatch: OrUnknown<(typeof speakerUnmatches)[number]> | null;
  unmatchLabel: string | null;
}

export interface SpeakerTimelineEntry {
  speakerId: string;
  startMs: number;
  endMs: number;
  startLabel: string;
}

export interface SpeakersView {
  state: SpeakersState;
  progressPct: number | null;
  statusLabel: string | null;
  errorLabel: string | null;
  foundLabel: string | null;
  engineLabel: string | null;
  fixesLabel: string | null;
  shortLabel: string | null;
  // C7: where the speakers were found. source is 'phone' or 'server' once found, null before; the labels are
  // null when source is null or 'server'.
  source: OrUnknown<(typeof speakersSources)[number]> | null;
  sourceTag: string | null;
  footerLabel: string | null;
  peopleLabel: string | null;
  peopleCount: number | null;
  // The line that says where matched names come from; null from an older server.
  matchNote: string | null;
  rows: SpeakerRow[];
  timeline: SpeakerTimelineEntry[];
}

export interface SpeakerSegment {
  index: number;
  startMs: number;
  endMs: number;
  timeLabel: string;
  text: string;
  speakerId: string | null;
  // "TH" on a line not in the main language of a mixed recording, else null. An older server sends none.
  languageTag?: string | null;
}

export interface RecordingSpeakers {
  speakers: SpeakersView;
  segments: SpeakerSegment[];
  // Where the audio can be played from, with the person's sign-in; null when the server has none.
  audioUrl: string | null;
}

// K3: a name the person has used before.
export interface SpeakerNameSuggestion {
  name: string;
  usedLabel: string;
}

export interface IdentifyOptions {
  keepFixes: boolean;
  expectedSpeakers: number | null;
}

// The phone's reads and writes of speakers on the server. Failures are ApiFailure.
export interface SpeakersApi {
  get(serverId: string): Promise<RecordingSpeakers>;
  // Names (or clears, with null) one speaker, and gives the view after.
  name(serverId: string, speakerId: string, name: string | null): Promise<RecordingSpeakers>;
  // Runs speakers again on the server (POST /api/recordings/{id}/speakers/identify) and gives the view after.
  // expectedSpeakers null is Auto; keepFixes keeps names and hand-moved lines.
  identify(serverId: string, options: IdentifyOptions): Promise<RecordingSpeakers>;
  // The person's own names that start with the prefix, most used first.
  names(prefix: string): Promise<SpeakerNameSuggestion[]>;
}
