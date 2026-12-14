import { describe, expect, it } from 'vitest';
import { atLeastShape } from './shape';

describe('atLeastShape', () => {
  const golden = { id: 'a', tags: [{ name: 'x' }], owner: { name: 'n' }, note: null };

  it('atLeastShape allows an added key and reports a missing one and a changed kind', () => {
    expect(atLeastShape({ ...golden, extra: 1 }, golden)).toEqual([]);
    expect(atLeastShape({ id: 'a', tags: [], note: 'x' }, golden)).toEqual([
      '$.owner: missing, golden has it',
    ]);
    expect(atLeastShape({ ...golden, id: 5 }, golden)).toEqual(['$.id: number but golden string']);
    expect(atLeastShape({ ...golden, tags: [{ name: 1, more: true }] }, golden)).toEqual([
      '$.tags[0].name: number but golden string',
    ]);
  });
});
