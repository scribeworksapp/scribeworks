import { readFileSync } from 'node:fs';
import type { CleanupView } from '../../../api/cleanupTypes';

// A golden clean-up view from src/contracts/cleanup (specs only; runs in Node).
export const golden = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../../../../../contracts/cleanup/cleanup-${name}.json`, import.meta.url),
      'utf8',
    ),
  ) as CleanupView;
