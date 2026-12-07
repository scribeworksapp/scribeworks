import type { LockCardPresenter } from '../core/lockedSync/LockCardPresenter';
import { createLockCardPresenter as create } from '../lockedSync/presenter';

export function createLockCardPresenter(): LockCardPresenter {
  return create();
}
