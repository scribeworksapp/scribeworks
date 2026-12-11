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
    // Any disable directive (file, line or next line) that names a scribeworks rule anywhere in its list. Built from
    // pieces so this file does not match its own search.
    const directive = new RegExp(
      ['eslint-disable', '(?:-next-line|-line)?\\b[^\\n]*\\b', 'scribe', 'works/'].join(''),
    );
    const offenders = ['src', 'app']
      .flatMap((folder) => sourceFiles(join(appDir, folder)))
      .filter((file) => directive.test(readFileSync(file, 'utf8')))
      .map((file) => file.slice(appDir.length));
    expect(offenders).toEqual([]);
  });
});
