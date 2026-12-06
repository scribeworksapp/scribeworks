import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { createSession } from './session';

const stored = JSON.stringify({
  serverUrl: 'https://scribe.example',
  secret: 'swd_secret',
  deviceId: 'd1',
  me: {
    signedIn: true,
    name: 'Sam',
    email: null,
    photoUrl: null,
    state: 'approved',
    isAdmin: false,
  },
});

describe('createSession', () => {
  it('session_PassesAfterFirstUnlockThisDeviceOnly', async () => {
    const store = createSession();
    await store.set(JSON.parse(stored));
    store.get();
    await store.clear();

    const calls = [
      ...jest.mocked(SecureStore.setItem).mock.calls,
      ...jest.mocked(SecureStore.getItem).mock.calls,
      ...jest.mocked(SecureStore.deleteItemAsync).mock.calls,
    ];
    expect(calls.length).toBeGreaterThan(2);
    for (const call of calls) {
      expect(call[call.length - 1]).toEqual({
        keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
      });
    }
    expect(SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY).not.toBe(SecureStore.WHEN_UNLOCKED);
  });

  it('session_SkipsTheKeychainMigrationOnAndroid', async () => {
    const original = Platform.OS;
    Platform.OS = 'android';
    try {
      await SecureStore.deleteItemAsync('scribeworks.session.migrated');
      SecureStore.setItem('scribeworks.session', stored);
      jest.mocked(SecureStore.setItem).mockClear();
      createSession().get();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(SecureStore.setItem).not.toHaveBeenCalled();
    } finally {
      Platform.OS = original;
    }
  });
});
