import type { LockCardPresenter } from '../core/lockedSync/LockCardPresenter';

// TODO: the real presenter picks the words, counts and percentages for every stage and wait.
export function createLockCardPresenter(): LockCardPresenter {
  return {
    present: (rows) => ({
      phase: 'working',
      card: {
        title: 'ScribeWorks',
        text: 'Transcribing',
        progress: null,
        ongoing: true,
        action: null,
      },
      schedule: null,
      widget: { toSync: rows.length, lastSyncAt: null },
    }),
  };
}
