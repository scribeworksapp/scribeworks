import type { LocalRecording, Segment } from '../core/recordings/types';
import type { CreateRecordingRequest } from '../core/upload/RecordingsApi';

// The C1 body of a row that finished transcribing.
export function buildCreateRequest(
  rec: LocalRecording,
  segments: Segment[],
  phoneName: string,
): CreateRecordingRequest {
  if (!rec.language || !rec.engine) {
    throw new Error('The transcript has no language or engine');
  }
  return {
    sourceKind: rec.sourceKind,
    sourceName: rec.sourceName,
    externalId: rec.externalId,
    title: rec.title,
    recordedAt: rec.recordedAt,
    durationMs: rec.durationMs,
    phoneName,
    language: rec.language,
    engine: rec.engine,
    segments,
    // TODO: send audioFollows when audio is queued behind the transcript, and the person's webhook choice.
    audioFollows: false,
    sendToWebhooks: true,
  };
}
