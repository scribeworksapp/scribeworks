import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');

describe('LockCardAttributes.swift', () => {
  it('is identical in the module and in the widget target', () => {
    const module = readFileSync(
      join(root, 'modules/lock-card/ios/LockCardAttributes.swift'),
      'utf8',
    );
    const widget = readFileSync(join(root, 'targets/lock-card/LockCardAttributes.swift'), 'utf8');
    expect(widget).toBe(module);
  });
});
