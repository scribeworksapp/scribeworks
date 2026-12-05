import type { PendingNames } from '../core/speakers/PendingNames';
import { createFilePendingNamesPort } from '../speakers/filePendingNamesPort';
import { createStoredPendingNames } from '../speakers/storedPendingNames';

export function createPendingNames(): PendingNames {
  return createStoredPendingNames(createFilePendingNamesPort());
}
