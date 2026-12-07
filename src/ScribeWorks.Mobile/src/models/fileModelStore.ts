import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { createDownloadResumable } from 'expo-file-system/legacy';
import type { ModelStore } from '../core/transcribe/ModelStore';
import { modelCatalog } from './modelCatalog';
import {
  createModelStore,
  type DownloadPort,
  type ModelFilesPort,
  type ModelSettings,
  type SettingsPort,
} from './createModelStore';

const CHUNK = 4 * 1024 * 1024;

const abortError = () => {
  const error = new Error('The download was paused');
  error.name = 'AbortError';
  return error;
};

const resumeFile = (dest: string) => new File(`${dest}.resume`);

export const files: ModelFilesPort = {
  exists: async (path) => new File(path).exists,
  remove: async (path) => {
    const file = new File(path);
    if (file.exists) file.delete();
    const folder = new Directory(path);
    if (folder.exists) folder.delete();
  },
  move: async (from, to) => new File(from).move(new File(to)),
  ensureDirectory: async (path) =>
    new Directory(path).create({ intermediates: true, idempotent: true }),
  // Hashed in chunks: the encoder is hundreds of MB, far too big to read at once.
  sha256: async (path) => {
    // Loaded on first use: @noble/hashes is ESM only, which screen specs under Jest cannot import up front.
    const { sha256 } = await import('@noble/hashes/sha2.js');
    const { bytesToHex } = await import('@noble/hashes/utils.js');
    const handle = new File(path).open(FileMode.ReadOnly);
    try {
      const hash = sha256.create();
      for (;;) {
        const chunk = await handle.readBytes(CHUNK);
        if (chunk.length === 0) break;
        hash.update(chunk);
      }
      return bytesToHex(hash.digest());
    } finally {
      handle.close();
    }
  },
};

export const downloads: DownloadPort = {
  async download(url, dest, { resume, onProgress, signal }) {
    if (signal.aborted) throw abortError();
    const saved = resume && resumeFile(dest).exists ? await resumeFile(dest).text() : null;
    const task = createDownloadResumable(
      url,
      dest,
      {},
      ({ totalBytesWritten }) => onProgress(totalBytesWritten),
      saved ?? undefined,
    );
    let aborted = false;
    const onAbort = () => {
      aborted = true;
      void task.pauseAsync().then(async (state) => {
        if (state.resumeData) {
          const file = resumeFile(dest);
          if (!file.exists) file.create();
          await file.write(state.resumeData);
        }
      });
    };
    signal.addEventListener('abort', onAbort, { once: true });
    try {
      const result = await (saved ? task.resumeAsync() : task.downloadAsync());
      if (aborted || !result) throw abortError();
      if (result.status < 200 || result.status >= 300) {
        throw new Error(`The download failed (HTTP ${result.status})`);
      }
      const marker = resumeFile(dest);
      if (marker.exists) marker.delete();
    } finally {
      signal.removeEventListener('abort', onAbort);
    }
  },
};

export function fileSettings(path: string): SettingsPort {
  return {
    async load() {
      const file = new File(path);
      if (!file.exists) return null;
      return JSON.parse(await file.text()) as ModelSettings;
    },
    async save(settings) {
      const file = new File(path);
      if (!file.exists) file.create({ intermediates: true });
      await file.write(JSON.stringify(settings));
    },
  };
}

// C6 ModelStore on expo-file-system: models live under the app's document folder, one folder per model.
export function createFileModelStore(): ModelStore {
  const root = `${Paths.document.uri.replace(/\/$/, '')}/speech-models`;
  return createModelStore({
    catalog: modelCatalog,
    root,
    files,
    downloads,
    settings: fileSettings(`${root}/settings.json`),
  });
}
