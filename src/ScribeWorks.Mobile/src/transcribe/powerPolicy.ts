import type { PowerPolicy } from '../core/transcribe/PowerPolicy';

export interface BatteryPort {
  level(): Promise<number>;
  charging(): Promise<boolean>;
  onLevel(listener: (level: number) => void): () => void;
  onCharging(listener: (charging: boolean) => void): () => void;
}

// A device that cannot report its level (an emulator says -1) is treated as full, so it is never paused.
const normalise = (level: number) => (level < 0 ? 1 : level);

// A PowerPolicy over a battery port. Until the first reading arrives it reports a full battery that is charging, so
// nothing pauses on a reading that has not happened yet; the reading starts as soon as the policy is created.
export function createPowerPolicy(battery: BatteryPort): PowerPolicy {
  let level = 1;
  let charging = true;
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());
  void Promise.all([battery.level(), battery.charging()]).then(([l, c]) => {
    level = normalise(l);
    charging = c;
    notify();
  });
  battery.onLevel((l) => {
    level = normalise(l);
    notify();
  });
  battery.onCharging((c) => {
    charging = c;
    notify();
  });
  return {
    get level() {
      return level;
    },
    get charging() {
      return charging;
    },
    async refresh() {
      try {
        const [l, c] = await Promise.all([battery.level(), battery.charging()]);
        if (normalise(l) === level && c === charging) return;
        level = normalise(l);
        charging = c;
        notify();
      } catch {
        // The last reading stands.
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
