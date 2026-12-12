import type { CardPermission } from '../core/recorder/CardPermission';
import { createPermissionsFrom, type BackgroundPort } from './permissions';

function setup(
  mic: { granted: boolean; canAskAgain: boolean },
  notificationsOn: boolean,
  background?: BackgroundPort,
) {
  let asked = false;
  let on = notificationsOn;
  const card: CardPermission = {
    enabled: async () => on,
    askOnce: async () => on,
    openSettings: async () => undefined,
  };
  const permissions = createPermissionsFrom({
    mic: { get: async () => mic, request: async () => mic },
    card,
    background,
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
    function withBackground(exempt: boolean, returns: boolean) {
      const state = { exempt, opened: 0, timeout: 0 };
      const { permissions } = setup({ granted: true, canAskAgain: true }, true, {
        isExempt: () => state.exempt,
        openSettings: () => void state.opened++,
        waitForReturn: async (ms) => {
          state.timeout = ms;
          if (returns) state.exempt = true;
          return returns;
        },
      });
      return { permissions, state };
    }

    it('BackgroundIsAllowedWhenExempt', async () => {
      expect(await withBackground(true, true).permissions.state('background')).toBe('allowed');
      expect(await withBackground(false, true).permissions.state('background')).toBe('ask');
    });

    it('BackgroundRequestOpensSettingsAndRereads', async () => {
      const { permissions, state } = withBackground(false, true);
      expect(await permissions.request('background')).toBe('allowed');
      expect(state.opened).toBe(1);
      await permissions.openSettings('background');
      expect(state.opened).toBe(2);
    });

    it('BackgroundRequestGivesAskWhenTheAppNeverReturns', async () => {
      const { permissions, state } = withBackground(false, false);
      expect(await permissions.request('background')).toBe('ask');
      expect(state.timeout).toBe(2 * 60 * 1000);
    });

    it('BackgroundIsUnsupportedOnIos', async () => {
      const { permissions } = setup({ granted: true, canAskAgain: true }, true);
      expect(await permissions.state('background')).toBe('unsupported');
      expect(await permissions.request('background')).toBe('unsupported');
    });
  });
});
