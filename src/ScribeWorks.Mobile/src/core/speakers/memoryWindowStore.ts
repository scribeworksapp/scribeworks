import type { WindowResult } from './Diarizer';
import type { SpeakerWindowStore } from './SpeakerWindowStore';

export function createMemoryWindowStore(): SpeakerWindowStore {
  const saved = new Map<string, Map<number, WindowResult>>();
  return {
    load: async (id) =>
      [...(saved.get(id)?.values() ?? [])]
        .sort((a, b) => a.index - b.index)
        .map((w) => structuredClone(w)),
    append: async (id, window) => {
      const windows = saved.get(id) ?? new Map<number, WindowResult>();
      windows.set(window.index, structuredClone(window));
      saved.set(id, windows);
    },
    clear: async (id) => {
      saved.delete(id);
    },
  };
}
