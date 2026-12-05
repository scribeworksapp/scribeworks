import { createMemoryRepo } from './memoryRepo';

// The in-memory repo is the fake; the app's repo (SQLite) must pass the same contract suite.
export const createFakeRecordingsRepo = createMemoryRepo;
