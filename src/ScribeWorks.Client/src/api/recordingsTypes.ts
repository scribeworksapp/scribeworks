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
  hasAudio: boolean;
  ownerName: string;
  ownerPhotoUrl: string | null;
  access: RowAccess;
  // Own rows carry sharingLabel, others' rows carry sharedLabel; the other is null.
  sharingLabel: string | null;
  sharedLabel: string | null;
};

export type SourceCount = { kind: SourceKind; label: string; count: number };

// GET /api/recordings?q=&source=&owner=
export type RecordingsPage = {
  rows: RecordingRow[];
  sources: SourceCount[];
  total: number;
  totalDurationMs: number;
  isEmpty: boolean;
  owner: OwnerFilter;
  counts: { mine: number; sharedWithMe: number; all: number };
};

export type TranscriptSegment = { startMs: number; timeLabel: string; text: string };

// GET /api/recordings/{id}, and the 200 of PATCH /api/recordings/{id}
export type PageAccess = 'owner' | 'viewer';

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
  words: number;
  phoneName: string | null; // null for a viewer
  engine: string;
  language: string;
  audioUrl: string | null;
  audioLabel: string | null;
  segments: TranscriptSegment[];
  access: PageAccess;
  ownerName: string;
  sharingLabel: string | null; // owner only
  sharedLabel: string | null; // viewer only
  canDownloadAudio: boolean; // owner only (D7)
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
