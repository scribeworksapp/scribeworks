import type { SourceKind } from '../sources/types';
import type { Segment } from '../recordings/types';
import type { SummaryCard } from '../summary/types';
import type { SpeakerSegment, SpeakersView } from '../speakers/SpeakersApi';

// C1 request body. Dates are ISO 8601 with an offset.
export interface CreateRecordingRequest {
  sourceKind: SourceKind;
  sourceName: string;
  externalId: string;
  title: string;
  recordedAt: string;
  durationMs: number;
  phoneName: string;
  language: string;
  engine: string;
  segments: Segment[];
  // The recording's webhook opt-out: false keeps its events away from webhooks.
  sendToWebhooks: boolean;
}

// C3 /api/me.
export interface Me {
  signedIn: boolean;
  name: string | null;
  email: string | null;
  photoUrl: string | null;
  state: 'approved' | 'pending' | null;
  isAdmin: boolean;
}

// C4 as the phone reads it. The nullable fields are typed by hand: the golden's first row holds a null in every
// field that is null on either kind of row.
export type ServerRowAccess = 'owner' | 'view' | 'link';

export interface SharedRecordingRow {
  id: string;
  title: string;
  sourceKind: SourceKind;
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
}

// GET /api/recordings?owner=others
export interface SharedRecordingsPage {
  rows: SharedRecordingRow[];
  sources: { kind: SourceKind; label: string; count: number }[];
  total: number;
  totalDurationMs: number;
  isEmpty: boolean;
  owner: 'mine' | 'others' | 'all';
  counts: { mine: number; sharedWithMe: number; all: number };
}

export type ServerSegment = SpeakerSegment;

// GET /api/recordings/{id}. A viewer's page has null uploadedLabel and phoneName.
export interface ServerRecordingPage {
  id: string;
  title: string;
  sourceKind: SourceKind;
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
  audioUrl: string | null;
  audioLabel: string | null;
  segments: ServerSegment[];
  speakers: SpeakersView;
  access: 'owner' | 'viewer';
  ownerName: string;
  sharingLabel: string | null;
  sharedLabel: string | null;
  canDownloadAudio: boolean;
  // The web's webhooks box (H5), the owner's only: null for a viewer. The phone doesn't show it.
  webhooks: unknown;
  // The summary card (SCR-3). The phone reads its own recordings' summaries with getSummary; summaries are the owner's.
  summary: SummaryCard;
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
  putAudio(id: string, uri: string, mimeType: string): Promise<void>;
  me(): Promise<Me>;
  // C1: GET /api/recordings/{id}/summary. A 404 is an ApiFailure of kind client.
  getSummary(serverId: string): Promise<SummaryCard>;
  // Recordings other people shared with this person (C7).
  listShared(): Promise<SharedRecordingsPage>;
  // 404 is ApiFailure('client', 404).
  getRecording(id: string): Promise<ServerRecordingPage>;
  // The stream URL with the bearer header, for the player. Never download=1 (D7).
  audioSource(id: string): { uri: string; headers: Record<string, string> };
}
