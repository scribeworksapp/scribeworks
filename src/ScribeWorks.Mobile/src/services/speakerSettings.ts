import { createFileSpeakerSettingsPort } from '../speakers/fileSpeakerSettingsPort';
import {
  createStoredSpeakerSettings,
  type StoredSpeakerSettings,
} from '../speakers/storedSpeakerSettings';

export function createSpeakerSettings(): StoredSpeakerSettings {
  return createStoredSpeakerSettings(createFileSpeakerSettingsPort());
}
