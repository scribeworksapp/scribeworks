import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlaudSourceDeps } from '../plaud/PlaudSource';

// Everything native deviceSources reaches is replaced; only the wiring between the pieces is under test.
const createPlaudSource = vi.fn((deps: PlaudSourceDeps) => ({ id: deps.discovered.id }));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('../plaud/PlaudSource', () => ({ createPlaudSource }));
vi.mock('../plaud/ble/bleManager', () => ({ getBleManager: vi.fn() }));
vi.mock('../plaud/ble/plxBleLink', () => ({ openPlxBleLink: vi.fn() }));
vi.mock('../plaud/PlaudSourceFiles', () => ({ createExpoCopyFiles: vi.fn() }));
vi.mock('../plaud/PlaudSourceSettings', () => ({ createFileDeviceSettings: vi.fn() }));
vi.mock('../plaud/unlock/secureStorePlaudKeyStore', () => ({
  secureStorePlaudKeyStore: { get: vi.fn(async () => null) },
}));
vi.mock('./deviceDiscovery', () => ({
  createDeviceDiscovery: vi.fn(),
  plaudAddresses: new Map(),
}));
vi.mock('./repo', () => ({ createRepo: vi.fn() }));

describe('device sources', () => {
  beforeEach(() => {
    vi.resetModules();
    createPlaudSource.mockClear();
  });

  it('device sources: a copied recording kicks the pipeline', async () => {
    const { createDeviceSources } = await import('./deviceSources');
    const kick = vi.fn();
    const registry = createDeviceSources({ kick });

    registry.add({ sourceKind: 'plaud', id: 'serial-1', name: 'Plaud Note Pro' });
    createPlaudSource.mock.calls[0][0].pipeline.kick();

    expect(kick).toHaveBeenCalledTimes(1);
  });
});
