import type { WindowResult } from '../core/speakers/Diarizer';
import type { SpeakerWindowStore } from '../core/speakers/SpeakerWindowStore';

// The files the store keeps, one per recording: speaker-windows/<id>.json.
export interface WindowFiles {
  // The saved text, or null when there is no file.
  read(id: string): Promise<string | null>;
  write(id: string, text: string): Promise<void>;
  remove(id: string): Promise<void>;
}

// C14: window results on the phone, one JSON file per recording. Calls for one recording run one after another, so
// two appends never overwrite each other.
export function createFileWindowStore(files: WindowFiles): SpeakerWindowStore {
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
  const read = async (id: string): Promise<WindowResult[]> => {
    const text = await files.read(id);
    return text === null ? [] : (JSON.parse(text) as WindowResult[]);
  };
  return {
    load: (id) => serial(id, async () => (await read(id)).sort((a, b) => a.index - b.index)),
    append: (id, window) =>
      serial(id, async () => {
        const windows = (await read(id)).filter((w) => w.index !== window.index);
        windows.push(window);
        windows.sort((a, b) => a.index - b.index);
        await files.write(id, JSON.stringify(windows));
      }),
    clear: (id) => serial(id, () => files.remove(id)),
  };
}
