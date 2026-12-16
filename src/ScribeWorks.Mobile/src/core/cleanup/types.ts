// SCR-4 clean-up contracts as the phone reads them (C-CL2, C-CL4, C-S1). The goldens are in src/contracts/cleanup/ and
// src/contracts/cleanup-settings/. Nullable fields are typed by hand: a golden holds null for them.
import type { OrUnknown } from '../compat/known';

// Each closed set the server sends is listed here, so readCleanup can turn any other value into 'unknown' (see
// compat/known). The request types use the closed types, which never hold 'unknown'.
export const cleanupStates = [
  'none',
  'off',
  'notSetUp',
  'queued',
  'running',
  'waiting',
  'ready',
  'partial',
  'failed',
] as const;
export type CleanupState = (typeof cleanupStates)[number];

export const cleanupModes = ['verbatim', 'light', 'polished'] as const;
export type CleanupMode = (typeof cleanupModes)[number];

export const cleanupOpenIns = ['clean', 'raw'] as const;
export type CleanupOpenIn = (typeof cleanupOpenIns)[number];

export const cleanupBannerKinds = [
  'running',
  'failed',
  'partFailed',
  'vocabularyChanged',
  'keptRaw',
  'off',
  'notSetUp',
] as const;
export type CleanupBannerKind = (typeof cleanupBannerKinds)[number];

export const cleanupActionKinds = [
  'retry',
  'retryPart',
  'cleanUpAgain',
  'cleanUp',
  'setUp',
] as const;
export type CleanupActionKind = (typeof cleanupActionKinds)[number];

export const cleanupModelStates = ['working', 'notSetUp'] as const;

export interface CleanupAction {
  kind: OrUnknown<CleanupActionKind>;
  label: string;
  partIndex: number | null;
}

export interface CleanupBanner {
  kind: OrUnknown<CleanupBannerKind>;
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
  id: OrUnknown<CleanupMode>;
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
  state: OrUnknown<CleanupState>;
  mode: OrUnknown<CleanupMode> | null;
  defaultMode: OrUnknown<CleanupMode>;
  openIn: OrUnknown<CleanupOpenIn>;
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
  id: OrUnknown<CleanupMode>;
  label: string;
  description: string;
  example: string;
  // Set by readCleanupSettings: this is the mode the reply names as the default, whatever its id became. Lets a mode
  // this build doesn't know be picked out by its label.
  isDefault?: boolean;
}

// C-S1: GET and PUT /api/settings/cleanup.
export interface CleanupSettingsView {
  autoCleanUp: boolean;
  openIn: OrUnknown<CleanupOpenIn>;
  defaultMode: OrUnknown<CleanupMode>;
  modes: CleanupModeInfo[];
  rawExample: string;
  model: {
    state: OrUnknown<(typeof cleanupModelStates)[number]>;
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
