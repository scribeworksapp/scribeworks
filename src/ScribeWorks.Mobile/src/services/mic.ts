import type { Pipeline } from '../core/pipeline/Pipeline';
import type { MicSource } from '../core/recorder/MicSource';
import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import { lockCardNative } from '../../modules/lock-card';
import { createNativeMicSource } from '../sources/mic/nativeMicSource';

// TODO: pass the real mic permission (expo-audio's permission functions) and a file check (expo-file-system) when the
// session is built; the placeholder ignores them.
export function createMic(repo: RecordingsRepo, pipeline: Pipeline): MicSource {
  return createNativeMicSource(lockCardNative(), {
    repo,
    pipeline,
    micPermission: {
      get: () => Promise.reject(new Error('Not built yet')),
      request: () => Promise.reject(new Error('Not built yet')),
    },
    fileExists: () => Promise.reject(new Error('Not built yet')),
  });
}
