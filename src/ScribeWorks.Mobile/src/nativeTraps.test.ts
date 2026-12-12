import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Three things that pass under jest (reanimated is a fake there, and the sheet mock renders inline) but break on a
// phone. Each was found in the SCR-1192 device checks.

const appDir = decodeURIComponent(new URL('..', import.meta.url).pathname);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry.name) && !/\.(spec|test)\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

const appSources = () =>
  ['src', 'app']
    .flatMap((folder) => sourceFiles(join(appDir, folder)))
    .filter((file) => !file.includes(`${join('src', 'test-support')}`));

describe('nativeTraps', () => {
  it('imports Easing from react-native-reanimated, never react-native (SCR-1197)', () => {
    // withTiming on the UI thread only takes a worklet; React Native's Easing is a plain function and throws there.
    const rnEasing = /import\s*\{[^}]*\bEasing\b[^}]*\}\s*from\s*'react-native'/;
    const offenders = appSources()
      .filter((file) => rnEasing.test(readFileSync(file, 'utf8')))
      .map((file) => file.slice(appDir.length));
    expect(offenders).toEqual([]);
  });

  it('ToastProvider wraps BottomSheetModalProvider (SCR-1198)', () => {
    // Sheets render in the sheet provider's portal host, so a row in a sheet can only reach a toast from outside it.
    const root = readFileSync(join(appDir, 'src', 'theme', 'FeedbackRoot.tsx'), 'utf8');
    const toast = root.indexOf('<ToastProvider>');
    const sheets = root.indexOf('<BottomSheetModalProvider>');
    expect(toast).toBeGreaterThan(-1);
    expect(sheets).toBeGreaterThan(toast);
  });

  it('an icon Tappable sets no background colour on itself (SCR-1199)', () => {
    // shape="icon" turns on a borderless Android ripple, which replaces the pressable's background: a fill set on the
    // Tappable never draws. Put the fill on a View inside it.
    const opening = /<Tappable\b[\s\S]*?(?:\n\s*>|\/>)/g;
    const offenders = appSources().flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(opening)]
        .map((match) => match[0])
        .filter((tag) => tag.includes('shape="icon"') && tag.includes('backgroundColor'))
        .map(() => file.slice(appDir.length)),
    );
    expect(offenders).toEqual([]);
  });

  it("keeps sherpa's diarization progress callback through R8 (SCR-1245)", () => {
    // sherpa's JNI looks up invoke(IIJ)Ljava/lang/Integer; on the callback. Without a keep rule R8 folds it into the
    // generic bridge and finding speakers on the phone aborts the release app. Debug builds and jest never see it.
    const patch = readFileSync(
      join(appDir, '..', 'patches', 'react-native-sherpa-onnx@0.4.4.patch'),
      'utf8',
    );
    expect(patch).toContain('+    java.lang.Integer invoke(int, int, long);');
  });
});
