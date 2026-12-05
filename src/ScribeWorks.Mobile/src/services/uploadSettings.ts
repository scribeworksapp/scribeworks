import type { UploadSettings } from '../core/upload/UploadSettings';
import { createFakeUploadSettings } from '../core/upload/fakeUpload';

// TODO: replace with persisted settings
export function createUploadSettings(): UploadSettings {
  return createFakeUploadSettings();
}
