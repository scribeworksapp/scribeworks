import * as SecureStore from 'expo-secure-store';
import { Linking } from 'react-native';
import type { Permissions, PermissionState } from '../core/permissions/types';
import type { CardPermission } from '../core/recorder/CardPermission';
import type { MicPermissionPort } from '../core/recorder/MicSource';
import { ASKED_KEY, createCardPermission } from './cardPermission';
import { micPermission } from './mic';

// Set when this service has asked for notifications, so a still-off switch reads as refused (Android 12 and iPhone have
// no prompt of their own for askOnce() to record).
const ASKED_HERE_KEY = 'setupAskedNotifications';

export interface PermissionsDeps {
  mic: MicPermissionPort;
  card: CardPermission;
  notificationsAsked(): Promise<boolean>;
  markNotificationsAsked(): Promise<void>;
}

const fromMic = (r: { granted: boolean; canAskAgain: boolean }): PermissionState =>
  r.granted ? 'allowed' : r.canAskAgain ? 'ask' : 'denied';

export function createPermissionsFrom(deps: PermissionsDeps): Permissions {
  const notifications = async (): Promise<PermissionState> => {
    if (await deps.card.enabled()) return 'allowed';
    return (await deps.notificationsAsked()) ? 'denied' : 'ask';
  };
  const state: Permissions['state'] = async (id) => {
    if (id === 'microphone') return fromMic(await deps.mic.get());
    if (id === 'notifications') return notifications();
    // TODO: the Android battery-optimisation check replaces this.
    return 'unsupported';
  };
  return {
    state,
    async request(id) {
      if (id === 'microphone') return fromMic(await deps.mic.request());
      if (id === 'notifications') {
        await deps.card.askOnce();
        await deps.markNotificationsAsked();
        return notifications();
      }
      return state(id);
    },
    async openSettings(id) {
      if (id === 'notifications') return deps.card.openSettings();
      return Linking.openSettings();
    },
  };
}

export function createPermissions(card: CardPermission = createCardPermission()): Permissions {
  return createPermissionsFrom({
    mic: micPermission,
    card,
    notificationsAsked: async () =>
      (await SecureStore.getItemAsync(ASKED_KEY)) !== null ||
      (await SecureStore.getItemAsync(ASKED_HERE_KEY)) !== null,
    markNotificationsAsked: () => SecureStore.setItemAsync(ASKED_HERE_KEY, 'yes'),
  });
}
