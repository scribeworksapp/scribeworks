// C-CL1 to C-CL5: clean-up of a recording's transcript. Labels are pre-formatted by the server; no Date objects in
// the SPA. Mirrors src/contracts/cleanup/*.json.
export type CleanupState =
  'none' | 'off' | 'notSetUp' | 'queued' | 'running' | 'ready' | 'partial' | 'failed';

export type CleanupMode = 'verbatim' | 'light' | 'polished';

// Which transcript a recording opens in, and which one the page shows.
export type CleanupOpenIn = 'clean' | 'raw';
export type CleanupViewName = 'clean' | 'changes' | 'raw';

export type CleanupProgress = {
  partsDone: number;
  partsTotal: number;
  percent: number;
  label: string;
};

export type CleanupActionKind = 'retry' | 'retryPart' | 'cleanUpAgain' | 'cleanUp' | 'setUp';

export type CleanupBannerKind =
  'running' | 'failed' | 'partFailed' | 'vocabularyChanged' | 'keptRaw' | 'off' | 'notSetUp';

export type CleanupAction = {
  kind: CleanupActionKind;
  label: string;
  // Set for retryPart only.
  partIndex: number | null;
};

export type CleanupBanner = {
  kind: CleanupBannerKind;
  title: string;
  text: string;
  action: CleanupAction | null;
};

export type CleanupCard = {
  modeLabel: string;
  cleanedLabel: string;
  modelLabel: string;
  changesLabel: string;
  vocabularyLabel: string;
  keptRawLabel: string;
};

export type CleanupFailedPart = { partIndex: number; fromLabel: string; toLabel: string };

export type CleanupModeOption = {
  id: CleanupMode;
  label: string;
  description: string;
  isDefault: boolean;
};

export type CleanupFix = {
  start: number;
  end: number;
  heardAs: string;
  writeAs: string;
  listLabel: string;
};

export type CleanupSegment = {
  index: number;
  startMs: number;
  timeLabel: string;
  text: string;
  paragraphStart: boolean;
  keptRaw: boolean;
  fixes: CleanupFix[];
};

// GET /api/recordings/{id}/cleanup, and `cleanup` on the recording page. segments is filled for ready and partial only.
export type CleanupView = {
  state: CleanupState;
  mode: CleanupMode | null;
  defaultMode: CleanupMode;
  openIn: CleanupOpenIn;
  pillLabel: string;
  progress: CleanupProgress | null;
  banner: CleanupBanner | null;
  card: CleanupCard | null;
  failedParts: CleanupFailedPart[];
  modes: CleanupModeOption[];
  segments: CleanupSegment[] | null;
};

// C-CL3
export type DiffKind = 'same' | 'removed' | 'added' | 'vocab';

export type ChangesToken = { text: string; kind: DiffKind; heardAs: string | null };
export type ChangesSegment = {
  index: number;
  startMs: number;
  timeLabel: string;
  tokens: ChangesToken[];
};
export type ChangesLegendItem = { kind: DiffKind; label: string };
export type ChangesView = { segments: ChangesSegment[]; legend: ChangesLegendItem[] };

// C-CL4: POST /api/recordings/{id}/cleanup. Both fields optional; partIndex retries one failed part.
export type CleanupRequest = { mode?: CleanupMode | null; partIndex?: number | null };

// C-CL5
export type TranscriptVersion = 'raw' | 'clean';
