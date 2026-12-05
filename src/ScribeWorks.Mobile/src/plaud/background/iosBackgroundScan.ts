import type { BleManager } from 'react-native-ble-plx';
import { serialFromManufacturerData } from '../protocol/codec';
import { PLAUD_SERVICE_UUID, type BackgroundCopyHost } from './BackgroundCopyHost';

// iOS needs no native code. With bluetooth-central, a scan that names a service keeps running in the background, and
// the BleManager's restore identifier makes iOS relaunch the app and restore that scan. A pending connect would need the
// peripheral's UUID, which a DeviceSource does not carry (its id is the serial), so the scan finds the known serials
// instead and calls onInRange when one appears.
export function createIosBackgroundHost(
  manager: Pick<BleManager, 'startDeviceScan' | 'stopDeviceScan'>,
  onInRange: () => void,
): BackgroundCopyHost {
  return {
    registerScan: async (serials) => {
      await manager.stopDeviceScan();
      const known = new Set(serials);
      await manager.startDeviceScan(
        [PLAUD_SERVICE_UUID],
        { allowDuplicates: false },
        (error, device) => {
          if (error || !device?.manufacturerData) return;
          const bytes = Uint8Array.from(atob(device.manufacturerData), (c) => c.charCodeAt(0));
          const serial = serialFromManufacturerData(bytes, 'ios');
          if (serial && known.has(serial)) onInRange();
        },
      );
    },
    unregisterScan: async () => manager.stopDeviceScan(),
    showProgress: () => {},
    stopService: () => {},
  };
}
