import { File, FileMode } from 'expo-file-system';
import type { LiveAudioFiles } from './liveAudioReader';

// The copy of the recording in progress, opened read only.
export const expoLiveAudioFiles: LiveAudioFiles = {
  async open(uri) {
    const handle = new File(uri).open(FileMode.ReadOnly);
    return {
      async read(offset, length) {
        handle.offset = offset;
        const out = new Uint8Array(length);
        let filled = 0;
        while (filled < length) {
          const bytes = await handle.readBytes(length - filled);
          if (bytes.length === 0) break;
          out.set(bytes, filled);
          filled += bytes.length;
        }
        return out.subarray(0, filled);
      },
      close: () => handle.close(),
    };
  },
};
