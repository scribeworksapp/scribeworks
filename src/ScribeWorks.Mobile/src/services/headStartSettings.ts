import { Platform } from 'react-native';
import type { HeadStartSettings } from '../core/headStart/HeadStartSettings';
import { createFileHeadStartSettingsPort } from '../headStart/fileHeadStartSettings';
import { createStoredHeadStartSettings } from '../headStart/storedHeadStartSettings';

export function createHeadStartSettings(): HeadStartSettings {
  return createStoredHeadStartSettings(
    createFileHeadStartSettingsPort(),
    Platform.OS === 'ios' ? 'ios' : 'android',
  );
}
