import { describe, expect, it } from 'vitest';
import { expectCardShape, expectPageShape } from './support';

const page = { id: 'x', summary: { state: 'ready', tags: [] as unknown[] } };

describe('expectPageShape', () => {
  it('expectPageShape_WhenAnOlderServerSendsNoSummaryTags_ShouldPass', () => {
    expect(() => expectPageShape({ id: 'x', summary: { state: 'ready' } }, page)).not.toThrow();
  });

  it('expectPageShape_WhenTheServerSendsTags_ShouldHoldThemToTheGolden', () => {
    expect(() =>
      expectPageShape({ id: 'x', summary: { state: 'ready', tags: [] } }, page),
    ).not.toThrow();
    expect(() =>
      expectPageShape({ id: 'x', summary: { state: 'ready', tags: 'no' } }, page),
    ).toThrow(/summary\.tags/);
  });

  it('expectPageShape_WhenAnotherFieldIsMissing_ShouldFail', () => {
    expect(() => expectPageShape({ summary: { state: 'ready' } }, page)).toThrow(/id/);
  });
});

describe('expectCardShape', () => {
  it('expectCardShape_WhenAnOlderServerSendsNoTags_ShouldPass', () => {
    expect(() => expectCardShape({ state: 'ready' }, { state: 'ready', tags: [] })).not.toThrow();
  });

  it('expectCardShape_WhenAnotherFieldIsMissing_ShouldFail', () => {
    expect(() => expectCardShape({ tags: [] }, { state: 'ready', tags: [] })).toThrow(/state/);
  });
});
