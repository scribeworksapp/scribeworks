import { File, Paths } from 'expo-file-system';
import type { SpeakerSettingsValue } from '../core/speakers/SpeakerSettings';
import type { SpeakerSettingsPort } from './storedSpeakerSettings';

export function createFileSpeakerSettingsPort(): SpeakerSettingsPort {
  const file = () => new File(`${Paths.document.uri.replace(/\/$/, '')}/speaker-settings.json`);
  return {
    async load() {
      const f = file();
      if (!f.exists) return null;
      return JSON.parse(await f.text()) as Partial<SpeakerSettingsValue>;
    },
    async save(value) {
      const f = file();
      if (!f.exists) f.create({ intermediates: true });
      await f.write(JSON.stringify(value));
    },
  };
}
