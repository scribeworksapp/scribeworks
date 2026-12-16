import { describe, expect, it } from 'vitest';
import { golden } from '../../upload/goldenShape';
import { readAddTermResult } from './readVocabulary';
import type { AddTermResult } from './types';

describe('readVocabulary', () => {
  it('a vocabulary flag this build does not know reads as unknown, and a known one as itself', () => {
    const reply = golden('vocabulary/add-result.json') as AddTermResult;
    const read = readAddTermResult({
      ...reply,
      term: { ...reply.term, flags: ['commonWord', 'a_new_flag' as never] },
    });
    expect(read.term.flags).toEqual(['commonWord', 'unknown']);
  });
});
