// SCR-4 clean-up contracts as the phone reads them (C-CL2, C-CL4, C-S1). The goldens are in src/contracts/cleanup/ and
// src/contracts/cleanup-settings/. Nullable fields are typed by hand: a golden holds null for them.
export type CleanupState =
  'none' | 'off' | 'notSetUp' | 'queued' | 'running' | 'ready' | 'partial' | 'failed';

export type CleanupMode = 'verbatim' | 'light' | 'polished';
export type CleanupOpenIn = 'clean' | 'raw';

export type CleanupBannerKind =
  'running' | 'failed' | 'partFailed' | 'vocabularyChanged' | 'keptRaw' | 'off' | 'notSetUp';

export type CleanupActionKind = 'retry' | 'retryPart' | 'cleanUpAgain' | 'cleanUp' | 'setUp';

export interface CleanupAction {
  kind: CleanupActionKind;
  label: string;
  partIndex: number | null;
}

export interface CleanupBanner {
  kind: CleanupBannerKind;
  title: string;
  text: string;
  action: CleanupAction | null;
}

export interface CleanupProgress {
  partsDone: number;
  partsTotal: number;
  percent: number;
  label: string;
}

export interface CleanupCard {
  modeLabel: string;
  cleanedLabel: string;
  modelLabel: string;
  changesLabel: string;
  vocabularyLabel: string;
  keptRawLabel: string;
}

export interface CleanupFailedPart {
  partIndex: number;
  fromLabel: string;
  toLabel: string;
}

export interface CleanupModeOption {
  id: CleanupMode;
  label: string;
  description: string;
  isDefault: boolean;
}

export interface CleanupFix {
  start: number;
  end: number;
  heardAs: string;
  writeAs: string;
  listLabel: string;
}

export interface CleanSegment {
  index: number;
  startMs: number;
  timeLabel: string;
  text: string;
  paragraphStart: boolean;
  keptRaw: boolean;
  fixes: CleanupFix[];
}

// C-CL2: GET /api/recordings/{id}/cleanup. `segments` is null unless the state is ready or partial.
export interface CleanupView {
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
  segments: CleanSegment[] | null;
}

// C-CL4: POST /api/recordings/{id}/cleanup. Both fields are optional; an empty body runs the person's default mode.
export interface StartCleanupRequest {
  mode?: CleanupMode | null;
  partIndex?: number | null;
}

export interface CleanupModeInfo {
  id: CleanupMode;
  label: string;
  description: string;
  example: string;
}

// C-S1: GET and PUT /api/settings/cleanup.
export interface CleanupSettingsView {
  autoCleanUp: boolean;
  openIn: CleanupOpenIn;
  defaultMode: CleanupMode;
  modes: CleanupModeInfo[];
  rawExample: string;
  model: {
    state: 'working' | 'notSetUp';
    label: string;
    address: string | null;
    canEdit: boolean;
  };
  privacyNote: string;
}

export interface CleanupSettingsRequest {
  autoCleanUp?: boolean;
  openIn?: CleanupOpenIn;
  defaultMode?: CleanupMode;
}
