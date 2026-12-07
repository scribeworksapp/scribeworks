import { Directory, File, Paths } from 'expo-file-system';
import type { WindowFiles } from './fileWindowStore';

export function createExpoWindowFiles(): WindowFiles {
  const dir = () => new Directory(`${Paths.document.uri.replace(/\/$/, '')}/speaker-windows`);
  const file = (id: string) => new File(dir(), `${id}.json`);
  return {
    async read(id) {
      const f = file(id);
      return f.exists ? f.text() : null;
    },
    async write(id, text) {
      const d = dir();
      if (!d.exists) d.create({ intermediates: true });
      const f = file(id);
      if (!f.exists) f.create({ intermediates: true });
      await f.write(text);
    },
    async remove(id) {
      const f = file(id);
      if (f.exists) f.delete();
    },
  };
}
