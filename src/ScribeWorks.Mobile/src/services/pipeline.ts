import { runPipeline } from '../core/pipeline/runPipeline';
import type { Pipeline, Stage } from '../core/pipeline/Pipeline';
import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import { createRepo } from './repo';
import { createTranscribeStage } from './transcribeStage';
import { createUploadStage } from './uploadStage';

// The real pipeline, which the host also tells whether the app is in the foreground.
export interface HostedPipeline extends Pipeline {
  // false: the stage in progress finishes, then no stage picks up another row until true.
  setActive(active: boolean): void;
}

export function isHostedPipeline(pipeline: Pipeline): pipeline is HostedPipeline {
  return 'setActive' in pipeline;
}

export interface PipelineOptions {
  repo?: RecordingsRepo;
  stages?: Stage[];
}

// Defaults to the app's repo and the real transcribe and upload stages.
export function createPipeline(options: PipelineOptions = {}): HostedPipeline {
  let active = true;
  const gate = (stage: Stage): Stage => ({
    ...stage,
    accepts: (rec) => active && stage.accepts(rec),
  });
  const runner = runPipeline(
    (options.stages ?? [createTranscribeStage(), createUploadStage()]).map(gate),
    {
      repo: options.repo ?? createRepo(),
      signal: new AbortController().signal,
      now: () => new Date().toISOString(),
    },
  );
  return {
    kick: runner.kick,
    resume: runner.resume,
    setActive(next) {
      active = next;
    },
  };
}
