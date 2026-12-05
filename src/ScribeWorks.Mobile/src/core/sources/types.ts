export type SourceKind = 'mic' | 'file' | 'plaud';

// Audio handed to the pipeline by any source. Dates are ISO 8601 with an offset.
export interface CapturedAudio {
  fileUri: string;
  mimeType: string;
  recordedAt: string;
  durationMs: number;
  sourceKind: SourceKind;
  sourceName: string;
  externalId: string;
  suggestedTitle?: string;
}

// One way to get audio in, as the sources screen lists it.
export interface RecordingSource {
  kind: SourceKind;
  name: string;
  description: string;
  route: string;
}

export interface SourcesRegistry {
  list(): RecordingSource[];
}
