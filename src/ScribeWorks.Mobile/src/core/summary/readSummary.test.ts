import { describe, expect, it } from 'vitest';
import { readSummary } from './readSummary';
import type { SummaryCard } from './types';

const card = (state: string) => ({ state }) as unknown as SummaryCard;

describe('readSummary', () => {
  it('readSummary_WhenTheServerIsWaitingForTheModel_ShouldKeepWaiting', () => {
    expect(readSummary(card('waiting')).state).toBe('waiting');
  });

  it('readSummary_WhenTheStateIsNew_ShouldReadItAsUnknown', () => {
    expect(readSummary(card('brand-new')).state).toBe('unknown');
  });
});
