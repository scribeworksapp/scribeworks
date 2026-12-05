import { File, Paths } from 'expo-file-system';
import type { UploadSettingsValue } from '../core/upload/UploadSettings';
import type { UploadSettingsPort } from './storedUploadSettings';

export function createFileUploadSettingsPort(): UploadSettingsPort {
  const file = () => new File(`${Paths.document.uri.replace(/\/$/, '')}/upload-settings.json`);
  return {
    async load() {
      const f = file();
      if (!f.exists) return null;
      return JSON.parse(await f.text()) as Partial<UploadSettingsValue>;
    },
    async save(value) {
      const f = file();
      if (!f.exists) f.create({ intermediates: true });
      await f.write(JSON.stringify(value));
    },
  };
}
