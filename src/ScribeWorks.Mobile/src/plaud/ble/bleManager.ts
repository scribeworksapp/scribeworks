import { BleManager, type BleRestoredState } from 'react-native-ble-plx';

export const BLE_RESTORE_IDENTIFIER = 'scribeworks-ble';

type RestoreListener = (state: BleRestoredState | null) => void;

const listeners = new Set<RestoreListener>();
let restored: BleRestoredState | null | undefined;
let manager: BleManager | undefined;

// The app's one BleManager. It is built on first use, with iOS state restoration on, so the OS can relaunch the app for
// a nearby device and hand back the connections it held.
export function getBleManager(): BleManager {
  manager ??= new BleManager({
    restoreStateIdentifier: BLE_RESTORE_IDENTIFIER,
    restoreStateFunction: (state) => {
      restored = state;
      listeners.forEach((listener) => listener(state));
    },
  });
  return manager;
}

// Subscribes to state restoration. A listener added after the OS already restored gets the restored state at once.
export function onRestore(listener: RestoreListener): () => void {
  listeners.add(listener);
  if (restored !== undefined) listener(restored);
  return () => listeners.delete(listener);
}
