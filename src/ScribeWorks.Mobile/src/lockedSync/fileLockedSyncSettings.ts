import { File, Paths } from 'expo-file-system';
import type { LockedSyncSettingsValue } from '../core/lockedSync/LockedSyncSettings';
import type { LockedSyncSettingsPort } from './storedLockedSyncSettings';

export function createFileLockedSyncSettingsPort(): LockedSyncSettingsPort {
  const file = () => new File(`${Paths.document.uri.replace(/\/$/, '')}/locked-sync-settings.json`);
  return {
    async load() {
      const f = file();
      if (!f.exists) return null;
      return JSON.parse(await f.text()) as Partial<LockedSyncSettingsValue>;
    },
    async save(value) {
      const f = file();
      if (!f.exists) f.create({ intermediates: true });
      await f.write(JSON.stringify(value));
    },
  };
}
