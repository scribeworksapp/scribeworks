import { File, Paths } from 'expo-file-system';
import type { HeadStartSettingsValue } from '../core/headStart/HeadStartSettings';
import type { HeadStartSettingsPort } from './storedHeadStartSettings';

export function createFileHeadStartSettingsPort(): HeadStartSettingsPort {
  const file = () => new File(`${Paths.document.uri.replace(/\/$/, '')}/head-start-settings.json`);
  return {
    async load() {
      const f = file();
      if (!f.exists) return null;
      return JSON.parse(await f.text()) as Partial<HeadStartSettingsValue>;
    },
    async save(value) {
      const f = file();
      if (!f.exists) f.create({ intermediates: true });
      await f.write(JSON.stringify(value));
    },
  };
}
