import type { RecordingsRepo } from '../recordings/RecordingsRepo';
import type { LocalRecording } from '../recordings/types';
import { onResume } from '../speakers/speakerState';
import type { Pipeline, Stage } from './Pipeline';

export interface PipelineDeps {
  repo: RecordingsRepo;
  signal: AbortSignal;
  now: () => string;
}

export interface RunningPipeline extends Pipeline {
  // Resolves when no run is in progress or pending.
  idle(): Promise<void>;
  // Aborts the stage in progress and resolves once idle. The row stays where it was; resume() resets it.
  stop(): Promise<void>;
}

function oldestFirst(a: LocalRecording, b: LocalRecording): number {
  return (
    a.createdAt.localeCompare(b.createdAt) ||
    a.recordedAt.localeCompare(b.recordedAt) ||
    a.id.localeCompare(b.id)
  );
}

// Sequential: one row at a time, the oldest row the first stage that has one accepts. No timers inside.
export function runPipeline(stages: Stage[], deps: PipelineDeps): RunningPipeline {
  const { repo } = deps;
  let running: Promise<void> | null = null;
  let again = false;
  let current: AbortController | null = null;
  let stopping = false;

  async function drain(signal: AbortSignal): Promise<void> {
    // A row a stage ran on without moving it on is not run again until the next kick.
    const tried = new Set<string>();
    for (;;) {
      if (signal.aborted) return;
      const rows = (await repo.list()).sort(oldestFirst);
      const next = stages
        .map((stage) => ({
          stage,
          rec: rows.find((r) => stage.accepts(r) && !tried.has(`${stage.name}:${r.id}`)),
        }))
        .find((candidate) => candidate.rec);
      if (!next?.rec) return;
      const { stage, rec } = next;
      tried.add(`${stage.name}:${rec.id}`);
      try {
        await stage.run(rec, {
          repo,
          signal,
          onProgress: (fraction) => void repo.update(rec.id, { progress: fraction }),
        });
      } catch (error) {
        if (signal.aborted) return;
        const message = error instanceof Error ? error.message : String(error);
        await repo.update(rec.id, { stage: 'failed', error: { stage: stage.name, message } });
      }
    }
  }

  function kick(): void {
    // A kick during stop() starts nothing: the rows are still waiting, and the next kick() or resume() drains them.
    if (stopping) return;
    if (running) {
      again = true;
      return;
    }
    running = (async () => {
      do {
        again = false;
        // Each drain has its own controller so stop() can end it; the caller's signal ends it too.
        const controller = new AbortController();
        const onAbort = () => controller.abort();
        if (deps.signal.aborted) controller.abort();
        else deps.signal.addEventListener('abort', onAbort, { once: true });
        current = controller;
        try {
          await drain(controller.signal);
        } finally {
          deps.signal.removeEventListener('abort', onAbort);
          current = null;
        }
      } while (again && !deps.signal.aborted);
    })().finally(() => {
      running = null;
    });
  }

  return {
    kick,
    async resume() {
      for (const rec of await repo.list()) {
        if (rec.stage === 'transcribing')
          await repo.update(rec.id, { stage: 'queued', progress: 0 });
        else if (rec.stage === 'diarizing')
          await repo.update(rec.id, {
            stage: 'queued',
            progress: 0,
            ...(rec.speakers && { speakers: onResume(rec.speakers) }),
          });
        else if (rec.stage === 'uploading')
          await repo.update(rec.id, {
            stage: rec.transcribeOn ? 'queued' : 'transcribed',
            progress: 0,
          });
      }
      kick();
    },
    async idle() {
      while (running) await running;
    },
    async stop() {
      stopping = true;
      again = false;
      current?.abort();
      try {
        while (running) await running;
      } finally {
        stopping = false;
      }
    },
  };
}
