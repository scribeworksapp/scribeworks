import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { shapeDiffs } from './sameShape';

const here = dirname(fileURLToPath(import.meta.url));
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as unknown;
const golden = (file: string) => read(resolve(here, '../../../contracts', file));
const fixture = (file: string) => read(resolve(here, 'fixtures', file));

const pairs: [string, string][] = [
  ['recordings-page.json', 'recordings/recordings-page.json'],
  ['tags-page.json', 'tags/tags-page.json'],
  ['recordings-page-empty.json', 'recordings/recordings-page-empty.json'],
  ['recording-page.json', 'recordings/recording-page.json'],
  ['recording-page-phone-speakers.json', 'speakers/recording-page-speakers-phone.json'],
  ['recording-page-languages.json', 'recordings/recording-page-languages.json'],
  ['storage.json', 'recordings/storage.json'],
  ['me.json', 'identity/me.json'],
  ['me-signed-out.json', 'identity/me-signed-out.json'],
  ['auth-options.json', 'identity/auth-options.json'],
  ['people.json', 'identity/people.json'],
  ['device-sessions.json', 'device-sign-in/device-sessions.json'],
];

describe('design parity fixtures match the contract shapes', () => {
  it.each(pairs)('%s', (name, goldenFile) => {
    expect(shapeDiffs(golden(goldenFile), fixture(name))).toEqual([]);
  });
});
