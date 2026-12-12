import * as SecureStore from 'expo-secure-store';
import { Linking, PermissionsAndroid, Platform } from 'react-native';
import { lockCardNative } from '../../modules/lock-card';
import { createCardPermission } from './cardPermission';

function platform(os: 'android' | 'ios', version: number | string) {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
  Object.defineProperty(Platform, 'Version', { configurable: true, get: () => version });
}

describe('cardPermission', () => {
  const request = jest.spyOn(PermissionsAndroid, 'request');

  beforeEach(() => {
    request.mockReset();
    request.mockResolvedValue('granted');
    jest.mocked(SecureStore.getItemAsync).mockClear();
    jest.mocked(SecureStore.setItemAsync).mockClear();
  });

  it('Android 13+: asks once, never again after, and remembers it', async () => {
    platform('android', 34);
    jest.mocked(SecureStore.getItemAsync).mockResolvedValueOnce(null);
    const permission = createCardPermission();

    await permission.askOnce();
    expect(request).toHaveBeenCalledWith('android.permission.POST_NOTIFICATIONS');
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith('lockCardAskedNotifications', 'yes');

    jest.mocked(SecureStore.getItemAsync).mockResolvedValueOnce('yes');
    await permission.askOnce();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('Android 12 and iPhone do not prompt, and askOnce returns enabled()', async () => {
    const native = lockCardNative();
    jest.spyOn(native, 'cardsEnabled').mockResolvedValue(false);
    const permission = createCardPermission();

    platform('android', 32);
    expect(await permission.askOnce()).toBe(false);
    platform('ios', '26.0');
    expect(await permission.askOnce()).toBe(false);

    expect(request).not.toHaveBeenCalled();
  });

  it('willAsk() is true only on Android 13+ before the first ask', async () => {
    const permission = createCardPermission();

    platform('android', 34);
    jest.mocked(SecureStore.getItemAsync).mockResolvedValueOnce(null);
    expect(await permission.willAsk()).toBe(true);
    jest.mocked(SecureStore.getItemAsync).mockResolvedValueOnce('yes');
    expect(await permission.willAsk()).toBe(false);

    platform('android', 32);
    expect(await permission.willAsk()).toBe(false);
    platform('ios', '26.0');
    expect(await permission.willAsk()).toBe(false);
  });

  it('enabled() reads the native call', async () => {
    const cardsEnabled = jest.spyOn(lockCardNative(), 'cardsEnabled');
    cardsEnabled.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const permission = createCardPermission();

    expect(await permission.enabled()).toBe(true);
    expect(await permission.enabled()).toBe(false);
  });

  it('openSettings opens the system settings', async () => {
    const open = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    await createCardPermission().openSettings();
    expect(open).toHaveBeenCalled();
  });
});
