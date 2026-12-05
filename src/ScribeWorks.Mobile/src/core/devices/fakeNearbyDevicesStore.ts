import type { NearbyDevice, NearbyDevicesStore } from './NearbyDevicesStore';

export function createFakeNearbyDevicesStore(devices: NearbyDevice[] = []): NearbyDevicesStore {
  return {
    list: () => devices,
    subscribe: () => () => {},
  };
}
