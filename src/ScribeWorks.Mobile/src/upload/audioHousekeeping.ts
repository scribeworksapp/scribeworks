import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import type { LocalRecording } from '../core/recordings/types';
import type { SpeakerWindowStore } from '../core/speakers/SpeakerWindowStore';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface HousekeepingDeps {
  repo: RecordingsRepo;
  removeFile: (uri: string) => Promise<void>;
  // The saved speaker windows go with the audio they were made from.
  windows: SpeakerWindowStore;
  // ISO time.
  now: () => string;
  // 0 keeps audio forever.
  keepAudioDays: number;
}

// A row whose audio is on the server and still has a local file.
export function hasLocalAudioOnServer(rec: LocalRecording): boolean {
  return rec.stage === 'uploaded' && rec.audioUploaded && rec.audioUri !== null;
}

// File cleanup only: the row stays, its local audio goes once it has been on the server for keepAudioDays.
export async function cleanUpAudio(rec: LocalRecording, deps: HousekeepingDeps): Promise<void> {
  if (!hasLocalAudioOnServer(rec) || !rec.uploadedAt || deps.keepAudioDays <= 0) return;
  const age = Date.parse(deps.now()) - Date.parse(rec.uploadedAt);
  if (age < deps.keepAudioDays * DAY_MS) return;
  await deps.removeFile(rec.audioUri as string);
  await deps.windows.clear(rec.id);
  await deps.repo.update(rec.id, { audioUri: null });
}
