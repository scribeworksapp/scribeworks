import type { SpeakerSettings } from '../core/speakers/SpeakerSettings';
import { createFileSpeakerSettingsPort } from '../speakers/fileSpeakerSettingsPort';
import { createStoredSpeakerSettings } from '../speakers/storedSpeakerSettings';

export function createSpeakerSettings(): SpeakerSettings {
  return createStoredSpeakerSettings(createFileSpeakerSettingsPort());
}
