import type { PendingName, PendingNames } from '../core/speakers/PendingNames';

export interface PendingNamesPort {
  load(): Promise<PendingName[] | null>;
  save(items: PendingName[]): Promise<void>;
}

export interface StoredPendingNames extends PendingNames {
  // Resolves once the saved names have been read.
  ready: Promise<void>;
}

const keyOf = (item: Pick<PendingName, 'serverId' | 'speakerId'>) =>
  `${item.serverId}:${item.speakerId}`;

// Waiting names kept on the phone, so they survive a restart. One name waits per speaker; the order is the order they
// were last typed.
export function createStoredPendingNames(port: PendingNamesPort): StoredPendingNames {
  const items = new Map<string, PendingName>();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());
  const ready = port.load().then((saved) => {
    // Anything added before the read finished is newer than what was saved.
    const added = [...items.values()];
    items.clear();
    for (const item of saved ?? []) items.set(keyOf(item), item);
    for (const item of added) {
      items.delete(keyOf(item));
      items.set(keyOf(item), item);
    }
    if (saved?.length) notify();
  });
  const save = () => port.save([...items.values()]);
  return {
    ready,
    async add(item) {
      items.delete(keyOf(item));
      items.set(keyOf(item), { ...item });
      notify();
      await ready;
      await save();
    },
    async list() {
      await ready;
      return [...items.values()].map((i) => ({ ...i }));
    },
    async remove(item) {
      await ready;
      if (!items.delete(keyOf(item))) return;
      notify();
      await save();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
