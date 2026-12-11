import {
  getRecordingPermissionsAsync,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import { File } from 'expo-file-system';
import { useMemo } from 'react';
import { meterLevel } from '../../record/formatElapsed';

// The expo-audio edge for voice-profile clips. This is never the app's main recorder (the native lock-card module),
// which would save every stop as a recording. The spec fakes this interface.
export interface ChunkRecorder {
  // Asks for the mic if it isn't allowed yet.
  permission(): Promise<{ granted: boolean }>;
  start(): Promise<void>;
  // Stops and gives the temp file's uri, or null when nothing was recorded.
  stop(): Promise<string | null>;
  // 0 to 1.
  level(): number;
  elapsedMs(): number;
  // Stops if recording and deletes the file it made.
  discard(): Promise<void>;
  // Deletes a temp file the caller got from stop().
  deleteFile(uri: string): void;
}

// 16 kHz mono AAC in an .m4a, with the level meter on.
const clipOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  extension: '.m4a',
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 32000,
  isMeteringEnabled: true,
};

function removeFile(uri: string) {
  const file = new File(uri);
  if (file.exists) file.delete();
}

export function useChunkRecorder(): ChunkRecorder {
  const audio = useAudioRecorder(clipOptions);
  return useMemo(() => {
    let last: string | null = null;
    const stopRecording = async () => {
      if (!audio.isRecording) return;
      await audio.stop();
      last = audio.uri;
      // Set the mode back so the rest of the app plays as before.
      await setAudioModeAsync({ allowsRecording: false });
    };
    return {
      permission: async () => {
        const held = await getRecordingPermissionsAsync();
        if (held.granted) return { granted: true };
        const asked = await requestRecordingPermissionsAsync();
        return { granted: asked.granted };
      },
      start: async () => {
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await audio.prepareToRecordAsync();
        audio.record();
      },
      stop: async () => {
        last = null;
        await stopRecording();
        return last;
      },
      level: () => meterLevel(audio.getStatus().metering),
      elapsedMs: () => audio.getStatus().durationMillis,
      discard: async () => {
        last = null;
        try {
          await stopRecording();
        } finally {
          if (last) removeFile(last);
        }
      },
      deleteFile: removeFile,
    };
  }, [audio]);
}
