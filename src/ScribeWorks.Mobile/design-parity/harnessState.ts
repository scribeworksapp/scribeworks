// What the web stubs of the native modules read, set by a scenario before its screen renders.
import { useSyncExternalStore, type ReactNode } from 'react';

function defaultSharedFrom() {
  return { packageName: 'com.whatsapp', appLabel: 'WhatsApp' };
}

function defaultSharedAudio(): Record<string, { durationMs: number }> {
  return { 'file:///shared/PTT-20261202-WA0007.opus': { durationMs: 764000 } };
}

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
  // The app a file was shared from, and the audio the share sheet's file source can read. The defaults are the mock-up's P9
  // (a voice note shared from WhatsApp); a picture scene sets its own before the screen renders.
  sharedFrom: defaultSharedFrom(),
  sharedAudio: defaultSharedAudio(),
};

// Back to a page that has just loaded: the next scenario must not see what the last one set.
export function resetHarness(): void {
  harness.params = {};
  harness.live = null;
  harness.fontScale = 1;
  harness.player = { playing: true, currentTime: 0 };
  harness.nav = { title: undefined, headerRight: undefined };
  harness.shared = { files: null };
  harness.sharedFrom = defaultSharedFrom();
  harness.sharedAudio = defaultSharedAudio();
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
