import type { LocalRecording, Segment, SpeakerTurn } from '../core/recordings/types';
import type { CreateRecordingRequest } from '../core/upload/RecordingsApi';

// The C1 body of a row that finished transcribing. With C5 speakers done (and their turns), the body carries the
// speakers block and each segment's speaker; otherwise neither.
export function buildCreateRequest(
  rec: LocalRecording,
  segments: Segment[],
  phoneName: string,
  turns?: SpeakerTurn[],
): CreateRecordingRequest {
  if (!rec.language || !rec.engine) {
    throw new Error('The transcript has no language or engine');
  }
  const speakers = rec.speakers?.state === 'done' ? rec.speakers : undefined;
  if (speakers && !turns) throw new Error('The speakers are done but their turns are missing');
  if (speakers && !speakers.engine) throw new Error('The speakers are done but have no engine');
  const lines = speakers
    ? segments.map((s) => ({
        startMs: s.startMs,
        endMs: s.endMs,
        text: s.text,
        speaker: s.speaker ?? null,
      }))
    : segments.map((s) => ({ startMs: s.startMs, endMs: s.endMs, text: s.text }));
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
    segments: lines,
    sendToWebhooks: rec.sendToWebhooks,
    ...(speakers && turns
      ? {
          speakers: {
            engine: speakers.engine as string,
            expected: speakers.expected,
            count: speakers.count,
            names: Object.entries(speakers.names)
              .map(([number, name]) => ({ number: Number(number), name }))
              .sort((a, b) => a.number - b.number),
            turns: turns.map((t) => ({ startMs: t.startMs, endMs: t.endMs, speaker: t.speaker })),
            owner: speakers.owner ?? null,
          },
        }
      : {}),
    ...(rec.bookmarksMs?.length ? { bookmarksMs: rec.bookmarksMs } : {}),
    ...(rec.startedFrom === 'lockScreen' ? { startedFrom: 'lockScreen' as const } : {}),
  };
}
