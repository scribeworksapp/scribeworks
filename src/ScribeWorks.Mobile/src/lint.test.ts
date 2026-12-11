import { readFileSync } from 'node:fs';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const appDir = decodeURIComponent(new URL('..', import.meta.url).pathname);
const fixtureText = (name: string) =>
  readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');

async function ruleLines(fixtureName: string, filePath: string, ruleId: string) {
  // The paths below are made up, so they are not in the TS project: type-aware parsing (no-floating-promises) would
  // fail on them. These tests check one rule at a time, so they lint without type information.
  const eslint = new ESLint({
    cwd: appDir,
    overrideConfig: {
      languageOptions: { parserOptions: { projectService: false } },
      rules: { '@typescript-eslint/no-floating-promises': 'off' },
    },
  });
  const [result] = await eslint.lintText(fixtureText(fixtureName), {
    filePath: `${appDir}${filePath}`,
  });
  return result.messages.filter((m) => m.ruleId === ruleId).map((m) => m.line);
}

describe('lint', () => {
  it('only tests import test-support', async () => {
    const lines = (filePath: string) =>
      ruleLines('importsTestSupport.ts', filePath, 'no-restricted-imports');
    expect(await lines('src/screen.ts')).toEqual([1, 2]);
    expect(await lines('app/talks.tsx')).toEqual([1, 2]);
    expect(await lines('src/screen.test.ts')).toEqual([]);
    expect(await lines('src/screen.spec.tsx')).toEqual([]);
    expect(await lines('src/test-support/renderScreen.ts')).toEqual([]);
  });

  it('no-raw-pressable flags Pressable from react-native', async () => {
    const lines = (filePath: string) =>
      ruleLines('rawPressable.tsx', filePath, 'scribeworks/no-raw-pressable');
    expect(await lines('src/screens/a.tsx')).toEqual([1, 1]);
    expect(await lines('app/a.tsx')).toEqual([1, 1]);
  });

  it('no-raw-modal flags Modal', async () => {
    expect(
      await ruleLines('rawModal.tsx', 'src/screens/a.tsx', 'scribeworks/no-raw-modal'),
    ).toEqual([1]);
  });

  it('no-raw-font-size flags a number fontSize', async () => {
    expect(
      await ruleLines('rawFontSize.ts', 'src/screens/a.ts', 'scribeworks/no-raw-font-size'),
    ).toEqual([1, 1]);
  });

  it('no-raw-haptics flags expo-haptics', async () => {
    expect(
      await ruleLines('rawHaptics.ts', 'src/screens/a.ts', 'scribeworks/no-raw-haptics'),
    ).toEqual([1]);
  });

  it('src/theme may use them', async () => {
    const cases: [string, string, string][] = [
      ['rawPressable.tsx', 'src/theme/a.tsx', 'scribeworks/no-raw-pressable'],
      ['rawModal.tsx', 'src/theme/a.tsx', 'scribeworks/no-raw-modal'],
      ['rawFontSize.ts', 'src/theme/a.ts', 'scribeworks/no-raw-font-size'],
      ['rawHaptics.ts', 'src/theme/a.ts', 'scribeworks/no-raw-haptics'],
      ['rawPressable.tsx', 'src/screens/a.spec.tsx', 'scribeworks/no-raw-pressable'],
    ];
    for (const [fixtureName, filePath, ruleId] of cases) {
      expect(await ruleLines(fixtureName, filePath, ruleId)).toEqual([]);
    }
  });
});
