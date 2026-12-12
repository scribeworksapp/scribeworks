// What the web stubs of the native modules read, set by a scenario before its screen renders.
import { useSyncExternalStore, type ReactNode } from 'react';

export const harness = {
  params: {} as Record<string, string>,
  // ?live=<value>: the value a stability sweep (stability.ts) steps through. Set before the seed runs.
  live: null as string | null,
  // ?fontScale=<n>: the phone's font size setting, read by the react-native stub.
  fontScale: 1,
  player: { playing: true, currentTime: 0 },
  // What a screen's `Stack.Screen options` set; the static nav bar (chrome.tsx) draws them.
  nav: {
    title: undefined as string | undefined,
    headerRight: undefined as (() => ReactNode) | undefined,
  },
  shared: { files: null as { path: string; fileName: string; mimeType: string }[] | null },
};

// Back to a page that has just loaded: the next scenario must not see what the last one set.
export function resetHarness(): void {
  harness.params = {};
  harness.live = null;
  harness.fontScale = 1;
  harness.player = { playing: true, currentTime: 0 };
  harness.nav = { title: undefined, headerRight: undefined };
  harness.shared = { files: null };
}

const listeners = new Set<() => void>();
let version = 0;

export function touch(): void {
  version++;
  listeners.forEach((l) => l());
}

// Re-renders the calling component whenever a scenario calls touch().
export function useHarnessVersion(): number {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => version,
  );
}
