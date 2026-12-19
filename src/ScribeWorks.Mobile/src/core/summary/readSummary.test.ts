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

  it('readSummary_WhenTheServerSendsNoTags_ShouldReadNull', () => {
    expect(readSummary(card('ready')).tags).toBeNull();
  });

  it('readSummary_WhenTheServerSendsTags_ShouldKeepThem', () => {
    const tags = [{ id: 't1', name: 'Hiring', colour: '#1d76db' }];
    expect(readSummary({ ...card('ready'), tags }).tags).toEqual(tags);
  });
});
