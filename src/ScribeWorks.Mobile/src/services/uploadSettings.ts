import type { UploadSettings } from '../core/upload/UploadSettings';
import { createFileUploadSettingsPort } from '../upload/fileUploadSettings';
import { createStoredUploadSettings } from '../upload/storedUploadSettings';

export function createUploadSettings(): UploadSettings {
  return createStoredUploadSettings(createFileUploadSettingsPort());
}
