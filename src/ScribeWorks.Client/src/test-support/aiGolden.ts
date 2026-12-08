import { readFileSync } from 'node:fs';

// Reads a golden file from src/contracts/ai, for Playwright specs that fulfil a route with it.
export function aiGolden<T>(name: string): T {
  return JSON.parse(
    readFileSync(new URL(`../../../contracts/ai/${name}.json`, import.meta.url), 'utf8'),
  ) as T;
}
