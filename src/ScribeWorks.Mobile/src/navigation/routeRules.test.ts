import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { animationFor, routeNames, routeRules, type RouteRule } from './routeRules';

const appDir = join(__dirname, '..', '..', 'app');

function routeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? routeFiles(path) : [path];
  });
}

// A route's name as Stack.Screen has it: the path under app/, without the extension, and a tabs group as its folder.
function routeName(file: string): string | null {
  const path = relative(appDir, file)
    .replace(/\\/g, '/')
    .replace(/\.tsx?$/, '');
  if (path === '_layout' || path.endsWith('/_layout')) return null;
  return path.startsWith('(tabs)/') ? '(tabs)' : path;
}

describe('routeRules', () => {
  it('routeRules: every route in app/ has a rule', () => {
    const found = new Set(
      routeFiles(appDir)
        .map(routeName)
        .filter((n) => n !== null),
    );
    expect([...found].sort()).toEqual([...routeNames].sort());
  });

  it('routeRules: task routes are modal with a close button (SetupRouteIsATaskRoute)', () => {
    const tasks = routeNames.filter((name) => routeRules[name].kind === 'task');
    expect(tasks.sort()).toEqual([
      'plaud/connect',
      'record',
      'setup',
      'shared',
      'sign-in',
      'voice-profile-read',
    ]);
    for (const name of tasks) {
      expect(animationFor(routeRules[name].kind, false)).toBe('slide_from_bottom');
    }
  });

  it('routeRules: only the two pages with a docked player pad the navigation bar themselves (SCR-1201)', () => {
    const docks = routeNames.filter((name) => (routeRules[name] as RouteRule).docksBottom === true);
    expect(docks.sort()).toEqual(['recording/[id]', 'shared-recording/[id]']);
  });

  it('routeRules: Reduce Motion turns every animation into a fade', () => {
    for (const name of routeNames) {
      expect(animationFor(routeRules[name].kind, true)).toBe('fade');
    }
  });
});
