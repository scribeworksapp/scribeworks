import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// K6: the phone's calls to the server live in modules that phoneClients.ts builds, plus the sign-in and URL modules that
// run before there is a session. Any other source file with an /api/ address is a call the document check cannot see.

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PHONE_CLIENTS = join(SRC, 'compat', 'phoneClients.ts');
const OUTSIDE_THE_CLIENTS = ['signIn/exchange.ts', 'signIn/handoff.ts', 'upload/appUrl.ts'].map(
  (file) => join(SRC, ...file.split('/')),
);

const CALLS_SERVER = /["'`]\/api\//;
const IS_TEST_OR_FAKE = /(\.test\.tsx?|\.spec\.tsx?)$|(^|[\\/])fake[^\\/]*\.tsx?$/;

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !IS_TEST_OR_FAKE.test(path) ? [path] : [];
  });
}

// The modules a source text imports from its own folder tree, as paths without an extension.
function relativeImports(file: string, source: string): string[] {
  return [...source.matchAll(/from\s+["'`](\.[^"'`]*)["'`]/g)].map((match) =>
    resolve(dirname(file), match[1]),
  );
}

function strayCalls(files: { path: string; source: string }[], allowed: Set<string>): string[] {
  return files
    .filter(({ path, source }) => CALLS_SERVER.test(source) && !allowed.has(stripExtension(path)))
    .map(
      ({ path }) =>
        `${relative(SRC, path).split(sep).join('/')} calls the server but phoneClients.ts does not build it: add its client to createPhoneClients (src/compat/phoneClients.ts) so the document check covers it`,
    );
}

function stripExtension(path: string): string {
  return path.replace(/\.tsx?$/, '');
}

function allowedModules(): Set<string> {
  const imported = relativeImports(PHONE_CLIENTS, readFileSync(PHONE_CLIENTS, 'utf8'));
  return new Set([...imported, ...OUTSIDE_THE_CLIENTS.map(stripExtension)]);
}

describe('phone call sites', () => {
  it('no other source file calls the server', () => {
    const files = sourceFiles(SRC).map((path) => ({ path, source: readFileSync(path, 'utf8') }));
    expect(files.length).toBeGreaterThan(50);
    expect(strayCalls(files, allowedModules())).toEqual([]);
  });

  it('a stray call is reported with its file', () => {
    const files = [
      { path: join(SRC, 'sync', 'stray.ts'), source: "await fetch(appUrl(base, '/api/stray'));" },
      { path: join(SRC, 'sync', 'quiet.ts'), source: 'export const nothing = 1;' },
    ];
    expect(strayCalls(files, allowedModules())).toEqual([
      'sync/stray.ts calls the server but phoneClients.ts does not build it: add its client to createPhoneClients (src/compat/phoneClients.ts) so the document check covers it',
    ]);
  });
});
