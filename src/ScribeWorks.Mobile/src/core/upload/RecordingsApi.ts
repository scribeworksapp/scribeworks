import type { SourceKind } from '../sources/types';
import type { Segment } from '../recordings/types';
import type { SummaryCard } from '../summary/types';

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
  // Optional in C1. A PUT of the audio follows, so the server holds recording.uploaded until it lands (default false).
  audioFollows?: boolean;
  // The recording's webhook opt-out: false keeps its events away from webhooks (default true).
  sendToWebhooks?: boolean;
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
}
