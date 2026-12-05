import type { DeviceDiscovery } from '../core/sources/DeviceSource';
import { createFakeDeviceDiscovery } from '../core/sources/fakeDeviceSources';

// TODO: replace with the Bluetooth scan
export function createDeviceDiscovery(): DeviceDiscovery {
  return createFakeDeviceDiscovery();
}
