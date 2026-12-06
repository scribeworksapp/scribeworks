import { lockedSyncNative } from '../../modules/lock-card';
import type { ThermalPolicy } from '../core/transcribe/ThermalPolicy';

// Hot means Android thermal status Severe or worse, or iOS thermal state Serious or worse. Native owns the threshold;
// this reads its current answer, and the `thermal` event says when it changed.
export function createNativeThermal(): ThermalPolicy {
  return {
    get hot() {
      return lockedSyncNative().isHot();
    },
    subscribe(listener) {
      const subscription = lockedSyncNative().addListener('thermal', () => listener());
      return () => subscription.remove();
    },
  };
}
