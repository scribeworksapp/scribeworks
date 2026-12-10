import { windowsFourSpeakers } from '../core/speakers/windows.fixture';
import { EMBEDDING_MODEL_SHA } from '../core/voice/embeddingModel';
import type { StoredPrint } from '../core/voice/types';

// A stored print equal to the first speaker of the four-speaker fixture: the owner is joined speaker 1.
export function ownerPrint(overrides: Partial<StoredPrint> = {}): StoredPrint {
  const centroid = windowsFourSpeakers[0]?.speakers[0]?.centroid as number[];
  return {
    version: '1',
    modelSha: EMBEDDING_MODEL_SHA,
    dim: centroid.length,
    print: centroid,
    matchAt: 0.5,
    marginAt: 0.1,
    syncedAt: '2026-12-05T00:00:00Z',
    ...overrides,
  };
}
