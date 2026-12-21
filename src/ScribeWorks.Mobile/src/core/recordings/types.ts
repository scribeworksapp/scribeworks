import type { LanguageSpan } from '../languages/spans';
import type { SourceKind } from '../sources/types';
import type { PhoneOwnerHint } from '../upload/RecordingsApi';

export type PipelineStage =
  | 'copying'
  | 'queued'
  | 'diarizing'
  | 'transcribing'
  | 'paused_battery'
  | 'paused_hot'
  | 'transcribed'
  | 'uploading'
  | 'waiting_network'
  | 'waiting_approval'
  | 'uploaded'
  // Uploaded, and waiting for the server's lines (SCR-1557): the server is transcribing it.
  | 'on_server'
  | 'failed';

export interface Segment {
  startMs: number;
  endMs: number;
  text: string;
  // The joined speaker number (1-based), or null when none was found; absent on rows from before speakers.
  speaker?: number | null;
  // The language the line was heard in (a code from the language list); absent when the model can't say.
  language?: string;
}

export interface SpeakerTurn {
  startMs: number;
  endMs: number;
  speaker: number;
}

export type SpeakersState = 'pending' | 'running' | 'done' | 'skipped' | 'failed';
export type SpeakersSkipReason = 'off' | 'no_models' | 'unavailable' | 'too_slow';

// Where speakers stand for one recording on the phone (C4).
export interface PhoneSpeakers {
  state: SpeakersState;
  tries: number;
  engine: string | null;
  expected: number | null;
  count: number;
  names: Record<number, string>;
  // The phone's guess at which speaker is its owner; absent until the phone makes one.
  owner?: PhoneOwnerHint | null;
  where: 'phone' | 'server' | null;
  reason?: SpeakersSkipReason;
  error?: string;
}

export interface LocalRecording {
  id: string;
  sourceKind: SourceKind;
  sourceName: string;
  externalId: string;
  title: string;
  // The title the server had when the phone last looked; absent until then. A row whose title still equals it follows the
  // server's next rename, and one renamed on the phone does not.
  serverTitle?: string;
  recordedAt: string;
  durationMs: number;
  audioUri: string | null;
  mimeType: string;
  stage: PipelineStage;
  progress: number;
  error?: { stage: string; message: string };
  serverId?: string;
  audioUploaded: boolean;
  // Upload this one recording's audio even though uploading audio is off; cleared once it is sent.
  uploadAudioOnce?: boolean;
  uploadedAt?: string;
  words?: number;
  language?: string;
  engine?: string;
  createdAt: string;
  // False keeps this recording's events away from webhooks; sent with the upload and set on the server later.
  sendToWebhooks: boolean;
  deletedAt?: string;
  // Marks the person made while recording, as ms offsets (pauses excluded); absent = none.
  bookmarksMs?: number[];
  // Absent = the recording was started in the app.
  startedFrom?: 'lockScreen';
  // Absent on rows from before on-phone speakers.
  speakers?: PhoneSpeakers;
  // The languages on while recording, by time (K2); absent on rows from before several languages.
  languages?: LanguageSpan[];
  // True while the server holds an older transcript than the phone's (a Transcribe again not yet sent).
  transcriptPending?: boolean;
  // How the current transcript is being made (D32, D33). Absent on rows from before.
  transcription?: TranscriptionRun;
  // Set when the server transcribes this recording instead of the phone (SCR-1557); absent = the phone does.
  transcribeOn?: TranscribeOn;
  // What the server last said about its transcription of this row; absent until the first check.
  server?: ServerRun;
}

export interface TranscribeOn {
  where: 'server';
  // The speech model ref the request names (K2), and its name as the person saw it.
  model: string;
  modelLabel: string;
}

export interface ServerRun {
  state: 'waiting_audio' | 'queued' | 'running' | 'done' | 'failed';
  progressPct: number | null;
  errorLabel?: string;
  modelLabel?: string;
  // Epoch ms: the server stage doesn't ask again before this.
  checkAfter?: number;
}

// The speech model a transcription started with (a resume uses it, D33) and what was measured while it ran. The
// finishing fields are written once the run ends.
export interface TranscriptionRun {
  modelId: string;
  // Time spent decoding phrases, summed over every run of this transcription.
  transcribingMs: number;
  heatPauses: number;
  batteryPauses: number;
  vocabularyHints?: boolean;
  modelFileVersion?: string;
  appVersion?: string;
  osVersion?: string;
  // ISO 8601 with an offset.
  finishedAt?: string;
}
