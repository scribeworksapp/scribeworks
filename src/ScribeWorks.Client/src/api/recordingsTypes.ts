import type { CleanupView } from './cleanupTypes';
import type { SummaryCard, SummaryRowLabel } from './summaryTypes';
import type { TagView } from './tagsTypes';
import type { RecordingWebhooks } from './webhooksTypes';

// C2: recordings on the web. Labels are pre-formatted by the server; no Date objects in the SPA.
export type SourceKind = 'mic' | 'file' | 'plaud';

// C4. owner is the list's filter (default mine); access is the caller's on each row.
export type OwnerFilter = 'mine' | 'others' | 'all';
export type RowAccess = 'owner' | 'view' | 'link';

export type RecordingRow = {
  id: string;
  title: string;
  sourceKind: SourceKind;
  sourceLabel: string;
  recordedLabel: string;
  lengthLabel: string;
  words: number;
  phoneName: string | null;
  startedFromLockScreen: boolean;
  hasAudio: boolean;
  ownerName: string;
  ownerPhotoUrl: string | null;
  access: RowAccess;
  // Own rows carry sharingLabel, others' rows carry sharedLabel; the other is null.
  sharingLabel: string | null;
  sharedLabel: string | null;
  summary: SummaryRowLabel;
  // A list on the caller's own rows (empty when none), null on everyone else's.
  tags: TagView[] | null;
};

export type SourceCount = { kind: SourceKind; label: string; count: number };

// The Summary filter: '' is any. The server also accepts 'any'.
export type SummaryFilter = '' | 'has' | 'none' | 'failed';

// GET /api/recordings?q=&source=&owner=&summary=&tag=
export type RecordingsPage = {
  rows: RecordingRow[];
  sources: SourceCount[];
  total: number;
  totalDurationMs: number;
  isEmpty: boolean;
  owner: OwnerFilter;
  counts: { mine: number; sharedWithMe: number; all: number };
};

// K6: one span of the languages that were on while recording, and the recording's languages (null for a recording without spans).
export type LanguageSpan = { fromMs: number; timeLabel: string; label: string; shortLabel: string };

export type RecordingLanguages = {
  label: string;
  mixed: boolean;
  heardLabel: string | null;
  mainLabel: string;
  spans: LanguageSpan[];
};

// K2: a segment's index is stable (a split adds a row); speakerId is null when it has no speaker. K6: languageTag is "TH" on a line
// not in the main language of a mixed recording, else null.
export type TranscriptSegment = {
  index: number;
  startMs: number;
  endMs: number;
  timeLabel: string;
  text: string;
  speakerId: string | null;
  languageTag: string | null;
};

export type SpeakersState = 'none' | 'needs_audio' | 'queued' | 'running' | 'done' | 'failed';

export type SpeakerSample = { startMs: number; endMs: number; text: string };

// tint is 1-6 for the first six speakers and 0 (grey, numbered) above that.
export type SpeakerRow = {
  id: string;
  number: number;
  name: string | null;
  label: string;
  initials: string;
  tint: number;
  isYou: boolean;
  talkLabel: string;
  sharePct: number;
  lines: number;
  isShort: boolean;
  samples: SpeakerSample[];
  // Whether the owner's voice profile named this speaker. Only the recording's owner sees it.
  match: 'matched' | 'suggested' | null;
  // Why the name is there, when a colleague's or the owner's voice profile gave it. Null from an older server.
  matchTip: string | null;
  // Who "Not me" would take the name from: the owner's own match, a colleague's ("them"), or the viewer's ("me").
  unmatch: 'own' | 'them' | 'me' | null;
  unmatchLabel: string | null;
};

export type TimelineBlock = {
  speakerId: string;
  startMs: number;
  endMs: number;
  startLabel: string;
};

export type Speakers = {
  state: SpeakersState;
  progressPct: number | null;
  statusLabel: string | null;
  errorLabel: string | null;
  foundLabel: string | null;
  engineLabel: string | null;
  fixesLabel: string | null;
  shortLabel: string | null;
  rows: SpeakerRow[];
  timeline: TimelineBlock[];
  // SCR-861 C7: where the speakers were found ('phone' | 'server'; null = none yet) and its labels.
  source: 'phone' | 'server' | null;
  sourceTag: string | null;
  footerLabel: string | null;
  peopleLabel: string | null;
  peopleCount: number | null;
  // The line under the speakers that says where matched names come from. Null from an older server.
  matchNote: string | null;
};

// K3 requests
// PATCH /api/recordings/{id}/speakers/{speakerId}; null clears the name
export type NameSpeakerRequest = { name: string | null };
// POST /api/recordings/{id}/speakers/{speakerId}/merge
export type MergeSpeakerRequest = { intoSpeakerId: string };
// POST /api/recordings/{id}/segments/move; a null toSpeakerId makes a new speaker
export type MoveSegmentsRequest = { indexes: number[]; toSpeakerId: string | null };
// POST /api/recordings/{id}/segments/{index}/split; a null toSpeakerId makes a new speaker
export type SplitSegmentRequest = { atChar: number; toSpeakerId: string | null };
// POST /api/recordings/{id}/speakers/identify
export type IdentifyRequest = { keepFixes: boolean; expectedSpeakers: number | null };

// GET /api/speaker-names?q=
export type SpeakerName = { name: string; usedLabel: string };
export type SpeakerNames = { names: SpeakerName[] };

// GET /api/recordings/{id}, and the 200 of PATCH /api/recordings/{id}
export type PageAccess = 'owner' | 'viewer';

// K5: where the transcript came from. 'none' for every recording the phone transcribed.
export type TranscriptionState =
  'none' | 'waiting_audio' | 'queued' | 'running' | 'done' | 'failed';
export type TranscriptionStatus = {
  state: TranscriptionState;
  progressPct: number | null;
  queuePosition: number | null;
  statusLabel: string | null;
  errorLabel: string | null;
  modelLabel: string | null;
  whereLabel: string | null;
  modelNote: string | null;
  canRetry: boolean;
};

export type RecordingPage = {
  id: string;
  title: string;
  sourceKind: SourceKind;
  sourceLabel: string;
  recordedLabel: string;
  uploadedLabel: string | null; // null for a viewer
  copiedLabel: string | null;
  transcribedLabel: string | null;
  lengthLabel: string;
  durationMs: number;
  words: number;
  phoneName: string | null; // null for a viewer
  startedFromLockScreen: boolean;
  engine: string;
  language: string;
  languages: RecordingLanguages | null;
  audioUrl: string | null;
  audioLabel: string | null;
  segments: TranscriptSegment[];
  speakers: Speakers;
  access: PageAccess;
  ownerName: string;
  sharingLabel: string | null; // owner only
  sharedLabel: string | null; // viewer only
  canDownloadAudio: boolean; // owner only (D7)
  webhooks: RecordingWebhooks | null; // owner only
  summary: SummaryCard;
  cleanup: CleanupView;
  // SCR-1425: the person joined the training program and this is their recording with audio on the server.
  canCorrect: boolean;
  // While clean-up runs: "Cleaning up… You can correct lines when it's done." Otherwise null.
  correctWaitLabel: string | null;
  transcription: TranscriptionStatus;
};

// PATCH /api/recordings/{id}
export type RenameRequest = { title: string };

// GET /api/storage (Admin)
export type Storage = {
  audioLabel: string;
  recordings: number;
  freeLabel: string;
  retentionLabel: string;
};

export type TranscriptFormat = 'txt' | 'md' | 'srt' | 'vtt';
