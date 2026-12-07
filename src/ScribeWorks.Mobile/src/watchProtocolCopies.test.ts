import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');

describe('WatchProtocol.swift', () => {
  it('is identical in the lock-card module and in the watch target', () => {
    const module = readFileSync(join(root, 'modules/lock-card/ios/WatchProtocol.swift'), 'utf8');
    const watch = readFileSync(join(root, 'targets/watch/WatchProtocol.swift'), 'utf8');
    expect(watch).toBe(module);
  });
});
