import type { NearbyDevice, NearbyDevicesStore } from '../core/devices/NearbyDevicesStore';
import type {
  DeviceDiscovery,
  DeviceSource,
  DeviceSourcesRegistry,
  DiscoveredDevice,
} from '../core/sources/DeviceSource';
import type { PlaudSourceHooks, SyncState } from './PlaudSource';

export interface PlaudDeviceStoreDeps {
  discovery: DeviceDiscovery;
  createSource: (discovered: DiscoveredDevice, hooks: PlaudSourceHooks) => DeviceSource;
  now: () => number;
  // A recorder not seen for this long is no longer nearby. Default 60 s.
  nearbyTtlMs?: number;
  // True for a recorder the registry should hold as soon as it is seen (one that is already unlocked).
  adopt?: (discovered: DiscoveredDevice) => Promise<boolean>;
  // True when at least one recorder has been paired with this phone, in any launch.
  hasPaired?: () => Promise<boolean>;
}

export interface PlaudDeviceStore {
  nearby: NearbyDevicesStore;
  sources: DeviceSourcesRegistry;
  // Whether a recorder is paired, so the app only scans once there is something to find.
  hasPaired(): Promise<boolean>;
  // Scans until the signal aborts, keeping the nearby list current.
  watch(signal: AbortSignal): Promise<void>;
}

interface Seen {
  discovered: DiscoveredDevice;
  at: number;
}

// The phone's view of Plaud recorders: the ones in range (from discovery) and the ones it holds (the registry), with
// each one's copy progress.
export function createPlaudDeviceStore(deps: PlaudDeviceStoreDeps): PlaudDeviceStore {
  const ttl = deps.nearbyTtlMs ?? 60_000;
  const seen = new Map<string, Seen>();
  const sources = new Map<string, DeviceSource>();
  const sync = new Map<string, SyncState>();
  const nearbyListeners = new Set<() => void>();
  const registryListeners = new Set<() => void>();
  const notifyNearby = () => nearbyListeners.forEach((l) => l());
  const notifyRegistry = () => registryListeners.forEach((l) => l());

  function add(discovered: DiscoveredDevice): DeviceSource {
    const existing = sources.get(discovered.id);
    if (existing) return existing;
    const source = deps.createSource(discovered, {
      onForget: () => {
        sources.delete(discovered.id);
        sync.delete(discovered.id);
        notifyRegistry();
        notifyNearby();
      },
      onSettings: notifyRegistry,
      onSync: (state) => {
        sync.set(discovered.id, state);
        notifyNearby();
      },
    });
    sources.set(discovered.id, source);
    notifyRegistry();
    return source;
  }

  const registry: DeviceSourcesRegistry = {
    list: () => [...sources.values()],
    get: (id) => sources.get(id),
    add,
    subscribe: (listener) => {
      registryListeners.add(listener);
      return () => void registryListeners.delete(listener);
    },
  };

  const nearby: NearbyDevicesStore = {
    list(): NearbyDevice[] {
      const now = deps.now();
      return [...seen.values()]
        .filter(({ discovered, at }) => now - at <= ttl || sync.get(discovered.id)?.copying)
        .map(({ discovered }): NearbyDevice => {
          const state = sync.get(discovered.id);
          return {
            sourceKind: 'plaud',
            id: discovered.id,
            name: discovered.name,
            protocolVersion: discovered.protocolVersion,
            newCount: state?.newCount ?? 0,
            state: state?.copying ? 'copying' : 'idle',
            progress: state?.copying ? state.progress : 0,
          };
        });
    },
    subscribe: (listener) => {
      nearbyListeners.add(listener);
      return () => void nearbyListeners.delete(listener);
    },
  };

  return {
    nearby,
    sources: registry,
    hasPaired: async () => sources.size > 0 || ((await deps.hasPaired?.()) ?? false),
    async watch(signal) {
      await deps.discovery.scan(signal, (discovered) => {
        seen.set(discovered.id, { discovered, at: deps.now() });
        notifyNearby();
        void deps.adopt?.(discovered).then((adopted) => {
          if (adopted) add(discovered);
        });
      });
    },
  };
}
