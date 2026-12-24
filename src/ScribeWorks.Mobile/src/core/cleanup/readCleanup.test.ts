import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readCleanup } from './readCleanup';
import type { CleanupView } from './types';

const running = JSON.parse(
  readFileSync(join(__dirname, '../../../../contracts/cleanup/cleanup-running.json'), 'utf8'),
) as CleanupView;

describe('readCleanup state', () => {
  it('keeps waiting, which the server sends while it waits for the AI model', () => {
    expect(readCleanup({ ...running, state: 'waiting' }).state).toBe('waiting');
  });

  it('turns a state it has never seen into unknown', () => {
    expect(readCleanup({ ...running, state: 'a_new_state' as never }).state).toBe('unknown');
  });
});
