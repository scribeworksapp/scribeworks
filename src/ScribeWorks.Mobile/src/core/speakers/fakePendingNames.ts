import type { PendingName, PendingNames } from './PendingNames';

export function createFakePendingNames(): PendingNames {
  const items = new Map<string, PendingName>();
  const listeners = new Set<() => void>();
  const keyOf = (item: Pick<PendingName, 'serverId' | 'speakerId'>) =>
    `${item.serverId}:${item.speakerId}`;
  const notify = () => listeners.forEach((l) => l());
  return {
    add: async (item) => {
      items.delete(keyOf(item));
      items.set(keyOf(item), { ...item });
      notify();
    },
    list: async () => [...items.values()],
    remove: async (item) => {
      if (items.delete(keyOf(item))) notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
