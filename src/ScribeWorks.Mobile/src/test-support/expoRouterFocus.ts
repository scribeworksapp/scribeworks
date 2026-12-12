import { useEffect } from 'react';

// A stand-in for expo-router's useFocusEffect in specs. It never runs on mount: a spec calls `regainFocus()` to
// simulate the screen coming back into view.
const listeners = new Set<() => void>();

export function regainFocus(): void {
  for (const run of [...listeners]) run();
}

export function useFocusEffect(effect: () => void | (() => void)): void {
  useEffect(() => {
    let cleanup: void | (() => void);
    const run = () => {
      if (typeof cleanup === 'function') cleanup();
      cleanup = effect();
    };
    listeners.add(run);
    return () => {
      listeners.delete(run);
      if (typeof cleanup === 'function') cleanup();
    };
  }, [effect]);
}
