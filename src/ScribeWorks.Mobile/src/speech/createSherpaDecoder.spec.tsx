import { createSherpaDecoder } from './createSherpaDecoder';
import type { HotwordFiles } from './hotwords';

type Stt = { createSTT: jest.Mock };
const stt = jest.requireMock('react-native-sherpa-onnx/stt') as Stt;

const parakeet = {
  id: 'parakeet-tdt-0.6b-int8',
  engine: 'nemo_transducer' as const,
  files: {
    encoder: '/m/p/encoder.onnx',
    decoder: '/m/p/decoder.onnx',
    joiner: '/m/p/joiner.onnx',
    tokens: '/m/p/tokens.txt',
  },
};
const whisper = {
  id: 'whisper-small',
  engine: 'whisper' as const,
  files: {
    encoder: '/m/w/encoder.onnx',
    decoder: '/m/w/decoder.onnx',
    tokens: '/m/w/tokens.txt',
  },
};

function engine(result: { text: string; lang: string }) {
  const instance = {
    transcribeSamples: jest.fn(async () => ({ ...result, tokens: [] })),
    setConfig: jest.fn(async () => undefined),
    destroy: jest.fn(async () => undefined),
  };
  stt.createSTT.mockResolvedValueOnce(instance);
  return instance;
}

describe('createSherpaDecoder', () => {
  beforeEach(() => stt.createSTT.mockClear());

  it('SherpaDecoder_WhenParakeet_ShouldLoadANemoTransducerWithFourThreads', async () => {
    const instance = engine({ text: '  hello there  ', lang: '' });
    const decoder = await createSherpaDecoder(parakeet);
    expect(stt.createSTT).toHaveBeenCalledWith({
      modelPath: { type: 'file', path: '/m/p' },
      modelType: 'nemo_transducer',
      numThreads: 4,
    });
    const decoded = await decoder.decode(new Float32Array(160), ['en']);
    expect(decoded).toMatchObject({ text: 'hello there', language: 'en' });
    expect(instance.transcribeSamples).toHaveBeenCalledWith(expect.any(Array), 16000);
  });

  it('SherpaDecoder_WhenWhisperAndNoCodes_ShouldCreateWithNoHintAndReadTheDetectedOne', async () => {
    const instance = engine({ text: 'hallo', lang: '<|de|>' });
    const decoder = await createSherpaDecoder(whisper);
    expect(stt.createSTT).toHaveBeenCalledWith(
      expect.objectContaining({
        modelType: 'whisper',
        modelOptions: { whisper: { language: '', task: 'transcribe' } },
      }),
    );
    expect((await decoder.decode(new Float32Array(160), [])).language).toBe('de');
    expect(instance.setConfig).not.toHaveBeenCalled();
  });

  it('SherpaDecoder_WhenWhisperAndOneCode_ShouldSetItBeforeTheDecodeOnceForPhrasesInARow', async () => {
    const instance = engine({ text: 'x', lang: '<|th|>' });
    const decoder = await createSherpaDecoder(whisper);
    for (let i = 0; i < 3; i++) await decoder.decode(new Float32Array(160), ['th']);
    expect(instance.setConfig).toHaveBeenCalledTimes(1);
    expect(instance.setConfig).toHaveBeenCalledWith({ whisperLanguage: 'th' });
    expect(instance.setConfig.mock.invocationCallOrder[0]).toBeLessThan(
      instance.transcribeSamples.mock.invocationCallOrder[0]!,
    );
  });

  it('SherpaDecoder_WhenASecondCodeTurnsOn_ShouldGoBackToDetecting', async () => {
    const instance = engine({ text: 'x', lang: '<|th|>' });
    const decoder = await createSherpaDecoder(whisper);
    await decoder.decode(new Float32Array(160), ['th']);
    await decoder.decode(new Float32Array(160), ['th', 'en']);
    await decoder.decode(new Float32Array(160), ['en', 'th']);
    expect(instance.setConfig.mock.calls).toEqual([
      [{ whisperLanguage: 'th' }],
      [{ whisperLanguage: '' }],
    ]);
  });

  it('SherpaDecoder_WhenCantoneseIsTheOneCode_ShouldGiveWhisperChinese', async () => {
    const instance = engine({ text: 'x', lang: '<|zh|>' });
    const decoder = await createSherpaDecoder(whisper);
    await decoder.decode(new Float32Array(160), ['yue']);
    expect(instance.setConfig).toHaveBeenCalledWith({ whisperLanguage: 'zh' });
  });

  it('SherpaDecoder_WhenTheCodeIsUnknownToWhisper_ShouldGiveNoHintAndNeverReachSetConfig', async () => {
    const instance = engine({ text: 'x', lang: '' });
    const decoder = await createSherpaDecoder(whisper);
    await decoder.decode(new Float32Array(160), ['xx']);
    expect(instance.setConfig).not.toHaveBeenCalled();
  });

  it.each([
    ['whisper', whisper, 'whisper'],
    ['nemo_transducer', parakeet, 'nemo_transducer'],
    [
      'transducer',
      { ...parakeet, id: 'gigaspeech2-thai', engine: 'transducer' as const },
      'transducer',
    ],
    [
      'sense_voice',
      {
        id: 'sense-voice-small',
        engine: 'sense_voice' as const,
        files: { model: '/m/s/model.int8.onnx', tokens: '/m/s/tokens.txt' },
      },
      'sense_voice',
    ],
  ])('SherpaDecoder_WhenEngineIs_%s_ShouldCreateItWithItsOwnModelType', async (_n, model, type) => {
    engine({ text: '', lang: '' });
    await createSherpaDecoder(model);
    expect(stt.createSTT).toHaveBeenCalledWith(expect.objectContaining({ modelType: type }));
  });

  it('SherpaDecoder_WhenTheFolderIsAFileUri_ShouldGiveTheBindingAPlainDecodedPath', async () => {
    engine({ text: '', lang: '' });
    const base = 'file:///data/user/0/app/files/speech-models/my%20model';
    await createSherpaDecoder({
      id: 'whisper-small',
      engine: 'whisper',
      files: { encoder: `${base}/e.onnx`, decoder: `${base}/d.onnx`, tokens: `${base}/t.txt` },
    });
    expect(stt.createSTT).toHaveBeenCalledWith(
      expect.objectContaining({
        modelPath: { type: 'file', path: '/data/user/0/app/files/speech-models/my model' },
      }),
    );
  });

  it('SherpaDecoder_WhenTheFolderIsAPlainPath_ShouldPassItUnchanged', async () => {
    engine({ text: '', lang: '' });
    await createSherpaDecoder({
      id: 'whisper-small',
      engine: 'whisper',
      files: { encoder: '/a%20b/e.onnx', decoder: '/a%20b/d.onnx', tokens: '/a%20b/t.txt' },
    });
    expect(stt.createSTT).toHaveBeenCalledWith(
      expect.objectContaining({ modelPath: { type: 'file', path: '/a%20b' } }),
    );
  });

  it('SherpaDecoder_WhenFilesAreInDifferentFolders_ShouldThrow', async () => {
    await expect(
      createSherpaDecoder({ ...whisper, files: { ...whisper.files, tokens: '/other/tokens.txt' } }),
    ).rejects.toThrow('not in one folder');
  });

  it('SherpaDecoder_WhenAFileIsMissing_ShouldThrow', async () => {
    await expect(
      createSherpaDecoder({
        id: 'x',
        engine: 'whisper',
        files: { encoder: '/m/e', decoder: '/m/d' },
      }),
    ).rejects.toThrow('has no tokens file');
  });

  it('SherpaDecoder_WhenReleased_ShouldDestroyOnceAndRefuseToDecode', async () => {
    const instance = engine({ text: '', lang: '' });
    const decoder = await createSherpaDecoder(whisper);
    await Promise.all([decoder.release(), decoder.release()]);
    expect(instance.destroy).toHaveBeenCalledTimes(1);
    await expect(decoder.decode(new Float32Array(160), [])).rejects.toThrow('released');
  });

  describe('hotwords', () => {
    const tokens = 'a 1\nb 2\nk 3\n';
    function setup(present: boolean) {
      const written: Record<string, string> = {};
      const files: HotwordFiles = {
        exists: async (path) => present && path === '/m/p/bpe.vocab',
        read: async () => tokens,
        write: async (path, text) => void (written[path] = text),
      };
      return { files, written, words: ['kab'] };
    }

    it('SherpaDecoder_WhenParakeetAndBpeVocabIsBesideTheModel_ShouldPassHotwordsFileModelingUnitBpeAndBpeVocab', async () => {
      engine({ text: '', lang: '' });
      const { files, words, written } = setup(true);
      await createSherpaDecoder(parakeet, { words, files });
      expect(stt.createSTT).toHaveBeenCalledWith({
        modelPath: { type: 'file', path: '/m/p' },
        modelType: 'nemo_transducer',
        numThreads: 4,
        hotwordsFile: '/m/p/hotwords.txt',
        hotwordsScore: 1.5,
        modelingUnit: 'bpe',
        bpeVocab: '/m/p/bpe.vocab',
      });
      expect(written['/m/p/hotwords.txt']).toBe('kab\n');
    });

    it('SherpaDecoder_WhenParakeetAndNoBpeVocab_ShouldPassNoHotwordOptions', async () => {
      engine({ text: '', lang: '' });
      const { files, words, written } = setup(false);
      await createSherpaDecoder(parakeet, { words, files });
      expect(stt.createSTT).toHaveBeenCalledWith({
        modelPath: { type: 'file', path: '/m/p' },
        modelType: 'nemo_transducer',
        numThreads: 4,
      });
      expect(written).toEqual({});
    });

    it('SherpaDecoder_WhenWhisper_ShouldPassNoHotwordOptions', async () => {
      engine({ text: '', lang: '' });
      const { files, words } = setup(true);
      await createSherpaDecoder(whisper, { words, files });
      const config = stt.createSTT.mock.calls[0]![0];
      expect(config.hotwordsFile).toBeUndefined();
      expect(config.modelingUnit).toBeUndefined();
      expect(config.bpeVocab).toBeUndefined();
    });

    it('SherpaDecoder_WhenInitWithHotwordsThrows_ShouldFallBackToNoHotwords', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      stt.createSTT.mockRejectedValueOnce(new Error('bad vocab kab'));
      const instance = engine({ text: 'ok', lang: '' });
      const { files, words } = setup(true);
      const decoder = await createSherpaDecoder(parakeet, { words, files });
      expect(stt.createSTT).toHaveBeenCalledTimes(2);
      expect(stt.createSTT.mock.calls[1]![0].hotwordsFile).toBeUndefined();
      expect((await decoder.decode(new Float32Array(160), [])).text).toBe('ok');
      expect(instance.transcribeSamples).toHaveBeenCalled();
      expect(warn.mock.calls.flat().join(' ')).not.toContain('kab');
      warn.mockRestore();
    });
  });
});
