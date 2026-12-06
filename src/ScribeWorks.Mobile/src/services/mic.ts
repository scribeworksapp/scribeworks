import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync } from 'expo-audio';
import { File } from 'expo-file-system';
import type { Pipeline } from '../core/pipeline/Pipeline';
import type { MicPermissionPort, MicSource } from '../core/recorder/MicSource';
import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import { lockCardNative } from '../../modules/lock-card';
import { createNativeMicSource } from '../sources/mic/nativeMicSource';

const toPermission = (r: { granted: boolean; canAskAgain: boolean }) => ({
  granted: r.granted,
  canAskAgain: r.canAskAgain,
});

export const micPermission: MicPermissionPort = {
  get: async () => toPermission(await getRecordingPermissionsAsync()),
  request: async () => toPermission(await requestRecordingPermissionsAsync()),
};

export function createMic(repo: RecordingsRepo, pipeline: Pipeline): MicSource {
  return createNativeMicSource(lockCardNative(), {
    repo,
    pipeline,
    micPermission,
    fileExists: async (uri) => new File(uri).exists,
  });
}
