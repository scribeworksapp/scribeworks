import { File, Paths } from 'expo-file-system';
import type { HapticsSettingsPort } from './storedHapticsSettings';

export function createFileHapticsSettingsPort(): HapticsSettingsPort {
  const file = () => new File(`${Paths.document.uri.replace(/\/$/, '')}/haptics-settings.json`);
  return {
    async load() {
      const f = file();
      if (!f.exists) return null;
      return JSON.parse(await f.text()) as { enabled?: boolean };
    },
    async save(value) {
      const f = file();
      if (!f.exists) f.create({ intermediates: true });
      await f.write(JSON.stringify(value));
    },
  };
}
