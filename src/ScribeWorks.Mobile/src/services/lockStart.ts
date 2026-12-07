import * as Device from 'expo-device';
import { Linking, Platform } from 'react-native';
import { lockCardNative } from '../../modules/lock-card';
import type { CardPermission } from '../core/recorder/CardPermission';
import type { LockStartSetup } from '../core/recorder/LockStartSetup';
import { createLockStartSetup } from '../sources/mic/lockStartSetup';
import { micPermission } from './mic';

export function createLockStart(cardPermission: CardPermission): LockStartSetup {
  return createLockStartSetup(
    lockCardNative(),
    micPermission,
    cardPermission,
    Platform.OS === 'ios' ? 'ios' : 'android',
    { manufacturer: Device.manufacturer, modelId: Device.modelId },
    () => Linking.sendIntent('android.settings.SETTINGS'),
  );
}
