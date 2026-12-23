import type { HeadStart, HeadStartStore } from '../core/headStart/HeadStart';

// The files the store keeps in head-starts/, by file name: <id>.json, and <id>.json.tmp while one is being replaced.
export interface HeadStartFiles {
  // The saved text, or null when there is no such file.
  read(name: string): Promise<string | null>;
  write(name: string, text: string): Promise<void>;
  // Moves from over to, replacing it.
  move(from: string, to: string): Promise<void>;
  remove(name: string): Promise<void>;
  names(): Promise<string[]>;
}

const JSON_EXT = '.json';
const TMP_EXT = '.json.tmp';

function parse(text: string | null): HeadStart | null {
  if (text === null) return null;
  try {
    const value = JSON.parse(text) as HeadStart | null;
    return value && typeof value === 'object' && value.version === 1 ? value : null;
  } catch {
    return null;
  }
}

// One JSON file per recording. Calls for one recording run one after another. A save writes <id>.json.tmp and moves it
// over <id>.json; on iPhone that move deletes the old file first, so a kill in between leaves only the .tmp, which load
// reads when there is no .json.
export function createFileHeadStartStore(files: HeadStartFiles): HeadStartStore {
  const tails = new Map<string, Promise<unknown>>();
  const serial = <T>(id: string, work: () => Promise<T>): Promise<T> => {
    const result = (tails.get(id) ?? Promise.resolve()).then(work, work);
    const tail = result.catch(() => undefined);
    tails.set(id, tail);
    void tail.then(() => {
      if (tails.get(id) === tail) tails.delete(id);
    });
    return result;
  };
  return {
    load: (id) =>
      serial(id, async () => {
        const text = await files.read(`${id}${JSON_EXT}`);
        return parse(text ?? (await files.read(`${id}${TMP_EXT}`)));
      }),
    save: (headStart) =>
      serial(headStart.recordingId, async () => {
        const id = headStart.recordingId;
        await files.write(`${id}${TMP_EXT}`, JSON.stringify(headStart));
        await files.move(`${id}${TMP_EXT}`, `${id}${JSON_EXT}`);
      }),
    clear: (id) =>
      serial(id, async () => {
        await files.remove(`${id}${TMP_EXT}`);
        await files.remove(`${id}${JSON_EXT}`);
      }),
    ids: async () =>
      (await files.names())
        .filter((name) => name.endsWith(JSON_EXT) && !name.endsWith(TMP_EXT))
        .map((name) => name.slice(0, -JSON_EXT.length)),
  };
}
