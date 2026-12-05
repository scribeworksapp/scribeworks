import { createSherpaDecoder } from './createSherpaDecoder';

type Stt = { createSTT: jest.Mock };
const stt = jest.requireMock('react-native-sherpa-onnx/stt') as Stt;

const parakeet = {
  id: 'parakeet-tdt-0.6b-int8',
  files: {
    encoder: '/m/p/encoder.onnx',
    decoder: '/m/p/decoder.onnx',
    joiner: '/m/p/joiner.onnx',
    tokens: '/m/p/tokens.txt',
  },
};
const whisper = {
  id: 'whisper-small',
  files: {
    encoder: '/m/w/encoder.onnx',
    decoder: '/m/w/decoder.onnx',
    tokens: '/m/w/tokens.txt',
  },
};

function engine(result: { text: string; lang: string }) {
  const instance = {
    transcribeSamples: jest.fn(async () => ({ ...result, tokens: [] })),
    destroy: jest.fn(async () => undefined),
  };
  stt.createSTT.mockResolvedValueOnce(instance);
  return instance;
}

describe('createSherpaDecoder', () => {
  beforeEach(() => stt.createSTT.mockClear());

  it('SherpaDecoder_WhenParakeet_ShouldLoadANemoTransducerWithFourThreads', async () => {
    const instance = engine({ text: '  hello there  ', lang: '' });
    const decoder = await createSherpaDecoder(parakeet, 'en');
    expect(stt.createSTT).toHaveBeenCalledWith({
      modelPath: { type: 'file', path: '/m/p' },
      modelType: 'nemo_transducer',
      numThreads: 4,
    });
    const decoded = await decoder.decode(new Float32Array(160));
    expect(decoded).toMatchObject({ text: 'hello there', language: 'en' });
    expect(instance.transcribeSamples).toHaveBeenCalledWith(expect.any(Array), 16000);
  });

  it('SherpaDecoder_WhenWhisperAndDetect_ShouldGiveNoLanguageHintAndReadTheDetectedOne', async () => {
    engine({ text: 'hallo', lang: '<|de|>' });
    const decoder = await createSherpaDecoder(whisper, 'detect');
    expect(stt.createSTT).toHaveBeenCalledWith(
      expect.objectContaining({
        modelType: 'whisper',
        modelOptions: { whisper: { language: '', task: 'transcribe' } },
      }),
    );
    expect((await decoder.decode(new Float32Array(160))).language).toBe('de');
  });

  it('SherpaDecoder_WhenTheFolderIsAFileUri_ShouldGiveTheBindingAPlainDecodedPath', async () => {
    engine({ text: '', lang: '' });
    const base = 'file:///data/user/0/app/files/speech-models/my%20model';
    await createSherpaDecoder(
      {
        id: 'whisper-small',
        files: { encoder: `${base}/e.onnx`, decoder: `${base}/d.onnx`, tokens: `${base}/t.txt` },
      },
      'en',
    );
    expect(stt.createSTT).toHaveBeenCalledWith(
      expect.objectContaining({
        modelPath: { type: 'file', path: '/data/user/0/app/files/speech-models/my model' },
      }),
    );
  });

  it('SherpaDecoder_WhenTheFolderIsAPlainPath_ShouldPassItUnchanged', async () => {
    engine({ text: '', lang: '' });
    await createSherpaDecoder(
      {
        id: 'whisper-small',
        files: { encoder: '/a%20b/e.onnx', decoder: '/a%20b/d.onnx', tokens: '/a%20b/t.txt' },
      },
      'en',
    );
    expect(stt.createSTT).toHaveBeenCalledWith(
      expect.objectContaining({ modelPath: { type: 'file', path: '/a%20b' } }),
    );
  });

  it('SherpaDecoder_WhenFilesAreInDifferentFolders_ShouldThrow', async () => {
    await expect(
      createSherpaDecoder(
        { ...whisper, files: { ...whisper.files, tokens: '/other/tokens.txt' } },
        'en',
      ),
    ).rejects.toThrow('not in one folder');
  });

  it('SherpaDecoder_WhenAFileIsMissing_ShouldThrow', async () => {
    await expect(
      createSherpaDecoder({ id: 'x', files: { encoder: '/m/e', decoder: '/m/d' } }, 'en'),
    ).rejects.toThrow('has no tokens file');
  });

  it('SherpaDecoder_WhenReleased_ShouldDestroyOnceAndRefuseToDecode', async () => {
    const instance = engine({ text: '', lang: '' });
    const decoder = await createSherpaDecoder(whisper, 'en');
    await Promise.all([decoder.release(), decoder.release()]);
    expect(instance.destroy).toHaveBeenCalledTimes(1);
    await expect(decoder.decode(new Float32Array(160))).rejects.toThrow('released');
  });
});
