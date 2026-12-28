import { describe, expect, it } from 'vitest';
import { golden } from '../../upload/goldenShape';
import type { WindowResult } from './Diarizer';
import { joinWindows, type JoinedTurn, type JoinWindowsOptions } from './speakerJoin';

interface JoinCase {
  name: string;
  options: JoinWindowsOptions;
  windows: WindowResult[];
  expected: { count: number; turns: JoinedTurn[]; speakerOf: Record<string, number> };
}

const { cases } = golden('speakers/join-golden.json') as { cases: JoinCase[] };

describe('join golden', () => {
  it('has the cases the C# port must also pass', () => {
    expect(cases.length).toBeGreaterThanOrEqual(8);
    for (const c of cases) {
      expect(typeof c.options.apartSeconds).toBe('number');
      expect(typeof c.options.apartThreshold).toBe('number');
    }
  });

  it.each(cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const joined = joinWindows(c.windows, c.options);
    expect({ ...joined, speakerOf: Object.fromEntries(joined.speakerOf) }).toEqual(c.expected);
  });
});
