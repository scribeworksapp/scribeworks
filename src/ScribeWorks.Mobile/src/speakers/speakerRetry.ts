import type { LocalRecording, PipelineStage } from '../core/recordings/types';
import type { SpeakerRetry } from '../core/speakers/SpeakerRetry';
import { retry as resetSpeakers } from '../core/speakers/speakerState';
import { speakerOf } from '../core/speakers/turnCut';
import type { RecordingsApi } from '../core/upload/RecordingsApi';
import { diarizeRow, type DiarizeStageDeps } from './diarizeStage';
import { phoneSpeakersRequest } from './speakerRerun';

export interface SpeakerRetryDeps extends DiarizeStageDeps {
  api: RecordingsApi;
  phoneName: string;
}

// The transcript is done: finding speakers again must not touch the row's stage, and nothing re-transcribes.
const AFTER_TRANSCRIPT: readonly PipelineStage[] = [
  'transcribed',
  'waiting_network',
  'waiting_approval',
  'uploaded',
];

export function createSpeakerRetry(deps: SpeakerRetryDeps): SpeakerRetry {
  const { repo, windows, api, phoneName, speakerModels } = deps;
  const running = new Set<string>();
  const canRetry = (rec: LocalRecording) => {
    const s = rec.speakers;
    if (!s || rec.audioUri === null || running.has(rec.id)) return false;
    if (!AFTER_TRANSCRIPT.includes(rec.stage)) return false;
    if (s.state === 'failed') return true;
    return (
      s.state === 'skipped' &&
      (s.reason === 'unavailable' || s.reason === 'no_models') &&
      speakerModels.state(speakerModels.selectedId()).status === 'ready'
    );
  };
  return {
    canRetry,
    async retry(recordingId, onProgress = () => {}) {
      const rec = await repo.get(recordingId);
      if (!rec) throw new Error('The recording is gone');
      if (!canRetry(rec)) throw new Error("This phone can't try again for this recording");
      const before = rec.speakers as NonNullable<LocalRecording['speakers']>;
      running.add(recordingId);
      try {
        await windows.clear(recordingId);
        await repo.update(recordingId, { speakers: resetSpeakers(before) });
        const fresh = (await repo.get(recordingId)) as LocalRecording;
        await diarizeRow(
          deps,
          fresh,
          { repo, signal: new AbortController().signal, onProgress },
          { keepStage: true },
        );
        const after = (await repo.get(recordingId)) as LocalRecording;
        const found = after.speakers;
        if (found?.state !== 'done') {
          // Stopped without an answer: the row goes back to where it was, so the notice and Try again stay.
          const message = found?.error ?? "The phone couldn't find the speakers";
          await windows.clear(recordingId);
          await repo.update(recordingId, { speakers: { ...before, error: message } });
          throw new Error(message);
        }
        const turns = await repo.turns(recordingId);
        const lines = (await repo.segments(recordingId)).map((s) =>
          speakerOf(s.startMs, s.endMs, turns),
        );
        await repo.updateSegmentSpeakers(recordingId, lines);
        if (after.serverId)
          await api.putPhoneSpeakers(
            after.serverId,
            phoneSpeakersRequest(phoneName, found, turns, lines),
          );
      } finally {
        running.delete(recordingId);
      }
    },
  };
}
