import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const appDir = decodeURIComponent(new URL('..', import.meta.url).pathname);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sourceFiles(path);
    return /\.(ts|tsx|js|jsx)$/.test(entry.name) ? [path] : [];
  });
}

describe('guardRails', () => {
  it('no scribeworks lint rule is disabled anywhere', () => {
    // Built from pieces so this file does not match its own search.
    const directive = ['eslint-disable', ' scribeworks/'].join('');
    const offenders = ['src', 'app']
      .flatMap((folder) => sourceFiles(join(appDir, folder)))
      .filter((file) => readFileSync(file, 'utf8').includes(directive))
      .map((file) => file.slice(appDir.length));
    expect(offenders).toEqual([]);
  });
});
