import type { FilePorts, PickedFile } from './fileSource';

// In-memory file ports for screen specs: files by uri, copies recorded so a spec can see what was removed.
export function createFakeFilePorts(
  files: Record<string, { data: Uint8Array; durationMs: number }>,
) {
  const copies = new Map<string, { data: Uint8Array; durationMs: number }>();
  const removed: string[] = [];
  let picked: PickedFile | null = null;
  const ports: FilePorts = {
    pick: async () => picked,
    copyIntoStorage: async (file) => {
      const source = files[file.uri];
      if (!source) throw new Error('missing');
      const uri = `file:///imports/${copies.size + 1}`;
      copies.set(uri, source);
      return { uri, size: source.data.length, modifiedAtMs: Date.UTC(2026, 11, 2, 10, 12) };
    },
    readHead: async (uri, length) => copies.get(uri)!.data.slice(0, length),
    durationMs: async (uri) => copies.get(uri)!.durationMs,
    sha256Hex: async (bytes) =>
      Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
        .join('')
        .slice(0, 64),
    remove: async (uri) => {
      removed.push(uri);
    },
  };
  return {
    ports,
    removed,
    pickNext: (file: PickedFile | null) => {
      picked = file;
    },
  };
}
