/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories are hoisted above the imports, so they load modules with require(). */
import { makeContainer, makeOggOpus } from '../plaud/container/testing/makeContainer';
import { openPlxBleLink } from '../plaud/ble/plxBleLink';
import { createFakePlaudDevice } from '../plaud/testing/FakePlaudDevice';
import { secureStorePlaudKeyStore } from '../plaud/unlock/secureStorePlaudKeyStore';
import { createServices } from './createServices';
import { plaudAddresses } from './deviceDiscovery';

// Only the edges of the phone are replaced (Bluetooth link, secure store, files, database). createServices, the
// device store and PlaudSource are the real ones, so the wiring between them is what is under test.
jest.mock('../plaud/ble/bleManager', () => ({ getBleManager: jest.fn() }));
jest.mock('../plaud/ble/plxBleLink', () => ({ openPlxBleLink: jest.fn() }));
jest.mock('../plaud/unlock/secureStorePlaudKeyStore', () => ({
  secureStorePlaudKeyStore: require('../plaud/unlock/fakePlaudKeyStore').createFakePlaudKeyStore(),
}));
jest.mock('../plaud/PlaudSourceFiles', () => {
  const files = require('../plaud/PlaudSourceTestKit').createMemoryCopyFiles();
  return { createExpoCopyFiles: () => files };
});
jest.mock('../plaud/PlaudSourceSettings', () => {
  const settings = require('../plaud/PlaudSourceTestKit').createMemoryDeviceSettings();
  return { createFileDeviceSettings: () => settings };
});
jest.mock('./repo', () => {
  const repo = require('../core/recordings/memoryRepo').createMemoryRepo();
  return { createRepo: () => repo };
});

const SERIAL = '8810000000000001';

describe('device sources', () => {
  it('device sources: a copied recording kicks the pipeline', async () => {
    const account = createFakePlaudDevice({ recordings: [] }).keys;
    const device = createFakePlaudDevice({
      initialMaxWrite: 247,
      recordings: [{ id: 1_765_000_000, bytes: makeContainer(makeOggOpus(120), account) }],
    });
    await secureStorePlaudKeyStore.set(device.keys);
    plaudAddresses.set(SERIAL, 'AA:BB');
    jest.mocked(openPlxBleLink).mockResolvedValue(device.link);
    const services = createServices();
    const kick = jest.spyOn(services.pipeline, 'kick').mockImplementation(() => undefined);
    const source = services.deviceSources.add({
      sourceKind: 'plaud',
      id: SERIAL,
      name: 'Voice recorder',
      protocolVersion: 20,
    });

    expect(await source.syncNew(new AbortController().signal, () => undefined)).toEqual({
      copied: 1,
    });

    expect(kick).toHaveBeenCalled();
  });
});
