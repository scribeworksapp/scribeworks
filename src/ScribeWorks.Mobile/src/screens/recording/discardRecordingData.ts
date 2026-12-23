import type { HeadStarts } from '../../core/headStart/HeadStart';
import type { SpeakerWindowStore } from '../../core/speakers/SpeakerWindowStore';
import type { LocalRecording } from '../../core/recordings/types';

// What a deleted recording leaves nothing of: its audio file, its saved speaker windows and its head start.
export async function discardRecordingData(
  deps: {
    deleteFile(uri: string): void;
    speakerWindows: Pick<SpeakerWindowStore, 'clear'>;
    headStarts: Pick<HeadStarts, 'clear'>;
  },
  rec: Pick<LocalRecording, 'id' | 'externalId' | 'audioUri'>,
): Promise<void> {
  if (rec.audioUri) deps.deleteFile(rec.audioUri);
  await deps.speakerWindows.clear(rec.id);
  await deps.headStarts.clear(rec.externalId);
}
