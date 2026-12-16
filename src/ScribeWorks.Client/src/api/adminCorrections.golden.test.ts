import { afterEach, describe, expect, it } from 'vitest';
import { expectMatchesGolden } from '../test-support/goldenShape';
import { stubContract } from '../test-support/stubContract';
import { adminCorrectionsApi } from './adminCorrections';
import type { CorrectionsPageView, SetCorrectionsEnabledRequest } from './adminCorrectionsTypes';
import { ApiError } from './client';
import noCorrections from '../test-support/__fixtures__/corrections-page-no-corrections.json';
import noWords from '../test-support/__fixtures__/corrections-page-no-words.json';
import nobody from '../test-support/__fixtures__/corrections-page-nobody.json';
import offNoLabel from '../test-support/__fixtures__/corrections-page-off-no-label.json';
import onePerson from '../test-support/__fixtures__/corrections-page-one-person.json';
import sixWords from '../test-support/__fixtures__/corrections-page-six-words.json';

const page: CorrectionsPageView = {
  enabled: true,
  offSinceLabel: null,
  joinedCount: 1,
  peopleCount: 1,
  totals: {
    total: 1,
    misheard: 1,
    cleanup: 0,
    formatting: 0,
    rewrite: 0,
    misheardLabel: 'a',
    cleanupLabel: 'b',
    formattingLabel: 'c',
    rewriteLabel: 'd',
  },
  words: [
    {
      writeAs: 'a',
      heardAs: [{ text: 'b', times: 1 }],
      times: 1,
      recordings: 1,
      inServerVocabulary: false,
    },
  ],
  wordsTotal: 1,
  byModel: [{ model: 'a', corrections: 1, words: 1, per1000: 1.5 }],
  byLanguage: [{ language: 'a', corrections: 1, words: 1, per1000: 1.5 }],
  recordings: [
    { ownerName: 'a', recordedLabel: 'b', lengthLabel: 'c', model: 'd', corrections: 1 },
  ],
  export: { lines: 1, summaryLabel: 'a' },
};

describe('admin corrections against the C2 goldens', () => {
  let restore = () => {};
  afterEach(() => restore());

  it('the page and the request match', () => {
    expectMatchesGolden('admin-corrections/corrections-page.json', page);
    // The switch-off page has empty lists, and an empty list matches any list.
    expectMatchesGolden('admin-corrections/corrections-page-off.json', {
      ...page,
      enabled: false,
      offSinceLabel: 'Off',
      words: [],
      byModel: [],
      byLanguage: [],
      recordings: [],
      export: null,
    } satisfies CorrectionsPageView);
    expectMatchesGolden('admin-corrections/set-enabled-request.json', {
      enabled: false,
    } satisfies SetCorrectionsEnabledRequest);
  });

  it('the hand-written component-test fixtures keep the C2 shape', () => {
    for (const fixture of [sixWords, nobody, noCorrections, onePerson, noWords]) {
      expectMatchesGolden('admin-corrections/corrections-page.json', fixture);
    }
    expectMatchesGolden('admin-corrections/corrections-page-off.json', offNoLabel);
  });

  it('get asks for the days and set puts the switch', async () => {
    restore = stubContract({
      'GET /api/admin/corrections?days=90': 'admin-corrections/corrections-page.json',
      'PUT /api/admin/corrections/settings': 'admin-corrections/corrections-page-off.json',
    });
    expect((await adminCorrectionsApi.get()).wordsTotal).toBe(48);
    expect((await adminCorrectionsApi.setEnabled(false)).enabled).toBe(false);
  });

  it('a non-admin gets 403 admins_only', async () => {
    restore = stubContract({
      'GET /api/admin/corrections?days=90': {
        status: 403,
        file: 'admin-corrections/error-admins-only.json',
      },
    });
    const error = await adminCorrectionsApi.get().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ message: 'admins_only', status: 403 });
  });
});
