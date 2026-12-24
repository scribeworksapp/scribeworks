import { known } from '../compat/known';
import { readCleanup } from '../cleanup/readCleanup';
import {
  speakerMatches,
  speakerUnmatches,
  speakersSources,
  speakersStates,
  type SpeakersView,
} from '../speakers/SpeakersApi';
import { readSummary } from '../summary/readSummary';
import {
  serverPageAccesses,
  serverSourceKinds,
  serverTranscriptionStates,
  type ServerRecordingPage,
  type ServerTranscriptionStatus,
} from '../upload/RecordingsApi';

// The speakers part of a recording page; the speakers client reads the same part.
export function readSpeakersView(view: SpeakersView): SpeakersView {
  return {
    ...view,
    state: known(speakersStates, view.state),
    source: view.source === null ? null : known(speakersSources, view.source),
    matchNote: view.matchNote ?? null,
    rows: view.rows.map((row) => ({
      ...row,
      match: row.match === null ? null : known(speakerMatches, row.match),
      matchTip: row.matchTip ?? null,
      unmatch: row.unmatch ? known(speakerUnmatches, row.unmatch) : null,
      unmatchLabel: row.unmatchLabel ?? null,
    })),
  };
}

export function readServerTranscription(
  status: ServerTranscriptionStatus,
): ServerTranscriptionStatus {
  return { ...status, state: known(serverTranscriptionStates, status.state) };
}

// What a page from a server older than server transcription stands for: the phone transcribed it.
const noServerTranscription: ServerTranscriptionStatus = {
  state: 'none',
  progressPct: null,
  queuePosition: null,
  statusLabel: null,
  errorLabel: null,
  modelLabel: null,
  whereLabel: null,
  modelNote: null,
  canRetry: false,
};

// The reply is parsed JSON, so each closed set goes through `known` before any screen sees it.
export function readRecordingPage(
  reply: Omit<ServerRecordingPage, 'transcription'> & Partial<ServerRecordingPage>,
): ServerRecordingPage {
  return {
    ...reply,
    sourceKind: known(serverSourceKinds, reply.sourceKind),
    access: known(serverPageAccesses, reply.access),
    speakers: readSpeakersView(reply.speakers),
    summary: readSummary(reply.summary),
    cleanup: readCleanup(reply.cleanup),
    transcription: reply.transcription
      ? readServerTranscription(reply.transcription)
      : noServerTranscription,
  };
}
