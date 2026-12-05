import type { RecordingsApi } from '../core/upload/RecordingsApi';
import { createFakeRecordingsApi } from '../core/upload/fakeUpload';

// TODO: replace with the HTTP client that sends the device bearer
export function createApi(): RecordingsApi {
  return createFakeRecordingsApi();
}
