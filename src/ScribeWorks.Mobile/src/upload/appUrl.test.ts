import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { appPath, appUrl } from './appUrl';

describe('appUrl', () => {
  it('appUrl maps /api/ paths under /api/app/ and trims the base', () => {
    expect(appUrl('https://scribe.example/', '/api/recordings?owner=others')).toBe(
      'https://scribe.example/api/app/recordings?owner=others',
    );
    expect(appUrl('https://scribe.example', '/api/me')).toBe('https://scribe.example/api/app/me');
  });

  it('appUrl never doubles /api/app/', () => {
    expect(appPath('/api/app/me')).toBe('/api/app/me');
    expect(appUrl('', '/api/app/hubs/live')).toBe('/api/app/hubs/live');
  });

  it('appUrl maps the live hub and leaves other paths alone', () => {
    expect(appPath('/hubs/live')).toBe('/api/app/hubs/live');
    expect(appPath('/device-sign-in?x=1')).toBe('/device-sign-in?x=1');
  });

  it('no hand-built server URL outside appUrl', () => {
    const root = new URL('..', import.meta.url).pathname;
    const skip =
      /(\.test\.tsx?|\.spec\.tsx?|[\\/]fake[A-Za-z]*\.tsx?|[\\/]fixtures?[\\/]|[\\/]stubs?[\\/])/;
    const bad = /\$\{[A-Za-z_.()!]*\}\/(api|hubs)\b|\+\s*LIVE_HUB_PATH/;
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.tsx?$/.test(name) && !skip.test(path) && !path.endsWith('appUrl.ts')) {
          readFileSync(path, 'utf8')
            .split('\n')
            .forEach((line, i) => {
              if (bad.test(line)) offenders.push(`${path}:${i + 1}`);
            });
        }
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });
});
