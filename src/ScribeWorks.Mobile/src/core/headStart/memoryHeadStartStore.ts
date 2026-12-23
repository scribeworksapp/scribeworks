import type { HeadStartStore } from './HeadStart';

export function createMemoryHeadStartStore(): HeadStartStore {
  const saved = new Map<string, string>();
  return {
    load: async (id) => {
      const text = saved.get(id);
      return text === undefined ? null : JSON.parse(text);
    },
    save: async (headStart) => {
      saved.set(headStart.recordingId, JSON.stringify(headStart));
    },
    clear: async (id) => {
      saved.delete(id);
    },
    ids: async () => [...saved.keys()],
  };
}
