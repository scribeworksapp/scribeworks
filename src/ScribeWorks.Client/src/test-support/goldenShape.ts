import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { shapeDiffs } from '../design-parity/sameShape';

const contracts = resolve(dirname(fileURLToPath(import.meta.url)), '../../../contracts');

// Fails when a sample built from a TS type differs from the golden file by key set or value kind. The
// sample is typed, so the compiler forces it to hold exactly the type's fields.
export function expectMatchesGolden(goldenFile: string, sample: unknown): void {
  const golden = JSON.parse(readFileSync(resolve(contracts, goldenFile), 'utf8')) as unknown;
  expect(shapeDiffs(golden, sample)).toEqual([]);
}
