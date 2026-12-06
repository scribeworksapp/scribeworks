// C-S1: clean-up settings. Mirrors src/contracts/cleanup-settings/*.json.
import type { CleanupMode, CleanupOpenIn } from './cleanupTypes';

export type CleanupModeExample = {
  id: CleanupMode;
  label: string;
  description: string;
  example: string;
};

export type CleanupModelState = 'working' | 'notSetUp';

// GET and PUT /api/settings/cleanup
export type CleanupSettings = {
  autoCleanUp: boolean;
  openIn: CleanupOpenIn;
  defaultMode: CleanupMode;
  modes: CleanupModeExample[];
  rawExample: string;
  model: { state: CleanupModelState; label: string; address: string | null; canEdit: boolean };
  privacyNote: string;
};

// Only the fields sent change.
export type SaveCleanupSettingsRequest = {
  autoCleanUp?: boolean;
  openIn?: CleanupOpenIn;
  defaultMode?: CleanupMode;
};
