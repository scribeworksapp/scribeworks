import { Directory, File, Paths } from 'expo-file-system';
import type { HeadStartFiles } from './fileHeadStartStore';

export function createExpoHeadStartFiles(): HeadStartFiles {
  const dir = () => new Directory(`${Paths.document.uri.replace(/\/$/, '')}/head-starts`);
  const file = (name: string) => new File(dir(), name);
  return {
    async read(name) {
      const f = file(name);
      return f.exists ? f.text() : null;
    },
    async write(name, text) {
      const d = dir();
      if (!d.exists) d.create({ intermediates: true });
      const f = file(name);
      if (!f.exists) f.create({ intermediates: true });
      await f.write(text);
    },
    async move(from, to) {
      await file(from).move(file(to), { overwrite: true });
    },
    async remove(name) {
      const f = file(name);
      if (f.exists) f.delete();
    },
    async names() {
      const d = dir();
      return d.exists ? d.list().map((entry) => entry.name) : [];
    },
  };
}
