import type { NearbyDevicesStore } from '../core/devices/NearbyDevicesStore';
import { getPlaudDeviceStore } from './deviceSources';

// The Plaud recorders in range, with their copy progress.
export function createNearbyDevices(): NearbyDevicesStore {
  return getPlaudDeviceStore().nearby;
}
