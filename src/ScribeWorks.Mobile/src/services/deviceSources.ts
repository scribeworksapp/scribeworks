import { Platform } from 'react-native';
import type { Pipeline } from '../core/pipeline/Pipeline';
import type { DeviceSourcesRegistry } from '../core/sources/DeviceSource';
import { getBleManager } from '../plaud/ble/bleManager';
import { openPlxBleLink } from '../plaud/ble/plxBleLink';
import { createPlaudDeviceStore, type PlaudDeviceStore } from '../plaud/plaudDeviceStore';
import { createPlaudSource } from '../plaud/PlaudSource';
import { createExpoCopyFiles } from '../plaud/PlaudSourceFiles';
import { createFileDeviceSettings } from '../plaud/PlaudSourceSettings';
import { secureStorePlaudKeyStore } from '../plaud/unlock/secureStorePlaudKeyStore';
import { createDeviceDiscovery, plaudAddresses } from './deviceDiscovery';
import { createRepo } from './repo';

let store: PlaudDeviceStore | null = null;
let pipelineRef: Pick<Pipeline, 'kick'> | undefined;

// The one store behind both the registry of recorders and the nearby list.
export function getPlaudDeviceStore(): PlaudDeviceStore {
  store ??= createPlaudDeviceStore({
    discovery: createDeviceDiscovery(),
    now: Date.now,
    adopt: async (discovered) => (await secureStorePlaudKeyStore.get(discovered.id)) !== null,
    createSource: (discovered, hooks) =>
      createPlaudSource({
        discovered,
        hooks,
        keyStore: secureStorePlaudKeyStore,
        repo: createRepo(),
        // TODO: createServices passes its pipeline to createDeviceSources; until then PipelineHost's repo subscription
        // starts the pipeline for a copied row
        pipeline: { kick: () => pipelineRef?.kick() },
        files: createExpoCopyFiles(),
        settings: createFileDeviceSettings(),
        connect: async () => {
          const id = plaudAddresses.get(discovered.id);
          if (!id) throw new Error('The recorder is not in range: scan for it first');
          return openPlxBleLink(getBleManager(), id, {
            platform: Platform.OS === 'ios' ? 'ios' : 'android',
          });
        },
      }),
  });
  return store;
}

// The registry of paired Plaud recorders.
export function createDeviceSources(pipeline?: Pick<Pipeline, 'kick'>): DeviceSourcesRegistry {
  pipelineRef ??= pipeline;
  return getPlaudDeviceStore().sources;
}
