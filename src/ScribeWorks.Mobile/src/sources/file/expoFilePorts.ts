import { createAudioPlayer } from 'expo-audio';
import { randomUUID } from 'expo-crypto';
import { getDocumentAsync } from 'expo-document-picker';
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import type { FilePorts } from './fileSource';

const DURATION_TIMEOUT_MS = 10_000;

function importsDirectory(): Directory {
  const directory = new Directory(Paths.document, 'imports');
  if (!directory.exists) directory.create({ intermediates: true });
  return directory;
}

// The file source's platform edges over expo-document-picker, expo-file-system and expo-audio.
export function createExpoFilePorts(): FilePorts {
  return {
    pick: async () => {
      const result = await getDocumentAsync({
        type: ['audio/*', 'application/ogg'],
        copyToCacheDirectory: false,
        multiple: false,
      });
      const asset = result.canceled ? null : result.assets[0];
      return asset ? { uri: asset.uri, name: asset.name, mimeType: asset.mimeType } : null;
    },
    copyIntoStorage: async (picked) => {
      const target = new File(importsDirectory(), `${randomUUID()}-${picked.name}`);
      new File(picked.uri).copy(target);
      return {
        uri: target.uri,
        size: target.size,
        modifiedAtMs: target.modificationTime ?? null,
      };
    },
    readHead: async (uri, length) => {
      const handle = new File(uri).open(FileMode.ReadOnly);
      try {
        return await handle.readBytes(length);
      } finally {
        handle.close();
      }
    },
    durationMs: (uri) =>
      new Promise<number>((resolve, reject) => {
        const player = createAudioPlayer({ uri });
        const finish = (settle: () => void) => {
          clearTimeout(timer);
          subscription.remove();
          player.remove();
          settle();
        };
        const timer = setTimeout(
          () => finish(() => reject(new Error('Timed out reading the length'))),
          DURATION_TIMEOUT_MS,
        );
        const subscription = player.addListener('playbackStatusUpdate', (status) => {
          if (status.isLoaded && status.duration > 0) {
            finish(() => resolve(status.duration * 1000));
          }
        });
      }),
    sha256Hex: async (bytes) => {
      // Loaded on first use: @noble/hashes is ESM only, which screen specs under Jest cannot import up front.
      const { sha256 } = await import('@noble/hashes/sha2.js');
      const { bytesToHex } = await import('@noble/hashes/utils.js');
      return bytesToHex(sha256(bytes));
    },
    remove: async (uri) => {
      const file = new File(uri);
      if (file.exists) file.delete();
    },
  };
}
