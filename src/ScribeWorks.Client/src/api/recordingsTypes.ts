import type { RecordingWebhooks } from './webhooksTypes';

// C2: recordings on the web. Labels are pre-formatted by the server; no Date objects in the SPA.
export type SourceKind = 'mic' | 'file' | 'plaud';

export type RecordingRow = {
  id: string;
  title: string;
  sourceKind: SourceKind;
  sourceLabel: string;
  recordedLabel: string;
  lengthLabel: string;
  words: number;
  phoneName: string | null;
  hasAudio: boolean;
};

export type SourceCount = { kind: SourceKind; label: string; count: number };

// GET /api/recordings?q=&source=
export type RecordingsPage = {
  rows: RecordingRow[];
  sources: SourceCount[];
  total: number;
  totalDurationMs: number;
  isEmpty: boolean;
};

export type TranscriptSegment = { startMs: number; timeLabel: string; text: string };

// GET /api/recordings/{id}, and the 200 of PATCH /api/recordings/{id}
export type RecordingPage = {
  id: string;
  title: string;
  sourceKind: SourceKind;
  sourceLabel: string;
  recordedLabel: string;
  uploadedLabel: string;
  copiedLabel: string | null;
  transcribedLabel: string | null;
  lengthLabel: string;
  words: number;
  phoneName: string | null;
  engine: string;
  language: string;
  audioUrl: string | null;
  audioLabel: string | null;
  segments: TranscriptSegment[];
  webhooks: RecordingWebhooks;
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
