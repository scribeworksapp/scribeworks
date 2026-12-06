import { readFileSync } from 'node:fs';
import type { CleanupView } from '../../../api/cleanupTypes';

// A golden clean-up view from src/contracts/cleanup, for component tests.
export const loadCleanup = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`../../../../../contracts/cleanup/${name}.json`, import.meta.url), 'utf8'),
  ) as CleanupView;
