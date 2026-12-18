import type { RecordingsRepo } from '../recordings/RecordingsRepo';
import type { LocalRecording, PipelineStage } from '../recordings/types';

export interface Pipeline {
  // Runs every stage over every row it accepts. Whatever changes the world calls this.
  kick(): void;
  // Returns rows left in transcribing to queued and rows left in uploading to transcribed (queued for a row the server transcribes), then kicks.
  resume(): Promise<void>;
}

export interface StageContext {
  repo: RecordingsRepo;
  signal: AbortSignal;
  onProgress: (fraction: number) => void;
}

export interface Stage {
  name: string;
  accepts(rec: LocalRecording): boolean;
  run(rec: LocalRecording, ctx: StageContext): Promise<void>;
}

const phoneTranscribeStages: readonly PipelineStage[] = ['queued', 'paused_battery', 'paused_hot'];
const uploadStages: readonly PipelineStage[] = [
  'transcribed',
  'waiting_network',
  'waiting_approval',
];

// What the transcribe, diarize, upload and server stages pick up, shared by the real stages and the fakes.
// A row the server transcribes (transcribeOn) never goes through the phone's transcribe or speakers stages.
export function transcribeAccepts(rec: LocalRecording): boolean {
  return phoneTranscribeStages.includes(rec.stage) && !rec.transcribeOn;
}

// A row the server transcribes is sent as soon as it is queued: it has no lines to wait for.
export function uploadAccepts(rec: LocalRecording): boolean {
  return uploadStages.includes(rec.stage) || (rec.stage === 'queued' && !!rec.transcribeOn);
}

// Uploaded, waiting for the server's lines, and not told to wait longer (server.checkAfter, epoch ms).
export function serverAccepts(rec: LocalRecording, now: number): boolean {
  return rec.stage === 'on_server' && (rec.server?.checkAfter ?? 0) <= now;
}
