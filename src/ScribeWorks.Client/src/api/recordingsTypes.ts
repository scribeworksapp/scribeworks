import type { SummaryCard, SummaryRowLabel } from './summaryTypes';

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
  summary: SummaryRowLabel;
};

export type SourceCount = { kind: SourceKind; label: string; count: number };

// The Summary filter: '' is any. The server also accepts 'any'.
export type SummaryFilter = '' | 'has' | 'none' | 'failed';

// GET /api/recordings?q=&source=&summary=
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
  summary: SummaryCard;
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
