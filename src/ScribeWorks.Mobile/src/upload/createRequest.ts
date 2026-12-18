import type { LocalRecording, Segment, SpeakerTurn } from '../core/recordings/types';
import type { LanguageSpan } from '../core/languages/spans';
import type {
  CreateRecordingRequest,
  PhoneSpeakersBlock,
  ReplaceTranscriptRequest,
  TranscriptionDetails,
} from '../core/upload/RecordingsApi';

// The speakers block of a row whose speakers are done, or undefined; the same block goes in a create and a replace.
function speakersBlock(rec: LocalRecording, turns?: SpeakerTurn[]): PhoneSpeakersBlock | undefined {
  const speakers = rec.speakers?.state === 'done' ? rec.speakers : undefined;
  if (speakers && !turns) throw new Error('The speakers are done but their turns are missing');
  if (speakers && !speakers.engine) throw new Error('The speakers are done but have no engine');
  if (!speakers || !turns) return undefined;
  return {
    engine: speakers.engine as string,
    expected: speakers.expected,
    count: speakers.count,
    names: Object.entries(speakers.names)
      .map(([number, name]) => ({ number: Number(number), name }))
      .sort((a, b) => a.number - b.number),
    turns: turns.map((t) => ({ startMs: t.startMs, endMs: t.endMs, speaker: t.speaker })),
    owner: speakers.owner ?? null,
  };
}

// Each line as the server takes it: the speaker only with speakers done, the language only on a line that has one.
function lines(segments: Segment[], withSpeakers: boolean): Segment[] {
  return segments.map((s) => ({
    startMs: s.startMs,
    endMs: s.endMs,
    text: s.text,
    ...(s.language ? { language: s.language } : {}),
    ...(withSpeakers ? { speaker: s.speaker ?? null } : {}),
  })) as Segment[];
}

// The server answers 400 for a span that starts after the recording ends, which would stop the whole upload; a chip
// tapped in the last moment can be stamped after the file's own length, so such spans are left out.
function spansWithin(spans: readonly LanguageSpan[], durationMs: number): LanguageSpan[] {
  return spans
    .filter((span) => span.fromMs <= durationMs)
    .map((span) => ({ fromMs: span.fromMs, codes: [...span.codes] }));
}

// D32: how the row's transcript was made, for both requests. Only what the phone knows: a row from before has none of
// it, and a run that never finished has no finish time. Undefined when nothing is stored.
export function transcriptionDetails(rec: LocalRecording): TranscriptionDetails | undefined {
  const run = rec.transcription;
  if (!run) return undefined;
  return {
    ...(run.modelFileVersion ? { modelFileVersion: run.modelFileVersion } : {}),
    ...(run.appVersion ? { appVersion: run.appVersion } : {}),
    ...(run.osVersion ? { osVersion: run.osVersion } : {}),
    ...(run.finishedAt ? { finishedAt: run.finishedAt } : {}),
    transcribingMs: run.transcribingMs,
    heatPauses: run.heatPauses,
    batteryPauses: run.batteryPauses,
    ...(run.vocabularyHints !== undefined ? { vocabularyHints: run.vocabularyHints } : {}),
  };
}

// The body of a row the server transcribes: no lines, no speakers, no language or engine (the server fills them in), and
// the model the person asked for. Marks and the webhook choice go as they do for any row.
function buildServerCreateRequest(rec: LocalRecording, phoneName: string): CreateRecordingRequest {
  const transcribeOn = rec.transcribeOn as NonNullable<LocalRecording['transcribeOn']>;
  return {
    sourceKind: rec.sourceKind,
    sourceName: rec.sourceName,
    externalId: rec.externalId,
    title: rec.title,
    recordedAt: rec.recordedAt,
    durationMs: rec.durationMs,
    phoneName,
    segments: [],
    sendToWebhooks: rec.sendToWebhooks,
    transcribeOn: { where: transcribeOn.where, model: transcribeOn.model },
    ...(rec.bookmarksMs?.length ? { bookmarksMs: rec.bookmarksMs } : {}),
    ...(rec.startedFrom === 'lockScreen' ? { startedFrom: 'lockScreen' as const } : {}),
    ...(rec.languages?.length ? { languages: spansWithin(rec.languages, rec.durationMs) } : {}),
  };
}

// The C1 body of a row that finished transcribing. With C5 speakers done (and their turns), the body carries the
// speakers block and each segment's speaker; otherwise neither. A row with spans sends them (K6).
export function buildCreateRequest(
  rec: LocalRecording,
  segments: Segment[],
  phoneName: string,
  turns?: SpeakerTurn[],
  transcription?: TranscriptionDetails,
): CreateRecordingRequest {
  if (rec.transcribeOn) return buildServerCreateRequest(rec, phoneName);
  if (!rec.language || !rec.engine) {
    throw new Error('The transcript has no language or engine');
  }
  const speakers = speakersBlock(rec, turns);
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
    segments: lines(segments, speakers !== undefined),
    sendToWebhooks: rec.sendToWebhooks,
    ...(speakers ? { speakers } : {}),
    ...(rec.bookmarksMs?.length ? { bookmarksMs: rec.bookmarksMs } : {}),
    ...(rec.startedFrom === 'lockScreen' ? { startedFrom: 'lockScreen' as const } : {}),
    ...(rec.languages?.length ? { languages: spansWithin(rec.languages, rec.durationMs) } : {}),
    ...(transcription ? { transcription } : {}),
  };
}

// The K7 body of a transcript made again on the phone, for a row already on the server.
export function buildReplaceRequest(
  rec: LocalRecording,
  segments: Segment[],
  phoneName: string,
  transcribedAt: string,
  turns?: SpeakerTurn[],
  transcription?: TranscriptionDetails,
): ReplaceTranscriptRequest {
  if (!rec.language || !rec.engine) {
    throw new Error('The transcript has no language or engine');
  }
  if (!rec.languages?.length) throw new Error('The transcript has no languages');
  const speakers = speakersBlock(rec, turns);
  return {
    phoneName,
    language: rec.language,
    engine: rec.engine,
    transcribedAt,
    languages: spansWithin(rec.languages, rec.durationMs),
    segments: lines(segments, speakers !== undefined),
    ...(speakers ? { speakers } : {}),
    ...(transcription ? { transcription } : {}),
  };
}
