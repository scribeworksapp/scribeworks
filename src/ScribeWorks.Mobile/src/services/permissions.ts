import * as SecureStore from 'expo-secure-store';
import { AppState, Linking, Platform } from 'react-native';
import { lockedSyncNative } from '../../modules/lock-card';
import type { Permissions, PermissionState } from '../core/permissions/types';
import type { CardPermission } from '../core/recorder/CardPermission';
import type { MicPermissionPort } from '../core/recorder/MicSource';
import { ASKED_KEY, createCardPermission } from './cardPermission';
import { micPermission } from './mic';

// Set when this service has asked for notifications, so a still-off switch reads as refused (Android 12 and iPhone have
// no prompt of their own for askOnce() to record).
const ASKED_HERE_KEY = 'setupAskedNotifications';

// Android's battery-optimisation exemption. Absent on iOS, where background is 'unsupported'.
export interface BackgroundPort {
  isExempt(): boolean;
  openSettings(): void;
  // Resolves when the app returns to the front, or false after timeoutMs.
  waitForReturn(timeoutMs: number): Promise<boolean>;
}

// How long request('background') waits for the person to come back from the system's setting.
export const BACKGROUND_RETURN_TIMEOUT_MS = 2 * 60 * 1000;

export interface PermissionsDeps {
  background?: BackgroundPort;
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
  const background = (): PermissionState => {
    if (!deps.background) return 'unsupported';
    return deps.background.isExempt() ? 'allowed' : 'ask';
  };
  const state: Permissions['state'] = async (id) => {
    if (id === 'microphone') return fromMic(await deps.mic.get());
    if (id === 'notifications') return notifications();
    return background();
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
      if (id === 'background' && deps.background) {
        const returned = deps.background.waitForReturn(BACKGROUND_RETURN_TIMEOUT_MS);
        deps.background.openSettings();
        return (await returned) ? background() : 'ask';
      }
      return state(id);
    },
    async openSettings(id) {
      if (id === 'notifications') return deps.card.openSettings();
      if (id === 'background' && deps.background) return deps.background.openSettings();
      return Linking.openSettings();
    },
  };
}

function androidBackground(): BackgroundPort | undefined {
  if (Platform.OS !== 'android') return undefined;
  const native = lockedSyncNative();
  if (!native.isIgnoringBatteryOptimizations || !native.openBatteryOptimizationSettings)
    return undefined;
  return {
    isExempt: () => native.isIgnoringBatteryOptimizations!(),
    openSettings: () => native.openBatteryOptimizationSettings!(),
    waitForReturn: (timeoutMs) =>
      new Promise((resolve) => {
        const done = (returned: boolean) => {
          clearTimeout(timer);
          subscription.remove();
          resolve(returned);
        };
        const subscription = AppState.addEventListener('change', (next) => {
          if (next === 'active') done(true);
        });
        const timer = setTimeout(() => done(false), timeoutMs);
      }),
  };
}

export function createPermissions(card: CardPermission = createCardPermission()): Permissions {
  return createPermissionsFrom({
    mic: micPermission,
    card,
    background: androidBackground(),
    notificationsAsked: async () =>
      (await SecureStore.getItemAsync(ASKED_KEY)) !== null ||
      (await SecureStore.getItemAsync(ASKED_HERE_KEY)) !== null,
    markNotificationsAsked: () => SecureStore.setItemAsync(ASKED_HERE_KEY, 'yes'),
  });
}
