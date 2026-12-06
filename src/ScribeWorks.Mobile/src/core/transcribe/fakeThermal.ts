import type { ThermalPolicy } from './ThermalPolicy';

export interface FakeThermal extends ThermalPolicy {
  set(hot: boolean): void;
}

export function createFakeThermal(initialHot = false): FakeThermal {
  let hot = initialHot;
  const listeners = new Set<() => void>();
  return {
    get hot() {
      return hot;
    },
    set(next) {
      hot = next;
      listeners.forEach((l) => l());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
