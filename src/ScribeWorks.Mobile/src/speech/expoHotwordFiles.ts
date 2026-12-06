import { File } from 'expo-file-system';
import type { HotwordFiles } from './hotwords';

// The recogniser gets plain paths, so these take plain paths too.
const fileAt = (path: string) => new File(`file://${path}`);

export const expoHotwordFiles: HotwordFiles = {
  exists: async (path) => fileAt(path).exists,
  read: async (path) => fileAt(path).text(),
  write: async (path, text) => {
    const file = fileAt(path);
    if (!file.exists) file.create();
    await file.write(text);
  },
};
