import { describe, expect, it } from 'vitest';
import { golden } from '../../upload/goldenShape';
import type { WindowResult } from './Diarizer';
import { joinWindows, type JoinedTurn, type JoinWindowsOptions } from './speakerJoin';

interface JoinCase {
  name: string;
  options: JoinWindowsOptions;
  windows: WindowResult[];
  expected: { count: number; turns: JoinedTurn[] };
}

const { cases } = golden('speakers/join-golden.json') as { cases: JoinCase[] };

describe('join golden', () => {
  it('has the cases the C# port must also pass', () => {
    expect(cases.length).toBeGreaterThanOrEqual(8);
  });

  it.each(cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    expect(joinWindows(c.windows, c.options)).toEqual(c.expected);
  });
});
