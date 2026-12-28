import { Platform } from 'react-native';
import { createFakeDeviceSources } from '../core/sources/fakeDeviceSources';
import { getPlaudDeviceStore } from '../services/deviceSources';
import { createSources } from '../services/sources';
import { createAndroidBackgroundHost } from './background/androidBackgroundHost';
import { attachBackgroundCopy } from './background/startBackgroundCopy';

jest.mock('./background/androidBackgroundHost', () => ({ createAndroidBackgroundHost: jest.fn() }));
// A recorder paired by an earlier build.
jest.mock('./PlaudSourceSettings', () => ({
  createFileDeviceSettings: () => ({ serials: async () => ['8810000000000001'] }),
}));

const realOs = Platform.OS;
const kinds = () =>
  createSources()
    .list()
    .map((source) => source.kind);

describe('Bluetooth recorders', () => {
  afterEach(() => {
    Platform.OS = realOs;
  });

  it('are offered on iPhone, and a paired one is scanned for', async () => {
    Platform.OS = 'ios';

    expect(kinds()).toEqual(['mic', 'file', 'plaud']);
    expect(await getPlaudDeviceStore().hasPaired()).toBe(true);
  });

  it('are left out on Android: not offered, not scanned for, no background copy', async () => {
    Platform.OS = 'android';

    expect(kinds()).toEqual(['mic', 'file']);
    expect(await getPlaudDeviceStore().hasPaired()).toBe(false);
    attachBackgroundCopy(createFakeDeviceSources())();
    expect(createAndroidBackgroundHost).not.toHaveBeenCalled();
  });
});
