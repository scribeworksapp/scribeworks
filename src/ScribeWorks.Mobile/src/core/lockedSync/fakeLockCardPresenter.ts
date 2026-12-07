import type { LockCardPresenter, PresenterContext, PresenterResult } from './LockCardPresenter';
import type { LocalRecording } from '../recordings/types';

export interface FakeLockCardPresenter extends LockCardPresenter {
  // What present() returns from now on.
  configure(result: PresenterResult): void;
  calls: { rows: readonly LocalRecording[]; ctx: PresenterContext }[];
}

const nothingLeft: PresenterResult = {
  phase: 'done',
  card: null,
  schedule: null,
  widget: { toSync: 0, lastSyncAt: null },
};

export function createFakeLockCardPresenter(
  initial: PresenterResult = nothingLeft,
): FakeLockCardPresenter {
  let result = initial;
  const calls: FakeLockCardPresenter['calls'] = [];
  return {
    calls,
    configure(next) {
      result = next;
    },
    present(rows, ctx) {
      calls.push({ rows, ctx });
      return result;
    },
  };
}
