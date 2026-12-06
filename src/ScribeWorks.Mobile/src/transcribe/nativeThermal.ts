import type { ThermalPolicy } from '../core/transcribe/ThermalPolicy';

// TODO: the real adapter reads the phone's thermal state through the LockedSync module and notifies on change.
export function createNativeThermal(): ThermalPolicy {
  return { hot: false, subscribe: () => () => undefined };
}
