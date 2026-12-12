import * as SecureStore from 'expo-secure-store';
import { Linking, PermissionsAndroid, Platform } from 'react-native';
import { lockCardNative } from '../../modules/lock-card';
import type { CardPermission } from '../core/recorder/CardPermission';

export const ASKED_KEY = 'lockCardAskedNotifications';
const ANDROID_13 = 33;

// The lock-screen card needs notifications (Android) or Live Activities (iPhone). Android 13+ asks once per install;
// after that the person turns it on in the system settings.
export function createCardPermission(): CardPermission {
  const enabled = () => lockCardNative().cardsEnabled();
  return {
    enabled,
    async askOnce() {
      if (Platform.OS !== 'android' || Number(Platform.Version) < ANDROID_13) return enabled();
      if ((await SecureStore.getItemAsync(ASKED_KEY)) === null) {
        await SecureStore.setItemAsync(ASKED_KEY, 'yes');
        await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      }
      return enabled();
    },
    async willAsk() {
      if (Platform.OS !== 'android' || Number(Platform.Version) < ANDROID_13) return false;
      return (await SecureStore.getItemAsync(ASKED_KEY)) === null;
    },
    openSettings: () => Linking.openSettings(),
  };
}
