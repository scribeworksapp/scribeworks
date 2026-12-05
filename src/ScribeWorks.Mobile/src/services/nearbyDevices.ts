import type { NearbyDevicesStore } from '../core/devices/NearbyDevicesStore';
import { createFakeNearbyDevicesStore } from '../core/devices/fakeNearbyDevicesStore';

// TODO: replace with the store fed by background device scans; it is empty until then
export function createNearbyDevices(): NearbyDevicesStore {
  return createFakeNearbyDevicesStore();
}
