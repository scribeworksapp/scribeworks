import { createFakePendingNames } from '../core/speakers/fakePendingNames';
import type { PendingNames } from '../core/speakers/PendingNames';

export function createPendingNames(): PendingNames {
  // TODO: a store kept on the phone replaces this in-memory fake.
  return createFakePendingNames();
}
