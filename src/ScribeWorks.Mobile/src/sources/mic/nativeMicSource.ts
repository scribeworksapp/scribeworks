import type { Pipeline } from '../../core/pipeline/Pipeline';
import type { MicPermissionPort, MicSource } from '../../core/recorder/MicSource';
import type { RecordingsRepo } from '../../core/recordings/RecordingsRepo';
import type { LockCardNative } from '../../../modules/lock-card';

const notBuilt = () => Promise.reject(new Error('Not built yet'));

// TODO: the real session (permission, native start/stop, draining pending stops into the repo) replaces this placeholder.
export function createNativeMicSource(
  lockCard: LockCardNative,
  deps: {
    repo: RecordingsRepo;
    pipeline: Pipeline;
    micPermission: MicPermissionPort;
    fileExists(uri: string): Promise<boolean>;
  },
): MicSource {
  void lockCard;
  void deps;
  return {
    start: notBuilt,
    pause: notBuilt,
    resume: notBuilt,
    bookmark: notBuilt,
    setTitle: () => {
      throw new Error('Not built yet');
    },
    stop: notBuilt,
    discard: notBuilt,
    status: () => ({ phase: 'idle', id: null, elapsedMs: 0, meteringDb: null, bookmarkCount: 0 }),
    subscribe: () => {
      throw new Error('Not built yet');
    },
    drain: async () => undefined,
  };
}
