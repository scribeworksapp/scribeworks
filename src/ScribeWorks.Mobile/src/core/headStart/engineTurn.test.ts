import { describe, expect, it } from 'vitest';
import type { Diarizer, WindowResult } from '../speakers/Diarizer';
import type { Transcriber } from '../transcribe/Transcriber';
import { createEngineTurn, turnedDiarizer, turnedTranscriber } from './engineTurn';

// A job that runs until its gate opens, noting when it starts and ends.
function gated(log: string[], name: string) {
  let open!: () => void;
  const gate = new Promise<void>((resolve) => (open = resolve));
  return {
    open,
    work: async () => {
      log.push(`${name} start`);
      await gate;
      log.push(`${name} end`);
      return name;
    },
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('engine turn', () => {
  it('EngineTurn_WhenTwoJobs_RunsOneAtATime', async () => {
    const turn = createEngineTurn();
    const log: string[] = [];
    const a = gated(log, 'a');
    const b = gated(log, 'b');
    const first = turn.run('pipeline', null, a.work);
    const second = turn.run('pipeline', null, b.work);
    await settle();
    expect(log).toEqual(['a start']);
    a.open();
    await first;
    await settle();
    expect(log).toEqual(['a start', 'a end', 'b start']);
    b.open();
    expect(await second).toBe('b');
  });

  it('EngineTurn_WhenFree_LiveGoesFirst', async () => {
    const turn = createEngineTurn();
    const log: string[] = [];
    const holder = gated(log, 'holder');
    const pipeline = gated(log, 'pipeline');
    const live = gated(log, 'live');
    const held = turn.run('pipeline', null, holder.work);
    const p = turn.run('pipeline', null, pipeline.work);
    const l = turn.run('live', null, live.work);
    holder.open();
    live.open();
    pipeline.open();
    await Promise.all([held, p, l]);
    expect(log.filter((line) => line.endsWith('start'))).toEqual([
      'holder start',
      'live start',
      'pipeline start',
    ]);
  });

  it('EngineTurn_WhenJobThrows_NextRuns', async () => {
    const turn = createEngineTurn();
    const failing = turn.run('pipeline', null, async () => {
      throw new Error('boom');
    });
    const after = turn.run('pipeline', null, async () => 'ran');
    await expect(failing).rejects.toThrow('boom');
    expect(await after).toBe('ran');
  });

  it('EngineTurn_WhenAbortedWhileWaiting_LeavesTheQueue', async () => {
    const turn = createEngineTurn();
    const log: string[] = [];
    const holder = gated(log, 'holder');
    const controller = new AbortController();
    const held = turn.run('pipeline', null, holder.work);
    const waiting = turn.run('pipeline', controller.signal, async () => {
      log.push('waiting ran');
      return 'x';
    });
    const behind = turn.run('pipeline', null, async () => 'behind');
    controller.abort();
    await expect(waiting).rejects.toMatchObject({ name: 'AbortError' });
    holder.open();
    await held;
    expect(await behind).toBe('behind');
    expect(log).not.toContain('waiting ran');
  });

  it('EngineTurn_WhenAlreadyAborted_RejectsWithoutRunning', async () => {
    const turn = createEngineTurn();
    const controller = new AbortController();
    controller.abort();
    let ran = false;
    await expect(
      turn.run('live', controller.signal, async () => (ran = true)),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(ran).toBe(false);
  });
});

describe('turned engines', () => {
  it('TurnedTranscriber_HoldsTheTurnForTheWholeRun', async () => {
    const turn = createEngineTurn();
    const log: string[] = [];
    const run = gated(log, 'run');
    const inner: Transcriber = { transcribe: async () => (await run.work(), {}) as never };
    const wrapped = turnedTranscriber(inner, turn, 'pipeline');
    const options = { signal: new AbortController().signal } as never;
    const transcribing = wrapped.transcribe({} as never, options);
    const other = turn.run('live', null, async () => log.push('live'));
    await settle();
    expect(log).toEqual(['run start']);
    run.open();
    await transcribing;
    await other;
    expect(log).toEqual(['run start', 'run end', 'live']);
  });

  it('TurnedDiarizer_FreesTheTurnBetweenWindows', async () => {
    const turn = createEngineTurn();
    const log: string[] = [];
    const gates = [gated(log, 'window 0'), gated(log, 'window 1')];
    const inner: Diarizer = {
      available: async () => true,
      diarizeWindow: async (window) => (await gates[window.index]!.work(), {} as WindowResult),
    };
    const wrapped = turnedDiarizer(inner, turn, 'pipeline');
    const signal = new AbortController().signal;
    const call = (index: number) =>
      wrapped.diarizeWindow({ index } as never, {} as never, () => undefined, signal);
    const w0 = call(0);
    const w1 = call(1);
    const live = turn.run('live', null, async () => log.push('live'));
    gates[0]!.open();
    gates[1]!.open();
    await Promise.all([w0, w1, live]);
    expect(log).toEqual([
      'window 0 start',
      'window 0 end',
      'live',
      'window 1 start',
      'window 1 end',
    ]);
  });

  it('TurnedDiarizer_AvailableNeverWaits', async () => {
    const turn = createEngineTurn();
    const holder = gated([], 'holder');
    const held = turn.run('pipeline', null, holder.work);
    const wrapped = turnedDiarizer(
      { available: async () => true, diarizeWindow: async () => ({}) as WindowResult },
      turn,
      'live',
    );
    expect(await wrapped.available()).toBe(true);
    holder.open();
    await held;
  });

  it('TurnedTranscriber_WhenAbortedWhileWaiting_LeavesTheQueue', async () => {
    const turn = createEngineTurn();
    const holder = gated([], 'holder');
    const held = turn.run('pipeline', null, holder.work);
    let ran = false;
    const wrapped = turnedTranscriber(
      { transcribe: async () => ((ran = true), {} as never) },
      turn,
      'pipeline',
    );
    const controller = new AbortController();
    const waiting = wrapped.transcribe({} as never, { signal: controller.signal } as never);
    controller.abort();
    await expect(waiting).rejects.toMatchObject({ name: 'AbortError' });
    holder.open();
    await held;
    expect(ran).toBe(false);
  });

  it('TurnedDiarizer_WhenAbortedWhileWaiting_LeavesTheQueue', async () => {
    const turn = createEngineTurn();
    const holder = gated([], 'holder');
    const held = turn.run('pipeline', null, holder.work);
    let ran = false;
    const wrapped = turnedDiarizer(
      {
        available: async () => true,
        diarizeWindow: async () => ((ran = true), {} as WindowResult),
      },
      turn,
      'pipeline',
    );
    const controller = new AbortController();
    const waiting = wrapped.diarizeWindow(
      { index: 0 } as never,
      {} as never,
      () => undefined,
      controller.signal,
    );
    controller.abort();
    await expect(waiting).rejects.toMatchObject({ name: 'AbortError' });
    holder.open();
    await held;
    expect(ran).toBe(false);
  });

  it('TurnedEngines_UsedAsLive_GoBeforeWaitingPipelineJobs', async () => {
    const turn = createEngineTurn();
    const log: string[] = [];
    const holder = gated(log, 'holder');
    const held = turn.run('pipeline', null, holder.work);
    const signal = new AbortController().signal;
    const pipeline = turn.run('pipeline', null, async () => log.push('pipeline'));
    const liveTranscriber = turnedTranscriber(
      { transcribe: async () => (log.push('live transcriber'), {} as never) },
      turn,
      'live',
    ).transcribe({} as never, { signal } as never);
    const liveDiarizer = turnedDiarizer(
      {
        available: async () => true,
        diarizeWindow: async () => (log.push('live diarizer'), {} as WindowResult),
      },
      turn,
      'live',
    ).diarizeWindow({ index: 0 } as never, {} as never, () => undefined, signal);
    holder.open();
    await Promise.all([held, pipeline, liveTranscriber, liveDiarizer]);
    expect(log.slice(-3)).toEqual(['live transcriber', 'live diarizer', 'pipeline']);
  });
});
