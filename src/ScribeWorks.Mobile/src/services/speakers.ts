import { createFakeSpeakersApi } from '../core/speakers/fakeSpeakersApi';
import type { SpeakersApi } from '../core/speakers/SpeakersApi';

export function createSpeakers(): SpeakersApi {
  // TODO: the HTTP client for the server's speakers calls replaces this fake.
  return createFakeSpeakersApi();
}
