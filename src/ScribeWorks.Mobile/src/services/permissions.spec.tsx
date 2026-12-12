import type { CardPermission } from '../core/recorder/CardPermission';
import { AppState, Platform, type AppStateStatus } from 'react-native';
import { lockedSyncNative } from '../../modules/lock-card';
import {
  BACKGROUND_RETURN_TIMEOUT_MS,
  createPermissions,
  createPermissionsFrom,
} from './permissions';

function setup(mic: { granted: boolean; canAskAgain: boolean }, notificationsOn: boolean) {
  let asked = false;
  let on = notificationsOn;
  const card: CardPermission = {
    enabled: async () => on,
    askOnce: async () => on,
    willAsk: async () => false,
    openSettings: async () => undefined,
  };
  const permissions = createPermissionsFrom({
    mic: { get: async () => mic, request: async () => mic },
    card,
    notificationsAsked: async () => asked,
    markNotificationsAsked: async () => void (asked = true),
  });
  return { permissions, turnOn: () => void (on = true) };
}

describe('permissions', () => {
  it('MicDeniedForGoodIsDenied', async () => {
    expect(
      await setup({ granted: false, canAskAgain: false }, true).permissions.state('microphone'),
    ).toBe('denied');
    expect(
      await setup({ granted: false, canAskAgain: true }, true).permissions.state('microphone'),
    ).toBe('ask');
    expect(
      await setup({ granted: true, canAskAgain: true }, true).permissions.state('microphone'),
    ).toBe('allowed');
    expect(
      await setup({ granted: false, canAskAgain: false }, true).permissions.request('microphone'),
    ).toBe('denied');
  });

  it('NotificationsAskedOnceAndOffIsDenied', async () => {
    const { permissions, turnOn } = setup({ granted: true, canAskAgain: true }, false);
    expect(await permissions.state('notifications')).toBe('ask');
    expect(await permissions.request('notifications')).toBe('denied');
    expect(await permissions.state('notifications')).toBe('denied');
    turnOn();
    expect(await permissions.state('notifications')).toBe('allowed');
  });

  describe('background', () => {
    const setOs = (os: string) =>
      Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
    const native = () => jest.mocked(lockedSyncNative)();
    let appStateHandler: (state: AppStateStatus) => void = () => undefined;
    const remove = jest.fn();

    beforeEach(() => {
      jest.useFakeTimers();
      remove.mockClear();
      jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
        appStateHandler = handler;
        return { remove };
      });
      jest.mocked(native().isIgnoringBatteryOptimizations!).mockReturnValue(false);
      jest.mocked(native().openBatteryOptimizationSettings!).mockClear();
    });
    afterEach(() => {
      jest.useRealTimers();
      jest.restoreAllMocks();
      setOs('android');
    });

    it('BackgroundIsAllowedWhenExempt', async () => {
      setOs('android');
      const permissions = createPermissions();
      expect(await permissions.state('background')).toBe('ask');
      jest.mocked(native().isIgnoringBatteryOptimizations!).mockReturnValue(true);
      expect(await createPermissions().state('background')).toBe('allowed');
    });

    it('BackgroundRequestOpensSettingsAndRereads', async () => {
      setOs('android');
      const permissions = createPermissions();
      const result = permissions.request('background');
      expect(native().openBatteryOptimizationSettings).toHaveBeenCalledTimes(1);
      jest.mocked(native().isIgnoringBatteryOptimizations!).mockReturnValue(true);
      appStateHandler('background');
      appStateHandler('active');
      expect(await result).toBe('allowed');
      expect(remove).toHaveBeenCalledTimes(1);
      expect(jest.getTimerCount()).toBe(0);
      await permissions.openSettings('background');
      expect(native().openBatteryOptimizationSettings).toHaveBeenCalledTimes(2);
    });

    it('BackgroundRequestGivesAskWhenTheAppNeverReturns', async () => {
      setOs('android');
      const result = createPermissions().request('background');
      jest.advanceTimersByTime(BACKGROUND_RETURN_TIMEOUT_MS - 1);
      expect(remove).not.toHaveBeenCalled();
      jest.advanceTimersByTime(1);
      expect(await result).toBe('ask');
      expect(remove).toHaveBeenCalledTimes(1);
      expect(jest.getTimerCount()).toBe(0);
    });

    it('BackgroundIsUnsupportedOnIos', async () => {
      setOs('ios');
      const permissions = createPermissions();
      expect(await permissions.state('background')).toBe('unsupported');
      expect(await permissions.request('background')).toBe('unsupported');
      expect(native().openBatteryOptimizationSettings).not.toHaveBeenCalled();
    });
  });

  it('LockedSyncFakeKeepsItsLiveWindowOpenGetter', async () => {
    const fake = lockedSyncNative() as unknown as {
      windowOpen: boolean;
      begin(card: unknown): Promise<boolean>;
    };
    expect(fake.windowOpen).toBe(false);
    await fake.begin({});
    expect(fake.windowOpen).toBe(true);
  });
});
