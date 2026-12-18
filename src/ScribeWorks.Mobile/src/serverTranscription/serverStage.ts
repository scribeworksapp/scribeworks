import type { Stage } from '../core/pipeline/Pipeline';
import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import type { RecordingsApi } from '../core/upload/RecordingsApi';
import type { UploadSettings } from '../core/upload/UploadSettings';

export interface ServerStageDeps {
  repo: RecordingsRepo;
  recordingsApi: RecordingsApi;
  uploadSettings: UploadSettings;
  removeFile: (uri: string) => Promise<void>;
  // Epoch ms, compared with server.checkAfter.
  now: () => number;
}

// The stage after upload: asks the server how its transcription of an uploaded row is going, and takes the lines when done.
// TODO: accept rows with serverAccepts(rec, now()) and read the server's state into rec.server, then bring the lines down
// and finish the row; until then it accepts nothing, so no row ever reaches it.
export function createServerStage(deps: ServerStageDeps): Stage {
  void deps;
  return {
    name: 'server',
    accepts: () => false,
    run: async () => undefined,
  };
}
