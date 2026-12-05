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
  // The registry's hooks: a source tells it when it is forgotten or its settings change.
  hooks: { onForget?: () => void; onSettings?: () => void } = {},
): DeviceSource {
  const protocolVersion = discovered.protocolVersion ?? 20;
  let settings: DeviceSettings = { deleteAfterCopy: false, backgroundCopy: true };
  let unlocked = false;
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());
  return {
    kind: discovered.sourceKind,
    id: discovered.id,
    name: discovered.name,
    protocolVersion,
    supported: protocolVersion !== 30,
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
      hooks.onSettings?.();
    },
    forget: async () => {
      hooks.onForget?.();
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
  const notify = () => listeners.forEach((l) => l());
  return {
    list: () => [...sources.values()],
    get: (id) => sources.get(id),
    add: (discovered) => {
      const existing = sources.get(discovered.id);
      if (existing) return existing;
      const source = createFakeDeviceSource(discovered, [], {
        onForget: () => {
          sources.delete(discovered.id);
          notify();
        },
        onSettings: notify,
      });
      sources.set(discovered.id, source);
      notify();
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
