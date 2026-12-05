import {
  getRecordingPermissionsAsync,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  type AudioRecorder,
  type RecordingOptions,
} from 'expo-audio';
import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import type { MicPorts } from './micSource';

// AAC in .m4a, mono, 16 kHz (the platform picks the nearest it supports), with metering for the level meter.
export const micRecordingOptions: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 64000,
  isMeteringEnabled: true,
};

const toPermission = (r: { granted: boolean; canAskAgain: boolean }) => ({
  granted: r.granted,
  canAskAgain: r.canAskAgain,
});

// The real ports over expo-audio's recorder (a hook's recorder, so the screen can also read its level).
export function createExpoMicPorts(recorder: AudioRecorder): MicPorts {
  return {
    getPermission: async () => toPermission(await getRecordingPermissionsAsync()),
    requestPermission: async () => toPermission(await requestRecordingPermissionsAsync()),
    startRecording: async () => {
      // Set before prepare: prepareToRecordAsync binds the foreground service only if the mode already asked for it
      // (AudioRecorder.kt:98), and record() throws when the service is not bound (AudioRecorder.kt:116).
      await setAudioModeAsync({
        allowsRecording: true,
        allowsBackgroundRecording: true,
        playsInSilentMode: true,
        shouldPlayInBackground: true,
      });
      await recorder.prepareToRecordAsync();
      recorder.record();
    },
    pauseRecording: async () => {
      recorder.pause();
    },
    // expo-audio resumes a paused recorder with record().
    resumeRecording: async () => {
      recorder.record();
    },
    stopRecording: async () => {
      const durationMs = recorder.getStatus().durationMillis;
      await recorder.stop();
      if (!recorder.uri) throw new Error('The recorder wrote no file');
      return { uri: recorder.uri, durationMs };
    },
    storeFile: async (uri, id) => {
      // Directory uris end with a slash.
      const folderUri = `${Paths.document.uri}recordings/`;
      new Directory(folderUri).create({ intermediates: true, idempotent: true });
      const target = new File(`${folderUri}${id}.m4a`);
      await new File(uri).move(target);
      return target.uri;
    },
    removeFile: async (uri) => {
      const file = new File(uri);
      if (file.exists) file.delete();
    },
    newId: randomUUID,
    now: () => new Date(),
  };
}
