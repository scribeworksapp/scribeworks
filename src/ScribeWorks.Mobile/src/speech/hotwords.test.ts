import { describe, expect, it } from 'vitest';
import { hotwordsText, prepareHotwords, type HotwordFiles } from './hotwords';

const tokens = ['<unk> 0', '▁K 1', 'ub 2', 'ern 3', 'etes 4', '▁M 5', 'in 6', 'IO 7', '▁ 8']
  .concat([...'abcdefghijklmnopqrstuvwxyz'].map((c, i) => `${c} ${10 + i}`))
  .join('\n');

function memory(initial: Record<string, string>) {
  const written: Record<string, string> = {};
  const files: HotwordFiles = {
    exists: async (path) => path in initial,
    read: async (path) => initial[path] ?? '',
    write: async (path, text) => void (written[path] = text),
  };
  return { files, written };
}

describe('hotwords', () => {
  it('hotwords_WhenWordsRepeat_ShouldWriteOneWriteAsPerLineDeDuplicated', () => {
    expect(hotwordsText(['Kubernetes', 'MinIO', 'Kubernetes', '  MinIO ', ''], tokens)).toBe(
      'Kubernetes\nMinIO',
    );
  });

  it('hotwords_WhenAWordHasACharacterTheTokensCannotSpell_ShouldSkipIt', () => {
    expect(hotwordsText(['Kubernetes', 'Ünal', 'Grafana Loki'], tokens)).toBe('Kubernetes');
  });

  it('hotwords_WhenWordsAreGiven_ShouldNotUpperCaseThem', () => {
    expect(hotwordsText(['minio'], tokens)).toBe('minio');
  });

  it('prepareHotwords_WhenBpeVocabSitsBesideTheModel_ShouldWriteTheFileAndPointAtBoth', async () => {
    const { files, written } = memory({ '/m/bpe.vocab': 'x', '/m/tokens.txt': tokens });
    const options = await prepareHotwords('/m', ['Kubernetes'], files);
    expect(options).toEqual({ hotwordsFile: '/m/hotwords.txt', bpeVocab: '/m/bpe.vocab' });
    expect(written['/m/hotwords.txt']).toBe('Kubernetes\n');
  });

  it('prepareHotwords_WhenNoBpeVocabIsThere_ShouldPassNothingAndWriteNothing', async () => {
    const { files, written } = memory({ '/m/tokens.txt': tokens });
    expect(await prepareHotwords('/m', ['Kubernetes'], files)).toBeNull();
    expect(written).toEqual({});
  });

  it('prepareHotwords_WhenThereAreNoWords_ShouldPassNothing', async () => {
    const { files } = memory({ '/m/bpe.vocab': 'x', '/m/tokens.txt': tokens });
    expect(await prepareHotwords('/m', [], files)).toBeNull();
  });
});
