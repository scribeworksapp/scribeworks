import { harness, useHarnessVersion } from '../harnessState';

const noop = () => undefined;

export const RecordingPresets = { HIGH_QUALITY: {} };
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
export function useAudioRecorder() {
  return {
    uri: 'file:///harness.m4a',
    prepareToRecordAsync: async () => undefined,
    record: noop,
    stop: async () => undefined,
    getStatus: () => ({ durationMillis: harness.recorder.durationMillis }),
  };
}
export function useAudioRecorderState() {
  useHarnessVersion();
  return { ...harness.recorder };
}
