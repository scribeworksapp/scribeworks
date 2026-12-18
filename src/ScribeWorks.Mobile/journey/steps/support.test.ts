import { describe, expect, it } from 'vitest';
import type { JourneyContext } from '../Step';
import { expectCardShape, expectPageShape } from './support';

const page = { id: 'x', summary: { state: 'ready', tags: [] as unknown[] } };
const given = (reply: unknown) => ({ lastReply: () => reply }) as JourneyContext;

describe('expectPageShape', () => {
  it('expectPageShape_WhenAnOlderServerSendsNoSummaryTags_ShouldPass', () => {
    expect(() =>
      expectPageShape(given({ id: 'x', summary: { state: 'ready' } }), page),
    ).not.toThrow();
  });

  it('expectPageShape_WhenTheServerSendsTags_ShouldHoldThemToTheGolden', () => {
    const tags = (value: unknown) => () =>
      expectPageShape(given({ id: 'x', summary: { state: 'ready', tags: value } }), page);
    expect(tags([])).not.toThrow();
    expect(tags('no')).toThrow(/summary\.tags/);
  });

  it('expectPageShape_WhenAnotherFieldIsMissing_ShouldFail', () => {
    expect(() => expectPageShape(given({ summary: { state: 'ready' } }), page)).toThrow(/id/);
  });
});

describe('expectCardShape', () => {
  it('expectCardShape_WhenAnOlderServerSendsNoTags_ShouldPass', () => {
    expect(() =>
      expectCardShape(given({ state: 'ready' }), { state: 'ready', tags: [] }),
    ).not.toThrow();
  });

  it('expectCardShape_WhenAnotherFieldIsMissing_ShouldFail', () => {
    expect(() => expectCardShape(given({ tags: [] }), { state: 'ready', tags: [] })).toThrow(
      /state/,
    );
  });
});
