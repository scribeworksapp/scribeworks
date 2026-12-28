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

type Heard = { text: string; lang: string; tokens?: number };

// A fake engine that answers each decode with the next result (the last one repeats).
function engine(...results: Heard[]) {
  let call = 0;
  const instance = {
    transcribeSamples: jest.fn<
      Promise<{ text: string; lang: string; tokens: string[] }>,
      [number[], number]
    >(async () => {
      const { tokens = 0, ...heard } = results[Math.min(call++, results.length - 1)]!;
      return { ...heard, tokens: Array.from({ length: tokens }, () => 't') };
    }),
    setConfig: jest.fn<Promise<void>, [{ whisperLanguage: string }]>(async () => undefined),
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

  describe('whisper languages (D1, D15)', () => {
    const phrase = new Float32Array(16000);
    const hints = (instance: ReturnType<typeof engine>) =>
      instance.setConfig.mock.calls.map(([config]) => config.whisperLanguage);

    it('SherpaDecoder_WhenSeveralCodesAndTheDetectedOneIsOn_ShouldDecodeOnce', async () => {
      const instance = engine({ text: 'hello', lang: 'en' });
      const decoder = await createSherpaDecoder(whisper);
      expect(await decoder.decode(phrase, ['th', 'en'])).toMatchObject({
        text: 'hello',
        language: 'en',
      });
      expect(instance.transcribeSamples).toHaveBeenCalledTimes(1);
    });

    it('SherpaDecoder_WhenSeveralCodesAndTheDetectedOneIsOff_ShouldDecodeAgainWithTheFirstCodeAndKeepThat', async () => {
      const instance = engine({ text: 'bonjour', lang: 'fr' }, { text: 'บอนชูร์', lang: 'th' });
      const decoder = await createSherpaDecoder(whisper);
      expect(await decoder.decode(phrase, ['th', 'en'])).toMatchObject({
        text: 'บอนชูร์',
        language: 'th',
      });
      expect(instance.transcribeSamples).toHaveBeenCalledTimes(2);
      expect(hints(instance)).toEqual(['th']);
    });

    it.each(['', 'xx', 'nospeech'])(
      'SherpaDecoder_WhenSeveralCodesAndTheLanguageHeardIs_%j_ShouldCountItAsNotHeard',
      async (lang) => {
        const instance = engine({ text: 'a', lang }, { text: 'b', lang: 'th' });
        const decoder = await createSherpaDecoder(whisper);
        await decoder.decode(phrase, ['th', 'en']);
        expect(instance.transcribeSamples).toHaveBeenCalledTimes(2);
      },
    );

    it('SherpaDecoder_WhenChineseIsHeardAndOnlyCantoneseIsOn_ShouldDecodeOnceAndReturnCantonese', async () => {
      const instance = engine({ text: 'x', lang: 'zh' });
      const decoder = await createSherpaDecoder(whisper);
      expect((await decoder.decode(phrase, ['yue'])).language).toBe('yue');
      expect(instance.transcribeSamples).toHaveBeenCalledTimes(1);
    });

    it('SherpaDecoder_WhenChineseIsHeardAndCantoneseAndEnglishAreOn_ShouldCountItAsCantonese', async () => {
      const instance = engine({ text: 'x', lang: 'zh' });
      const decoder = await createSherpaDecoder(whisper);
      expect((await decoder.decode(phrase, ['en', 'yue'])).language).toBe('yue');
      expect(instance.transcribeSamples).toHaveBeenCalledTimes(1);
    });

    it('SherpaDecoder_WhenChineseAndCantoneseAreBothOn_ShouldKeepChinese', async () => {
      engine({ text: 'x', lang: 'zh' });
      const decoder = await createSherpaDecoder(whisper);
      expect((await decoder.decode(phrase, ['zh', 'yue'])).language).toBe('zh');
    });

    it('SherpaDecoder_WhenCantoneseIsFirstAndTheLanguageHeardIsOff_ShouldRetryWithChinese', async () => {
      const instance = engine({ text: 'a', lang: 'fr' }, { text: 'b', lang: 'zh' });
      const decoder = await createSherpaDecoder(whisper);
      expect(await decoder.decode(phrase, ['yue', 'en'])).toMatchObject({ language: 'yue' });
      expect(hints(instance)).toEqual(['zh']);
    });

    it('SherpaDecoder_WhenNoCodesAreOn_ShouldDecodeOnceAndReturnWhatWasHeard', async () => {
      const instance = engine({ text: 'hallo', lang: 'de' });
      const decoder = await createSherpaDecoder(whisper);
      expect(await decoder.decode(phrase, [])).toMatchObject({ text: 'hallo', language: 'de' });
      expect(instance.transcribeSamples).toHaveBeenCalledTimes(1);
    });
  });

  describe("whisper's token limit (D11)", () => {
    const seconds = (n: number) => new Float32Array(n * 16000);
    const sizes = (instance: ReturnType<typeof engine>) =>
      instance.transcribeSamples.mock.calls.map(([samples]) => samples.length);
    const hints = (instance: ReturnType<typeof engine>) =>
      instance.setConfig.mock.calls.map(([config]) => config.whisperLanguage);

    it('SherpaDecoder_WhenAPhraseEndsAtTheLimit_ShouldRetryOnceWithThreeTimesTheSamplesAndKeepTheLongerText', async () => {
      const instance = engine(
        { text: 'สั้น', lang: 'th', tokens: 25 },
        { text: 'สั้นแต่ยาวขึ้นมาก', lang: 'th', tokens: 60 },
      );
      const decoder = await createSherpaDecoder(whisper);
      const decoded = await decoder.decode(seconds(4), ['th']);
      expect(decoded.text).toBe('สั้นแต่ยาวขึ้นมาก');
      expect(sizes(instance)).toEqual([4 * 16000, 12 * 16000]);
    });

    it('SherpaDecoder_WhenTheDecodeIsOneUnderTheCap_ShouldNotRetry', async () => {
      const instance = engine({ text: 'a', lang: 'th', tokens: 23 });
      const decoder = await createSherpaDecoder(whisper);
      await decoder.decode(seconds(4), ['th']);
      expect(instance.transcribeSamples).toHaveBeenCalledTimes(1);
    });

    it('SherpaDecoder_WhenTheDecodeIsExactlyAtTheCap_ShouldRetry', async () => {
      const instance = engine({ text: 'a', lang: 'th', tokens: 24 }, { text: 'ab', lang: 'th' });
      const decoder = await createSherpaDecoder(whisper);
      await decoder.decode(seconds(4), ['th']);
      expect(instance.transcribeSamples).toHaveBeenCalledTimes(2);
    });

    it('SherpaDecoder_WhenAOneSecondPhraseHasFourTokens_ShouldDecodeOnce', async () => {
      const instance = engine({ text: 'good day', lang: 'en', tokens: 4 });
      const decoder = await createSherpaDecoder(whisper);
      await decoder.decode(seconds(1), ['en']);
      expect(instance.transcribeSamples).toHaveBeenCalledTimes(1);
    });

    it('SherpaDecoder_WhenAPhraseIs12Seconds_ShouldPadTo28Seconds', async () => {
      const instance = engine({ text: 'a', lang: 'th', tokens: 72 }, { text: 'ab', lang: 'th' });
      const decoder = await createSherpaDecoder(whisper);
      await decoder.decode(seconds(12), ['th']);
      expect(sizes(instance)).toEqual([12 * 16000, 28 * 16000]);
    });

    it('SherpaDecoder_WhenAPhraseIs28SecondsOrLonger_ShouldNotRetry', async () => {
      const instance = engine({ text: 'a', lang: 'th', tokens: 168 });
      const decoder = await createSherpaDecoder(whisper);
      await decoder.decode(seconds(28), ['th']);
      expect(instance.transcribeSamples).toHaveBeenCalledTimes(1);
    });

    it('SherpaDecoder_WhenTheRetryIsNotLonger_ShouldKeepTheFirstResult', async () => {
      engine({ text: 'first one', lang: 'th', tokens: 25 }, { text: 'short', lang: 'th' });
      const decoder = await createSherpaDecoder(whisper);
      expect((await decoder.decode(seconds(4), ['th'])).text).toBe('first one');
    });

    it('SherpaDecoder_WhenTheRetryAlsoEndsAtItsLimit_ShouldNotDecodeAThirdTime', async () => {
      const instance = engine(
        { text: 'a', lang: 'th', tokens: 25 },
        { text: 'ab', lang: 'th', tokens: 72 },
      );
      const decoder = await createSherpaDecoder(whisper);
      await decoder.decode(seconds(4), ['th']);
      expect(instance.transcribeSamples).toHaveBeenCalledTimes(2);
    });

    it('SherpaDecoder_WhenDetectThenHintThenLimit_ShouldDecodeThreeTimesAtMost', async () => {
      const instance = engine(
        { text: 'a', lang: 'fr', tokens: 25 },
        { text: 'ab', lang: 'th', tokens: 25 },
        { text: 'abc', lang: 'th', tokens: 25 },
        { text: 'abcd', lang: 'th', tokens: 25 },
      );
      const decoder = await createSherpaDecoder(whisper);
      const decoded = await decoder.decode(seconds(4), ['th', 'en']);
      expect(instance.transcribeSamples).toHaveBeenCalledTimes(3);
      expect(sizes(instance)).toEqual([64000, 64000, 192000]);
      expect(decoded.text).toBe('abc');
    });

    it('SherpaDecoder_WhenRetryingInDetectMode_ShouldUseTheLanguageHeardAsTheHint', async () => {
      const instance = engine({ text: 'a', lang: 'th', tokens: 25 }, { text: 'ab', lang: 'th' });
      const decoder = await createSherpaDecoder(whisper);
      await decoder.decode(seconds(4), []);
      expect(hints(instance)).toEqual(['th']);
    });

    it('SherpaDecoder_WhenAnEmptyPhraseReturnsNothing_ShouldNotRetry', async () => {
      const instance = engine({ text: '', lang: '', tokens: 0 });
      const decoder = await createSherpaDecoder(whisper);
      await decoder.decode(new Float32Array(0), ['th']);
      expect(instance.transcribeSamples).toHaveBeenCalledTimes(1);
    });

    it('SherpaDecoder_WhenReleasedDuringARetry_ShouldEndWithoutAnotherDecode', async () => {
      const instance = engine({ text: 'a', lang: 'th', tokens: 25 }, { text: 'ab', lang: 'th' });
      const decoder = await createSherpaDecoder(whisper);
      instance.transcribeSamples.mockImplementationOnce(async () => {
        void decoder.release();
        return { text: 'a', lang: 'th', tokens: Array.from({ length: 25 }, () => 't') };
      });
      await expect(decoder.decode(seconds(4), ['th'])).rejects.toThrow('released');
      expect(instance.transcribeSamples).toHaveBeenCalledTimes(1);
    });
  });

  describe('the other engines (K3)', () => {
    const thai = { ...parakeet, id: 'gigaspeech2-thai', engine: 'transducer' as const };
    const senseVoice = {
      id: 'sense-voice-small',
      engine: 'sense_voice' as const,
      files: { model: '/m/s/model.int8.onnx', tokens: '/m/s/tokens.txt' },
    };
    const phrase = new Float32Array(16000);

    it.each([[[]], [['th']], [['th', 'en']]])(
      'SherpaDecoder_WhenThaiModelHasText_ShouldAlwaysReturnThai_%j',
      async (codes) => {
        engine({ text: 'สวัสดี', lang: '' });
        const decoder = await createSherpaDecoder(thai);
        expect((await decoder.decode(phrase, codes)).language).toBe('th');
      },
    );

    it('SherpaDecoder_WhenThaiModelHasNoText_ShouldReturnNoLanguage', async () => {
      engine({ text: '  ', lang: '' });
      const decoder = await createSherpaDecoder(thai);
      expect((await decoder.decode(phrase, ['th'])).language).toBe('');
    });

    it.each([
      ['Thai model', () => thai],
      ['Parakeet', () => parakeet],
    ])('SherpaDecoder_When%s_ShouldReturnTokensAndTheirSeconds', async (_name, model) => {
      const instance = engine();
      instance.transcribeSamples.mockResolvedValueOnce({
        text: 'ab',
        lang: '',
        tokens: ['a', 'b'],
        timestamps: [0.25, 1.5],
      } as never);
      const decoder = await createSherpaDecoder(model());
      const decoded = await decoder.decode(phrase, []);
      expect(decoded.tokenTexts).toEqual(['a', 'b']);
      expect(decoded.tokenTimes).toEqual([0.25, 1.5]);
    });

    it('SherpaDecoder_WhenThaiModelIsAtTheLimit_ShouldNeverRetry', async () => {
      const instance = engine({ text: 'สวัสดี', lang: '', tokens: 6 });
      const decoder = await createSherpaDecoder(thai);
      await decoder.decode(phrase, ['th']);
      expect(instance.transcribeSamples).toHaveBeenCalledTimes(1);
      expect(instance.setConfig).not.toHaveBeenCalled();
    });

    it.each([
      ['<|zh|>', 'zh'],
      ['<|yue|>', 'yue'],
      ['<|en|>', 'en'],
      ['<|nospeech|>', ''],
      ['<|xx|>', ''],
      ['', ''],
    ])('SherpaDecoder_WhenSenseVoiceHears_%s_ShouldReturn_%s', async (lang, code) => {
      const instance = engine({ text: 'x', lang, tokens: 6 });
      const decoder = await createSherpaDecoder(senseVoice);
      expect((await decoder.decode(phrase, ['en', 'ja'])).language).toBe(code);
      expect(instance.transcribeSamples).toHaveBeenCalledTimes(1);
    });

    it('SherpaDecoder_WhenSenseVoiceIsCreated_ShouldDetectAndKeepWhatItHeardWithOneCodeOn', async () => {
      const instance = engine({ text: 'x', lang: '<|ja|>' });
      const decoder = await createSherpaDecoder(senseVoice);
      expect(stt.createSTT).toHaveBeenCalledWith(
        expect.objectContaining({ modelOptions: { senseVoice: { language: '' } } }),
      );
      expect(await decoder.decode(phrase, ['ko'])).toMatchObject({ text: 'x', language: 'ja' });
      expect(instance.setConfig).not.toHaveBeenCalled();
    });

    it.each([
      [[], ''],
      [['en'], 'en'],
      [['th'], ''],
      [['en', 'th'], 'en'],
      [['en', 'fr'], ''],
    ])('SherpaDecoder_WhenParakeetAndCodesAre_%j_ShouldReturn_%s', async (codes, code) => {
      engine({ text: 'x', lang: '' });
      const decoder = await createSherpaDecoder(parakeet);
      expect((await decoder.decode(phrase, codes)).language).toBe(code);
    });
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

    describe('the Thai model', () => {
      const thai = { ...parakeet, id: 'gigaspeech2-thai', engine: 'transducer' as const };
      const thaiTokens = '▁ก 1\nข 2\n';
      function thaiSetup(present: boolean, text = thaiTokens) {
        const written: Record<string, string> = {};
        const files: HotwordFiles = {
          exists: async (path) => present && path === '/m/p/bpe.vocab',
          read: async () => text,
          write: async (path, content) => void (written[path] = content),
        };
        return { files, written, words: ['กข'] };
      }

      it('SherpaDecoder_WhenThaiAndAWordItsTokensCanSpell_ShouldPassHotwordsFileModelingUnitBpeAndBpeVocab', async () => {
        engine({ text: '', lang: '' });
        const { files, words, written } = thaiSetup(true);
        await createSherpaDecoder(thai, { words, files });
        expect(stt.createSTT).toHaveBeenCalledWith({
          modelPath: { type: 'file', path: '/m/p' },
          modelType: 'transducer',
          numThreads: 4,
          hotwordsFile: '/m/p/hotwords.txt',
          hotwordsScore: 1.5,
          modelingUnit: 'bpe',
          bpeVocab: '/m/p/bpe.vocab',
        });
        expect(written['/m/p/hotwords.txt']).toBe('กข\n');
      });

      it('SherpaDecoder_WhenThaiAndNoWords_ShouldPassNoHotwordOptions', async () => {
        engine({ text: '', lang: '' });
        const { files } = thaiSetup(true);
        await createSherpaDecoder(thai, { words: [], files });
        const config = stt.createSTT.mock.calls[0]![0];
        expect(config.hotwordsFile).toBeUndefined();
        expect(config.bpeVocab).toBeUndefined();
      });

      it('SherpaDecoder_WhenThaiAndInitWithHotwordsThrows_ShouldLoadWithoutThem', async () => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
        stt.createSTT.mockRejectedValueOnce(new Error('bad vocab กข'));
        engine({ text: 'ok', lang: '' });
        const { files, words } = thaiSetup(true);
        const decoder = await createSherpaDecoder(thai, { words, files });
        expect(stt.createSTT).toHaveBeenCalledTimes(2);
        expect(stt.createSTT.mock.calls[1]![0].hotwordsFile).toBeUndefined();
        expect((await decoder.decode(new Float32Array(160), ['th'])).text).toBe('ok');
        expect(warn.mock.calls.flat().join(' ')).not.toContain('กข');
        warn.mockRestore();
      });
    });
  });
});
