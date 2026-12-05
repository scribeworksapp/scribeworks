import type { DeviceSourcesRegistry } from '../core/sources/DeviceSource';
import { createFakeDeviceSources } from '../core/sources/fakeDeviceSources';

// TODO: replace with the registry of paired recorders; it is empty until then
export function createDeviceSources(): DeviceSourcesRegistry {
  return createFakeDeviceSources();
}
