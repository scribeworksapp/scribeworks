import type { LanguageSpan } from '../languages/spans';
import type { SourceKind } from '../sources/types';
import type {
  LocalRecording,
  PipelineStage,
  Segment,
  SpeakerTurn,
  TranscribeOn,
} from './types';

export interface NewRecording {
  sourceKind: SourceKind;
  sourceName: string;
  externalId: string;
  title: string;
  recordedAt: string;
  durationMs: number;
  audioUri: string | null;
  mimeType: string;
  // Defaults to 'queued'; a source still copying from a device adds 'copying'.
  stage?: PipelineStage;
  bookmarksMs?: number[];
  startedFrom?: 'lockScreen';
  languages?: LanguageSpan[];
  // The server transcribes this one (SCR-1557).
  transcribeOn?: TranscribeOn;
}

export type RecordingPatch = Partial<
  Omit<
    LocalRecording,
    'id' | 'sourceKind' | 'externalId' | 'createdAt' | 'bookmarksMs' | 'startedFrom'
  >
>;

export interface RecordingsRepo {
  // Idempotent on sourceKind + externalId, deleted rows included (a deleted recording stays deleted).
  add(input: NewRecording): Promise<{ recording: LocalRecording; created: boolean }>;
  // True when a row exists for the pair, soft-deleted rows included: what add would not create.
  hasExternalId(sourceKind: SourceKind, externalId: string): Promise<boolean>;
  // Newest recordedAt first, without deleted rows.
  list(filter?: { sourceKind?: SourceKind }): Promise<LocalRecording[]>;
  // Deleted rows included, so a stage can still see what it holds.
  get(id: string): Promise<LocalRecording | undefined>;
  segments(id: string): Promise<Segment[]>;
  appendSegments(id: string, segments: Segment[]): Promise<void>;
  clearSegments(id: string): Promise<void>;
  // The speaker turns of the recording, in order; empty when none were saved.
  turns(id: string): Promise<SpeakerTurn[]>;
  // Replaces every saved turn.
  saveTurns(id: string, turns: SpeakerTurn[]): Promise<void>;
  // Sets the speaker of each line by its position; the length must equal the line count.
  updateSegmentSpeakers(id: string, speakers: (number | null)[]): Promise<void>;
  update(id: string, patch: RecordingPatch): Promise<LocalRecording>;
  // Title of 1-200 characters after trimming; otherwise throws.
  rename(id: string, title: string): Promise<LocalRecording>;
  softDelete(id: string): Promise<void>;
  subscribe(listener: () => void): () => void;
}
