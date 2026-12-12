import type { CardPermission } from '../core/recorder/CardPermission';
import { createPermissionsFrom } from './permissions';

function setup(mic: { granted: boolean; canAskAgain: boolean }, notificationsOn: boolean) {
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

  it('background is unsupported', async () => {
    const { permissions } = setup({ granted: true, canAskAgain: true }, true);
    expect(await permissions.state('background')).toBe('unsupported');
    expect(await permissions.request('background')).toBe('unsupported');
  });
});
