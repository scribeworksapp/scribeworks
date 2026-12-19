import { describe, expect, it } from 'vitest';
import type { JourneyContext } from '../Step';
import { expectCardShape, expectPageShape, expectVoicePageShape } from './support';

const page = { id: 'x', summary: { state: 'ready', tags: [] as unknown[] } };
const given = (reply: unknown, olderServer = true) =>
  ({ lastReply: () => reply, olderServer }) as JourneyContext;

describe('expectPageShape', () => {
  it('expectPageShape_WhenAnOlderServerSendsNoSummaryTags_ShouldPass', () => {
    expect(() =>
      expectPageShape(given({ id: 'x', summary: { state: 'ready' } }), page),
    ).not.toThrow();
  });

  it('expectPageShape_WhenTheServerIsCurrent_ShouldRequireSummaryTags', () => {
    expect(() =>
      expectPageShape(given({ id: 'x', summary: { state: 'ready' } }, false), page),
    ).toThrow(/summary\.tags/);
  });

  it('expectPageShape_WhenAnOlderServerSendsNoTranscription_ShouldPass', () => {
    expect(() =>
      expectPageShape(given({ id: 'x' }), { id: 'x', transcription: { state: 'none' } }),
    ).not.toThrow();
  });

  it('expectPageShape_WhenTheServerSendsTags_ShouldHoldThemToTheGolden', () => {
    const tags = (value: unknown) => () =>
      expectPageShape(given({ id: 'x', summary: { state: 'ready', tags: value } }), page);
    expect(tags([])).not.toThrow();
    expect(tags('no')).toThrow(/summary\.tags/);
  });

  it('expectPageShape_WhenAnOlderServerSendsNoMatchDetails_ShouldPassOnlyThere', () => {
    const row = { id: 's1', matchTip: null, unmatch: null, unmatchLabel: null };
    const golden = { speakers: { rows: [row], matchNote: null } };
    const old = { speakers: { rows: [{ id: 's1' }, { id: 's2' }] } };
    expect(() => expectPageShape(given(old), golden)).not.toThrow();
    expect(() => expectPageShape(given(old, false), golden)).toThrow(/matchTip.*matchNote/);
    expect(() => expectPageShape(given({ speakers: { rows: [{}] } }), golden)).toThrow(/id/);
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

  it('expectCardShape_WhenTheServerIsCurrent_ShouldRequireTags', () => {
    expect(() =>
      expectCardShape(given({ state: 'ready' }, false), { state: 'ready', tags: [] }),
    ).toThrow(/tags/);
  });

  it('expectCardShape_WhenAnotherFieldIsMissing_ShouldFail', () => {
    expect(() => expectCardShape(given({ tags: [] }), { state: 'ready', tags: [] })).toThrow(
      /state/,
    );
  });
});

describe('expectVoicePageShape', () => {
  it('expectVoicePageShape_WhenTheSharedChoiceIsMissing_ShouldPassOnAnOlderServerOnly', () => {
    const golden = { state: 'off', shared: null };
    expect(() => expectVoicePageShape(given({ state: 'off' }), golden)).not.toThrow();
    expect(() => expectVoicePageShape(given({ state: 'off' }, false), golden)).toThrow(/shared/);
    expect(() => expectVoicePageShape(given({}), golden)).toThrow(/state/);
  });
});
