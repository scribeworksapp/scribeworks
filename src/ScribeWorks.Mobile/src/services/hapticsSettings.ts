import type { HapticsSettings } from '../core/haptics/HapticsSettings';
import { createFileHapticsSettingsPort } from '../haptics/fileHapticsSettings';
import { createStoredHapticsSettings } from '../haptics/storedHapticsSettings';

export function createHapticsSettings(): HapticsSettings {
  return createStoredHapticsSettings(createFileHapticsSettingsPort());
}
