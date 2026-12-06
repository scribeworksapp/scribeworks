import { harness, useHarnessVersion } from '../harnessState';

const noop = () => undefined;

export const getRecordingPermissionsAsync = async () => ({ granted: true, canAskAgain: true });
export const requestRecordingPermissionsAsync = getRecordingPermissionsAsync;
export const setAudioModeAsync = async () => undefined;
export const createAudioPlayer = () => ({ play: noop, pause: noop, seekTo: noop, remove: noop });

export function useAudioPlayer() {
  return { play: noop, pause: noop, seekTo: async () => undefined, remove: noop };
}
export function useAudioPlayerStatus() {
  useHarnessVersion();
  return { ...harness.player };
}
