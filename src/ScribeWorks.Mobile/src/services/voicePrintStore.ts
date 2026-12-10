import type { VoicePrintStore } from '../core/voice/VoicePrintStore';
import { createFakeVoicePrintStore } from '../core/voice/fakeVoicePrintStore';

// TODO: keep the print in secure storage, readable after the first unlock and never backed up.
export function createVoicePrintStore(): VoicePrintStore {
  return createFakeVoicePrintStore();
}
