import { Platform } from 'react-native';

// Bluetooth recorders are left out of the first Android release. Only the background-copy service copies from them, and
// its connectedDevice service needs a Play declaration with a video. docs/mobile-release.md says how to bring them back.
export function recordersAvailable(): boolean {
  return Platform.OS !== 'android';
}
