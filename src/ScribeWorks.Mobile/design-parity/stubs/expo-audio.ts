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

// The clip recorder of the voice profile screens. A scenario sets how long the clip has run and how loud it is; the
// recorder itself never touches a microphone.
export const RecordingPresets = { HIGH_QUALITY: {} };
export const recorderHarness = { ms: 0, metering: -30 };

export function useAudioRecorder() {
  return clipRecorder;
}
const clipRecorder = {
  isRecording: false,
  uri: null as string | null,
  prepareToRecordAsync: async () => undefined,
  record() {
    clipRecorder.isRecording = true;
    clipRecorder.uri = null;
  },
  async stop() {
    clipRecorder.isRecording = false;
    clipRecorder.uri = 'file:///harness/clip.m4a';
  },
  getStatus: () => ({ durationMillis: recorderHarness.ms, metering: recorderHarness.metering }),
};
