import type { WindowResult } from '../speakers/Diarizer';
import type { HeadStartPiece } from './HeadStart';
import type { AdvanceInput, AdvanceResult, LiveAudioRef, LiveJobs } from './LiveJobs';

export type LiveJobCall =
  | {
      kind: 'findSpeakers';
      window: { index: number; startMs: number; endMs: number };
      ran: boolean;
    }
  | { kind: 'advance'; modelId: string; toMs: number; pieces: number };

export interface FakeLiveJobsScript {
  // The result for a window index; absent = a window with no speech.
  windows?: Record<number, WindowResult>;
  // One entry per advance call in order, each the pieces that call finds. Absent = none.
  advances?: HeadStartPiece[][];
}

export interface FakeLiveJobs extends LiveJobs {
  calls: LiveJobCall[];
  // The next job waits before it asks mayStart or keepGoing ('start'), or after it has asked and before it gives its
  // result ('running'). Call the returned function to let it go.
  hold(at?: 'start' | 'running'): () => void;
}

const emptyWindow = (index: number, startMs: number, endMs: number): WindowResult => ({
  index,
  startMs,
  endMs,
  turns: [],
  speakers: [],
});

export function createFakeLiveJobs(script: FakeLiveJobsScript = {}): FakeLiveJobs {
  const holds: { at: 'start' | 'running'; gate: Promise<void> }[] = [];
  let advanceNo = 0;
  const calls: LiveJobCall[] = [];
  // The first queued hold of this kind is used by the next job that reaches that point.
  const wait = async (at: 'start' | 'running') => {
    const i = holds.findIndex((h) => h.at === at);
    if (i < 0) return;
    const [{ gate }] = holds.splice(i, 1);
    await gate;
  };
  return {
    calls,
    hold(at = 'start') {
      let release: () => void = () => undefined;
      holds.push({ at, gate: new Promise<void>((resolve) => (release = resolve)) });
      return release;
    },
    async findSpeakers(_audio: LiveAudioRef, window, mayStart) {
      await wait('start');
      const ran = mayStart();
      calls.push({ kind: 'findSpeakers', window, ran });
      if (!ran) return null;
      await wait('running');
      return (
        script.windows?.[window.index] ?? emptyWindow(window.index, window.startMs, window.endMs)
      );
    },
    transcription(modelId, fromMs) {
      let covered = fromMs;
      return {
        async advance(input: AdvanceInput): Promise<AdvanceResult> {
          await wait('start');
          const scripted = script.advances?.[advanceNo++] ?? [];
          const pieces: HeadStartPiece[] = [];
          if (input.keepGoing()) {
            await wait('running');
            for (const piece of scripted) {
              pieces.push(piece);
              covered = piece.endMs;
              if (!input.keepGoing()) break;
            }
            if (pieces.length === scripted.length) covered = input.toMs;
          }
          calls.push({ kind: 'advance', modelId, toMs: input.toMs, pieces: pieces.length });
          return { pieces, coveredToMs: covered, decodeMs: 0, vocabularyHints: false };
        },
      };
    },
  };
}
