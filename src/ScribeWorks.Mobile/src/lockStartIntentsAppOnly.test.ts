import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// ForegroundContinuableIntent is unavailable in app extensions, and LockStartIntents.swift also compiles into the
// widget extension. Only the app target sets SCRIBEWORKS_APP, so the continuation must sit behind it.
const root = join(__dirname, '..');
const require = createRequire(import.meta.url);
const intents = readFileSync(
  join(root, 'targets/lock-card/_shared/LockStartIntents.swift'),
  'utf8',
);

// The lines that sit inside an `#if SCRIBEWORKS_APP` branch (before its #else or #endif), tracking nesting.
const appOnlyLines = (source: string) => {
  const stack: { app: boolean; inApp: boolean }[] = [];
  const result = new Set<number>();
  source.split('\n').forEach((line, index) => {
    const t = line.trim();
    if (t.startsWith('#if'))
      stack.push({ app: t === '#if SCRIBEWORKS_APP', inApp: t === '#if SCRIBEWORKS_APP' });
    else if (t === '#else') stack[stack.length - 1].inApp = false;
    else if (t === '#endif') stack.pop();
    else if (stack.some((s) => s.app && s.inApp)) result.add(index);
  });
  return result;
};

describe('lock-start intents in the widget extension', () => {
  it.each([
    'ForegroundContinuableIntent',
    'requestToContinueInForeground',
    'dialogTextAfterUnlock(',
  ])('mentions %s only in the SCRIBEWORKS_APP branch', (token) => {
    const inApp = appOnlyLines(intents);
    const lines = intents.split('\n');
    const hits = lines.flatMap((line, i) =>
      line.includes(token) && !line.trim().startsWith('//') ? [i] : [],
    );
    expect(hits.length).toBeGreaterThan(0);
    for (const i of hits) expect(inApp.has(i), `line ${i + 1}: ${lines[i]}`).toBe(true);
  });
});

type Settings = Record<string, string>;
const fakeProject = () => {
  const settings = {
    appDebug: { SWIFT_ACTIVE_COMPILATION_CONDITIONS: '"$(inherited) DEBUG"' } as Settings,
    appRelease: {} as Settings,
    widgetDebug: { SWIFT_ACTIVE_COMPILATION_CONDITIONS: '"$(inherited) DEBUG"' } as Settings,
  };
  const project = {
    pbxNativeTargetSection: () => ({
      A: { name: 'ScribeWorks', buildConfigurationList: 'LA' },
      A_comment: 'ScribeWorks',
      W: { name: 'lockcard', buildConfigurationList: 'LW' },
      W_comment: 'lockcard',
    }),
    pbxXCConfigurationList: () => ({
      LA: { buildConfigurations: [{ value: 'cAD' }, { value: 'cAR' }] },
      LW: { buildConfigurations: [{ value: 'cWD' }] },
    }),
    pbxXCBuildConfigurationSection: () => ({
      cAD: { buildSettings: settings.appDebug },
      cAR: { buildSettings: settings.appRelease },
      cWD: { buildSettings: settings.widgetDebug },
    }),
  };
  return { project, settings };
};

describe('withAppShortcuts compile condition', () => {
  const { addAppCompilationCondition } = require('../withAppShortcuts.js');

  it('adds SCRIBEWORKS_APP to every app configuration, keeps existing values, and leaves the widget alone', () => {
    const { project, settings } = fakeProject();
    addAppCompilationCondition(project, 'ScribeWorks');
    expect(settings.appDebug.SWIFT_ACTIVE_COMPILATION_CONDITIONS).toBe(
      '"$(inherited) DEBUG SCRIBEWORKS_APP"',
    );
    expect(settings.appRelease.SWIFT_ACTIVE_COMPILATION_CONDITIONS).toBe(
      '"$(inherited) SCRIBEWORKS_APP"',
    );
    expect(settings.widgetDebug.SWIFT_ACTIVE_COMPILATION_CONDITIONS).toBe('"$(inherited) DEBUG"');
  });

  it('does not duplicate the condition when prebuild runs twice', () => {
    const { project, settings } = fakeProject();
    addAppCompilationCondition(project, 'ScribeWorks');
    addAppCompilationCondition(project, 'ScribeWorks');
    expect(settings.appDebug.SWIFT_ACTIVE_COMPILATION_CONDITIONS).toBe(
      '"$(inherited) DEBUG SCRIBEWORKS_APP"',
    );
  });
});
