import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync } from 'expo-audio';
import { File } from 'expo-file-system';
import type { HeadStarts } from '../core/headStart/HeadStart';
import type { Pipeline } from '../core/pipeline/Pipeline';
import type { MicPermissionPort, MicSource } from '../core/recorder/MicSource';
import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import type { ModelStore } from '../core/transcribe/ModelStore';
import { lockCardNative } from '../../modules/lock-card';
import { defaultSpansOf } from '../sources/mic/defaultSpans';
import { createNativeMicSource } from '../sources/mic/nativeMicSource';

const toPermission = (r: { granted: boolean; canAskAgain: boolean }) => ({
  granted: r.granted,
  canAskAgain: r.canAskAgain,
});

export const micPermission: MicPermissionPort = {
  get: async () => toPermission(await getRecordingPermissionsAsync()),
  request: async () => toPermission(await requestRecordingPermissionsAsync()),
};

export function createMic(
  repo: RecordingsRepo,
  pipeline: Pipeline,
  models: ModelStore,
  headStarts: HeadStarts,
): MicSource {
  return createNativeMicSource(lockCardNative(), {
    defaultSpans: defaultSpansOf(models),
    repo,
    pipeline,
    headStarts,
    micPermission,
    fileExists: async (uri) => new File(uri).exists,
  });
}
