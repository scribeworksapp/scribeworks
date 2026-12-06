import { afterEach, describe, expect, it } from 'vitest';
import { stubContract } from '../test-support/stubContract';
import { ApiError } from './client';
import { vocabularyApi } from './vocabulary';
import type {
  AddTermResult,
  Affected,
  ImportPreview,
  ImportResult,
  PhoneVocabulary,
  TermRow,
  VocabularyPage,
} from './vocabularyTypes';

// Compile-time exact: a key added to or dropped from a type fails the build until its list follows.
const page: Record<keyof VocabularyPage, true> = {
  list: true,
  canEditServer: true,
  counts: true,
  rows: true,
  total: true,
  moreLabel: true,
};
const term: Record<keyof TermRow, true> = {
  id: true,
  writeAs: true,
  heardAs: true,
  note: true,
  appliedLabel: true,
  lastAppliedLabel: true,
  addedLabel: true,
  addedByLabel: true,
  flags: true,
  cleaningCount: true,
};
const added: Record<keyof AddTermResult, true> = {
  term: true,
  cleaningCount: true,
  toastLabel: true,
};
const affected: Record<keyof Affected, true> = { count: true, recordingIds: true, label: true };
const preview: Record<keyof ImportPreview, true> = {
  rows: true,
  summaryLabel: true,
  importCount: true,
};
const imported: Record<keyof ImportResult, true> = {
  added: true,
  addedHeardAs: true,
  affected: true,
};
const phone: Record<keyof PhoneVocabulary, true> = {
  stamp: true,
  hotwords: true,
  counts: true,
  rows: true,
};
const same = (actual: object, expected: object) =>
  expect(Object.keys(actual).sort()).toEqual(Object.keys(expected).sort());

describe('vocabularyApi', () => {
  let restore = () => {};
  afterEach(() => restore());

  it.each(['mine', 'server-member', 'server-admin'])(
    'every golden loads and type-checks: page-%s.json',
    async (name) => {
      restore = stubContract({ 'GET /api/vocabulary': `vocabulary/page-${name}.json` });

      const result = await vocabularyApi.list(name === 'mine' ? 'mine' : 'server');

      same(result, page);
      same(result.rows[0], term);
    },
  );

  it('every golden loads and type-checks: the writes and the rest', async () => {
    restore = stubContract({
      'POST /api/vocabulary': { status: 201, file: 'vocabulary/add-result.json' },
      'PUT /api/vocabulary/t1': 'vocabulary/term-row.json',
      'DELETE /api/vocabulary/t1': { status: 204 },
      'GET /api/vocabulary/affected': 'vocabulary/affected.json',
      'POST /api/vocabulary/reclean': { status: 202, file: 'vocabulary/reclean.json' },
      'POST /api/vocabulary/import/preview': 'vocabulary/import-preview.json',
      'POST /api/vocabulary/import': 'vocabulary/import-result.json',
    });

    const result = await vocabularyApi.add({
      list: 'mine',
      writeAs: 'kubectl',
      heardAs: ['cube control'],
      note: null,
      source: 'transcript',
      fromRecordingId: null,
      cleanUpRecordingIds: [],
    });
    same(result, added);
    same(result.term, term);
    same(await vocabularyApi.update('t1', { writeAs: 'kubectl', heardAs: [], note: null }), term);
    await expect(vocabularyApi.remove('t1')).resolves.toBeUndefined();
    same(await vocabularyApi.affected(['cube control']), affected);
    expect((await vocabularyApi.reclean(['r1'])).queued).toBe(1);
    same(await vocabularyApi.importPreview({ list: 'server', csv: 'x' }), preview);
    same(await vocabularyApi.import({ list: 'server', csv: 'x' }), imported);
  });

  it('the phone golden has the keys of its type', async () => {
    // Through import.meta.glob, like stubContract: a static import makes tsc resolve contracts/, which the image build
    // does not copy.
    const [load] = Object.values(
      import.meta.glob<object>('../../../contracts/vocabulary/phone.json', { import: 'default' }),
    );
    const golden = await load();
    same(golden, phone);
  });

  it('puts the query, the skip and each heard-as form on the url', async () => {
    const urls: string[] = [];
    restore = stubContract({
      'GET /api/vocabulary': 'vocabulary/page-mine.json',
      'GET /api/vocabulary/affected': 'vocabulary/affected.json',
    });
    const stubbed = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      urls.push(String(input));
      return stubbed(input, init);
    };

    await vocabularyApi.list('server', 'kube', 25);
    await vocabularyApi.affected(['a b', 'c'], 't1');
    globalThis.fetch = stubbed;

    expect(urls).toEqual([
      '/api/vocabulary?list=server&q=kube&skip=25',
      '/api/vocabulary/affected?heard=a+b&heard=c&exclude=t1',
    ]);
    expect(vocabularyApi.exportUrl('mine')).toBe('/api/vocabulary/export?list=mine');
  });

  it('a 409 becomes an ApiError with its status', async () => {
    restore = stubContract({
      'POST /api/vocabulary/reclean': { status: 409, file: 'vocabulary/error-field.json' },
    });

    const error = await vocabularyApi.reclean(['r1']).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, field: 'writeAs' });
  });

  it('a 403 and a 404 carry their status', async () => {
    restore = stubContract({
      'POST /api/vocabulary': { status: 403, file: 'vocabulary/error-forbidden.json' },
      'DELETE /api/vocabulary/t1': { status: 404, file: 'vocabulary/error-not-found.json' },
    });

    await expect(
      vocabularyApi.add({
        list: 'server',
        writeAs: 'x',
        heardAs: [],
        note: null,
        source: 'typed',
        fromRecordingId: null,
        cleanUpRecordingIds: [],
      }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(vocabularyApi.remove('t1')).rejects.toMatchObject({ status: 404 });
  });
});
