import type {
  DeviceDiscovery,
  DeviceRecordingItem,
  DeviceSettings,
  DeviceSource,
  DeviceSourcesRegistry,
  DiscoveredDevice,
} from './DeviceSource';

export function createFakeDeviceSource(
  discovered: DiscoveredDevice,
  items: DeviceRecordingItem[] = [],
): DeviceSource {
  let settings: DeviceSettings = { deleteAfterCopy: false, backgroundCopy: true };
  let unlocked = false;
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());
  return {
    kind: discovered.sourceKind,
    id: discovered.id,
    name: discovered.name,
    protocolVersion: discovered.protocolVersion ?? 1,
    supported: true,
    get unlocked() {
      return unlocked;
    },
    info: async () => ({ batteryPct: 80, storageUsedPct: 10, firmware: '1.0' }),
    unlock: async () => {
      unlocked = true;
      notify();
    },
    list: async () => items,
    syncNew: async () => ({ copied: 0 }),
    settings: () => settings,
    setSettings: async (patch) => {
      settings = { ...settings, ...patch };
      notify();
    },
    forget: async () => {
      notify();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export function createFakeDeviceSources(): DeviceSourcesRegistry {
  const sources = new Map<string, DeviceSource>();
  const listeners = new Set<() => void>();
  return {
    list: () => [...sources.values()],
    get: (id) => sources.get(id),
    add: (discovered) => {
      const existing = sources.get(discovered.id);
      if (existing) return existing;
      const source = createFakeDeviceSource(discovered);
      sources.set(discovered.id, source);
      listeners.forEach((l) => l());
      return source;
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export function createFakeDeviceDiscovery(found: DiscoveredDevice[] = []): DeviceDiscovery {
  return {
    scan: async (signal, onFound) => {
      for (const device of found) {
        if (signal.aborted) return;
        onFound(device);
      }
    },
  };
}
