import { readFileSync } from 'node:fs';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const appDir = decodeURIComponent(new URL('..', import.meta.url).pathname);
const fixture = readFileSync(new URL('../fixtures/importsTestSupport.ts', import.meta.url), 'utf8');

async function restrictedImportLines(filePath: string) {
  // The paths below are made up, so they are not in the TS project: type-aware parsing (no-floating-promises) would
  // fail on them. This test checks only no-restricted-imports, so it lints without type information.
  const eslint = new ESLint({
    cwd: appDir,
    overrideConfig: {
      languageOptions: { parserOptions: { projectService: false } },
      rules: { '@typescript-eslint/no-floating-promises': 'off' },
    },
  });
  const [result] = await eslint.lintText(fixture, {
    filePath: `${appDir}${filePath}`,
  });
  return result.messages.filter((m) => m.ruleId === 'no-restricted-imports').map((m) => m.line);
}

describe('lint', () => {
  it('only tests import test-support', async () => {
    expect(await restrictedImportLines('src/screen.ts')).toEqual([1, 2]);
    expect(await restrictedImportLines('app/talks.tsx')).toEqual([1, 2]);
    expect(await restrictedImportLines('src/screen.test.ts')).toEqual([]);
    expect(await restrictedImportLines('src/screen.spec.tsx')).toEqual([]);
    expect(await restrictedImportLines('src/test-support/renderScreen.ts')).toEqual([]);
  });
});
