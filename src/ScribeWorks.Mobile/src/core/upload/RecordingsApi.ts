import type { OrUnknown } from '../compat/known';
import type { SourceKind } from '../sources/types';
import type { Segment } from '../recordings/types';
import type { LanguageSpan } from '../languages/spans';
import type { SummaryCard, TagView } from '../summary/types';
import type { SpeakerSegment, SpeakersView } from '../speakers/SpeakersApi';
import type {
  CleanupSettingsRequest,
  CleanupSettingsView,
  CleanupView,
  StartCleanupRequest,
} from '../cleanup/types';
import type {
  AddTermRequest,
  AddTermResult,
  AffectedView,
  PhoneVocabularyView,
  TermRowView,
  UpdateTermRequest,
} from '../vocabulary/types';

// C5: what the phone found. Turns carry the joined (global) speaker number; nothing else about the voices leaves the phone.
export interface PhoneSpeakerTurn {
  startMs: number;
  endMs: number;
  speaker: number;
}

export interface PhoneSpeakerName {
  number: number;
  name: string;
}

// C5/C6: the phone's guess at which speaker is its owner. Never a voice print.
export interface PhoneOwnerHint {
  number: number;
  score: number;
  modelSha: string;
}

export interface PhoneSpeakersBlock {
  engine: string;
  // The People count the person set, or null for Auto.
  expected: number | null;
  count: number;
  names: PhoneSpeakerName[];
  turns: PhoneSpeakerTurn[];
  // The phone's owner guess, or null when it has none. The key is always sent.
  owner: PhoneOwnerHint | null;
}

// C6 request body: PUT /api/recordings/{id}/speakers/phone. segments[i] is the joined speaker of line i (null: none found).
export interface PhoneSpeakersRequest {
  phoneName: string;
  speakers: PhoneSpeakersBlock;
  segments: (number | null)[];
}

// SCR-1425 C2 (D32): how the transcript was made, for everyone, with the first upload and with Transcribe again. Each field
// is sent only when the phone knows it. finishedAt is ISO 8601 with an offset.
export interface TranscriptionDetails {
  modelFileVersion?: string;
  appVersion?: string;
  osVersion?: string;
  finishedAt?: string;
  transcribingMs?: number;
  heatPauses?: number;
  batteryPauses?: number;
  vocabularyHints?: boolean;
}

// C1 request body. Dates are ISO 8601 with an offset.
export interface CreateRecordingRequest {
  sourceKind: SourceKind;
  sourceName: string;
  externalId: string;
  title: string;
  recordedAt: string;
  durationMs: number;
  phoneName: string;
  // Absent when the server transcribes (transcribeOn); the server then fills them in.
  language?: string;
  engine?: string;
  segments: Segment[];
  // The recording's webhook opt-out: false keeps its events away from webhooks.
  sendToWebhooks: boolean;
  // Sent only when the recording has marks.
  bookmarksMs?: number[];
  // Sent only for a recording started from the lock screen.
  startedFrom?: 'lockScreen';
  // C5: sent only when the phone found speakers; each segment then carries its speaker.
  speakers?: PhoneSpeakersBlock;
  // The languages on while recording (K6); sent only when the recording has them.
  languages?: LanguageSpan[];
  // D32: sent when the phone has details of the transcription.
  transcription?: TranscriptionDetails;
  // SCR-1557 K3: the server transcribes this one. Segments are then empty and there are no speakers.
  transcribeOn?: { where: 'server'; model: string };
}

// K7 request body: PUT /api/recordings/{id}/transcript. Replaces the uploaded transcript of a recording.
export interface ReplaceTranscriptRequest {
  phoneName: string;
  language: string;
  engine: string;
  transcribedAt: string;
  languages: LanguageSpan[];
  segments: Segment[];
  speakers?: PhoneSpeakersBlock;
  // D32: sent when the phone has details of the transcription.
  transcription?: TranscriptionDetails;
}

// C3 /api/me.
export interface Me {
  signedIn: boolean;
  name: string | null;
  email: string | null;
  photoUrl: string | null;
  state: OrUnknown<'approved' | 'pending' | 'rejected'> | null;
  isAdmin: boolean;
}

// SCR-1557 K5: where the server's own transcription of a recording stands. 'none' for a recording the phone transcribed.
export const serverTranscriptionStates = [
  'none',
  'waiting_audio',
  'queued',
  'running',
  'done',
  'failed',
] as const;

export interface ServerTranscriptionStatus {
  state: OrUnknown<(typeof serverTranscriptionStates)[number]>;
  progressPct: number | null;
  queuePosition: number | null;
  statusLabel: string | null;
  errorLabel: string | null;
  modelLabel: string | null;
  whereLabel: string | null;
  // Says why a model other than the asked one ran (S2, S3).
  modelNote: string | null;
  canRetry: boolean;
}

// C4 as the phone reads it. The nullable fields are typed by hand: the golden's first row holds a null in every
// field that is null on either kind of row.
export const serverRowAccesses = ['owner', 'view', 'link'] as const;
export type ServerRowAccess = OrUnknown<(typeof serverRowAccesses)[number]>;

// The kinds this build can name; the server may add more. A reply holds OrUnknown<SourceKind>, a request SourceKind.
export const serverSourceKinds: readonly SourceKind[] = ['mic', 'file', 'plaud'];

export const serverPageAccesses = ['owner', 'viewer'] as const;

export interface SharedRecordingRow {
  id: string;
  title: string;
  sourceKind: OrUnknown<SourceKind>;
  sourceLabel: string;
  recordedLabel: string;
  lengthLabel: string;
  words: number;
  phoneName: string | null;
  hasAudio: boolean;
  ownerName: string;
  ownerPhotoUrl: string | null;
  access: ServerRowAccess;
  sharingLabel: string | null;
  sharedLabel: string | null;
  // The web's summary pill (SCR-3). The phone doesn't show it.
  summary: { kind: string; label: string };
  // The owner's tags on their own rows, null on shared ones. The phone shows them on the summary card only.
  tags?: TagView[] | null;
  startedFromLockScreen: boolean;
}

// What the phone reads of a row of GET /api/recordings?owner=mine.
export type ServerTitle = Pick<SharedRecordingRow, 'id' | 'title'>;

// GET /api/recordings?owner=others
export interface SharedRecordingsPage {
  rows: SharedRecordingRow[];
  sources: { kind: OrUnknown<SourceKind>; label: string; count: number }[];
  total: number;
  totalDurationMs: number;
  isEmpty: boolean;
  owner: 'mine' | 'others' | 'all';
  counts: { mine: number; sharedWithMe: number; all: number };
}

export type ServerSegment = SpeakerSegment;

// The languages of a recording, as its page labels them (K6): null for a recording without spans.
export interface ServerRecordingLanguages {
  label: string;
  mixed: boolean;
  heardLabel: string | null;
  mainLabel: string;
  spans: { fromMs: number; timeLabel: string; label: string; shortLabel: string }[];
}

// GET /api/recordings/{id}. A viewer's page has null uploadedLabel and phoneName.
export interface ServerRecordingPage {
  id: string;
  title: string;
  sourceKind: OrUnknown<SourceKind>;
  sourceLabel: string;
  recordedLabel: string;
  uploadedLabel: string | null;
  copiedLabel: string | null;
  transcribedLabel: string | null;
  lengthLabel: string;
  durationMs: number;
  words: number;
  phoneName: string | null;
  engine: string;
  language: string;
  // An older server sends none.
  languages?: ServerRecordingLanguages | null;
  audioUrl: string | null;
  audioLabel: string | null;
  segments: ServerSegment[];
  speakers: SpeakersView;
  access: OrUnknown<(typeof serverPageAccesses)[number]>;
  ownerName: string;
  sharingLabel: string | null;
  sharedLabel: string | null;
  canDownloadAudio: boolean;
  startedFromLockScreen: boolean;
  // The web's webhooks box (H5), the owner's only: null for a viewer. The phone doesn't show it.
  webhooks: unknown;
  // The summary card (SCR-3). The phone reads its own recordings' summaries with getSummary; summaries are the owner's.
  summary: SummaryCard;
  // The clean-up view (C-CL1): the viewer's own default mode and open-in setting, and the recording's state.
  cleanup: CleanupView;
  // SCR-1425: the web's Correct. The phone never edits a transcript (D1), so it reads neither.
  canCorrect: boolean;
  correctWaitLabel: string | null;
  // SCR-1557 K5. An older server sends none; readRecordingPage then fills in 'none'.
  transcription: ServerTranscriptionStatus;
}

export type ApiFailureKind =
  'offline' | 'unauthorized' | 'pending' | 'rejected' | 'server' | 'client';

export class ApiFailure extends Error {
  readonly kind: ApiFailureKind;
  readonly status?: number;

  constructor(kind: ApiFailureKind, status?: number, message = `Request failed: ${kind}`) {
    super(message);
    this.name = 'ApiFailure';
    this.kind = kind;
    this.status = status;
  }
}

export interface RecordingsApi {
  // 201 gives created: true, 200 (same user, source kind and external id) gives created: false.
  createRecording(request: CreateRecordingRequest): Promise<{ id: string; created: boolean }>;
  // C6: PUT /api/recordings/{id}/speakers/phone, 204. A 409 or a network failure is an ApiFailure.
  putPhoneSpeakers(serverId: string, body: PhoneSpeakersRequest): Promise<void>;
  // K7: PUT /api/recordings/{id}/transcript, 204. A 409 (transcript_busy) is an ApiFailure of kind server, so the
  // upload stage tries again; a 404 is kind client.
  replaceTranscript(serverId: string, request: ReplaceTranscriptRequest): Promise<void>;
  putAudio(id: string, uri: string, mimeType: string): Promise<void>;
  me(): Promise<Me>;
  // C1: GET /api/recordings/{id}/summary. A 404 is an ApiFailure of kind client.
  getSummary(serverId: string): Promise<SummaryCard>;
  // The person's own recordings by their names on the server (SCR-1604).
  listMine(): Promise<ServerTitle[]>;
  // Recordings other people shared with this person (C7).
  listShared(): Promise<SharedRecordingsPage>;
  // 404 is ApiFailure('client', 404).
  getRecording(id: string): Promise<ServerRecordingPage>;
  // The stream URL with the bearer header, for the player. Never download=1 (D7).
  audioSource(id: string): { uri: string; headers: Record<string, string> };
  // C-CL2: GET /api/recordings/{id}/cleanup. 404 is ApiFailure('client', 404).
  getCleanup(serverId: string): Promise<CleanupView>;
  // C-CL4: POST /api/recordings/{id}/cleanup, 202 with the view. A 409 (no AI model set up) has no code in its body, so
  // it is ApiFailure('client', 409) and callers tell it by status.
  startCleanup(serverId: string, request?: StartCleanupRequest): Promise<CleanupView>;
  // C-V7: GET /api/vocabulary/phone, the merged list the phone syncs.
  getPhoneVocabulary(): Promise<PhoneVocabularyView>;
  // C-V2: POST /api/vocabulary (201).
  addTerm(request: AddTermRequest): Promise<AddTermResult>;
  // C-V2: PUT /api/vocabulary/{id}.
  updateTerm(id: string, request: UpdateTermRequest): Promise<TermRowView>;
  // C-V3: GET /api/vocabulary/affected?heard=..&exclude=.. : the person's other recordings that say these forms.
  getAffected(heard: string[], excludeRecordingId?: string): Promise<AffectedView>;
  // C-S1: GET and PUT /api/settings/cleanup. The PUT changes only the fields sent.
  getCleanupSettings(): Promise<CleanupSettingsView>;
  putCleanupSettings(patch: CleanupSettingsRequest): Promise<CleanupSettingsView>;
}
