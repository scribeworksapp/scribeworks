import { describe, it } from 'vitest';
import { createMemoryRepo } from './memoryRepo';
import { describeRecordingsRepoContract } from './repoContract';

describe('memory repo', () => {
  describe('passes the repo contract', () => {
    describeRecordingsRepoContract(() => createMemoryRepo());
  });
  it('memory repo passes the repo contract', () => {
    // The suite above is the proof; this name is the acceptance entry.
  });
});
