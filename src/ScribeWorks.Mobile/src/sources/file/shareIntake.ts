import type { RecordingsRepo } from '../../core/recordings/RecordingsRepo';
import type { LocalRecording } from '../../core/recordings/types';
import type { CapturedAudio } from '../../core/sources/types';
import type { FileSource } from './fileSource';

export interface ImportedRecording {
  recording: LocalRecording;
  // False when the same file was already added: the existing recording comes back and the new copy is discarded.
  created: boolean;
}

// Adds a captured file (from the picker or the share sheet) to the phone's recordings, queued for transcription.
export async function addCapturedFile(
  repo: RecordingsRepo,
  files: FileSource,
  audio: CapturedAudio,
  title: string,
): Promise<ImportedRecording> {
  const result = await repo.add({
    sourceKind: audio.sourceKind,
    sourceName: audio.sourceName,
    externalId: audio.externalId,
    title,
    recordedAt: audio.recordedAt,
    durationMs: audio.durationMs,
    audioUri: audio.fileUri,
    mimeType: audio.mimeType,
  });
  if (!result.created) await files.discard(audio);
  return result;
}

export type ShareIntakeFile = { path: string; fileName: string; mimeType: string };

// The first file the share sheet handed over, or null when there is none.
export function firstSharedFile(
  shared: { files: ShareIntakeFile[] | null } | undefined,
): { uri: string; name: string; mimeType: string } | null {
  const file = shared?.files?.[0];
  return file ? { uri: file.path, name: file.fileName, mimeType: file.mimeType } : null;
}
