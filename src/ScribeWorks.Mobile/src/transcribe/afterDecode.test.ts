import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Segment } from '../core/recordings/types';

const hooks = vi.hoisted(() => ({
  noise: ((): boolean => false) as (text: string, levelDb: number | null) => boolean,
}));
vi.mock('../speech/noiseLines', () => ({
  isNoiseLine: (text: string, levelDb: number | null) => hooks.noise(text, levelDb),
}));

import { createAfterDecode } from './afterDecode';

const line = (text: string, levelDb: number | null = -30) => ({
  segment: { startMs: 0, endMs: 1000, text } satisfies Segment,
  levelDb,
});

describe('createAfterDecode', () => {
  beforeEach(() => {
    hooks.noise = () => false;
  });

  it('AfterDecode_WhenTheLineIsNoise_DropsItAndAsksWithTheLevel', () => {
    const asked: [string, number | null][] = [];
    hooks.noise = (text, level) => {
      asked.push([text, level]);
      return text === '[noise]';
    };
    const out: string[] = [];
    const after = createAfterDecode((s) => out.push(s.text));
    after.push(line('[noise]', -80));
    after.push(line('kept', null));
    after.flush();
    expect(out).toEqual(['kept']);
    expect(asked).toEqual([
      ['[noise]', -80],
      ['kept', null],
    ]);
  });
});
