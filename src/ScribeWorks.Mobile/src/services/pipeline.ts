import { runPipeline } from '../core/pipeline/runPipeline';
import type { Pipeline, Stage } from '../core/pipeline/Pipeline';
import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import { createRepo } from './repo';

// The real pipeline, which the host also tells whether the app is in the foreground.
export interface HostedPipeline extends Pipeline {
  // false: the stage in progress finishes, then no stage picks up another row until true.
  setActive(active: boolean): void;
  // Aborts the stage in progress and resolves once the pipeline is idle. resume() then returns rows to their waiting stage.
  stop(): Promise<void>;
  // Resolves when no drain is running or pending.
  idle(): Promise<void>;
}

export function isHostedPipeline(pipeline: Pipeline): pipeline is HostedPipeline {
  return 'setActive' in pipeline;
}

export interface PipelineOptions {
  repo?: RecordingsRepo;
  // The stages are wired by createServices, which owns what they depend on.
  stages: Stage[];
}

// Defaults to the app's repo.
export function createPipeline(options: PipelineOptions): HostedPipeline {
  let active = true;
  const gate = (stage: Stage): Stage => ({
    ...stage,
    accepts: (rec) => active && stage.accepts(rec),
  });
  const runner = runPipeline(options.stages.map(gate), {
    repo: options.repo ?? createRepo(),
    signal: new AbortController().signal,
    now: () => new Date().toISOString(),
  });
  const setActive = (next: boolean) => {
    active = next;
  };
  return {
    kick: runner.kick,
    resume: runner.resume,
    setActive,
    async stop() {
      // TODO: also abort the stage in progress, then wait for the pipeline to go idle.
      setActive(false);
    },
    idle: runner.idle,
  };
}
