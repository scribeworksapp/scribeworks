import type { RecordingsRepo } from '../recordings/RecordingsRepo';
import type { LocalRecording, PipelineStage } from '../recordings/types';

export interface Pipeline {
  // Runs every stage over every row it accepts. Whatever changes the world calls this.
  kick(): void;
  // Returns rows left in transcribing to queued and rows left in uploading to transcribed, then kicks.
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

// What the transcribe and upload stages pick up, shared by the real stages and the fakes.
export const transcribeAccepts: readonly PipelineStage[] = [
  'queued',
  'paused_battery',
  'paused_hot',
];
export const uploadAccepts: readonly PipelineStage[] = [
  'transcribed',
  'waiting_network',
  'waiting_approval',
];
