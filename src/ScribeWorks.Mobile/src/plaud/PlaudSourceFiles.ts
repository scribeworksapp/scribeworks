import { Directory, File, Paths } from 'expo-file-system';
import type { CopyFiles } from './PlaudSource';

const CHUNK = 256 * 1024;

// The copy's files in the app's document folder: recordings/plaud/<serial>-<session>.part and .opus.
export function createExpoCopyFiles(): CopyFiles {
  const folder = () => {
    const directory = new Directory(`${Paths.document.uri}recordings/plaud/`);
    directory.create({ intermediates: true, idempotent: true });
    return directory.uri;
  };
  return {
    uriFor: (name, extension) => `${folder()}${name}.${extension}`,
    async size(uri) {
      const file = new File(uri);
      return file.exists ? file.size : 0;
    },
    async append(uri, bytes) {
      const file = new File(uri);
      if (!file.exists) file.create({ intermediates: true });
      const handle = file.open();
      try {
        handle.offset = handle.size ?? 0;
        await handle.writeBytes(bytes);
      } finally {
        handle.close();
      }
    },
    async *read(uri) {
      const handle = new File(uri).open();
      try {
        for (;;) {
          const bytes = await handle.readBytes(CHUNK);
          if (bytes.length === 0) return;
          yield bytes;
        }
      } finally {
        handle.close();
      }
    },
    async head(uri, length) {
      const handle = new File(uri).open();
      try {
        return await handle.readBytes(length);
      } finally {
        handle.close();
      }
    },
    async partFiles(prefix) {
      const directory = new Directory(folder());
      return directory
        .list()
        .filter((entry) => entry instanceof File)
        .filter((file) => file.name.startsWith(prefix) && file.name.endsWith('.part'))
        .map((file) => file.uri);
    },
    async remove(uri) {
      const file = new File(uri);
      if (file.exists) file.delete();
    },
  };
}
