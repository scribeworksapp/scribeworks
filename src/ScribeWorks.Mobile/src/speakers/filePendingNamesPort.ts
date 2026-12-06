import { File, Paths } from 'expo-file-system';
import type { PendingName } from '../core/speakers/PendingNames';
import type { PendingNamesPort } from './storedPendingNames';

export function createFilePendingNamesPort(): PendingNamesPort {
  const file = () => new File(`${Paths.document.uri.replace(/\/$/, '')}/pending-names.json`);
  return {
    async load() {
      const f = file();
      if (!f.exists) return null;
      return JSON.parse(await f.text()) as PendingName[];
    },
    async save(items) {
      const f = file();
      if (!f.exists) f.create({ intermediates: true });
      await f.write(JSON.stringify(items));
    },
  };
}
