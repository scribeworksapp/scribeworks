import type { SourceKind } from '../sources/types';

export type PipelineStage =
  | 'copying'
  | 'queued'
  | 'transcribing'
  | 'paused_battery'
  | 'paused_hot'
  | 'transcribed'
  | 'uploading'
  | 'waiting_network'
  | 'waiting_approval'
  | 'uploaded'
  | 'failed';

export interface Segment {
  startMs: number;
  endMs: number;
  text: string;
}

export interface LocalRecording {
  id: string;
  sourceKind: SourceKind;
  sourceName: string;
  externalId: string;
  title: string;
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
}
