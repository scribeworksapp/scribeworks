import type { DeviceDiscovery } from '../core/sources/DeviceSource';
import { createPlaudDiscovery, type PlaudAddresses } from '../plaud/ble/discovery';
import { getBleManager } from '../plaud/ble/bleManager';

// The serial of each recorder the scan has seen, mapped to the id the Bluetooth stack connects by.
export const plaudAddresses: PlaudAddresses = new Map();

let discovery: DeviceDiscovery | null = null;

// The Bluetooth scan for Plaud recorders. The one BleManager is built on the first scan.
export function createDeviceDiscovery(): DeviceDiscovery {
  discovery ??= createPlaudDiscovery({
    addresses: plaudAddresses,
    scanner: {
      startDeviceScan: (uuids, options, listener) =>
        getBleManager().startDeviceScan(uuids, options, listener),
      stopDeviceScan: () => getBleManager().stopDeviceScan(),
    },
  });
  return discovery;
}
