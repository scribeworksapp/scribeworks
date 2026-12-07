import type { Diarizer, WindowAudio, WindowResult } from '../core/speakers/Diarizer';
import { diarizerContract } from '../core/speakers/Diarizer.contract';
import { createNativeDiarizer } from './nativeDiarizer';

type Binding = Record<string, jest.Mock>;
const binding = jest.requireMock('react-native-sherpa-onnx/diarization') as Binding;

const options = {
  models: { id: 'speakers', files: { segmentation: '/m/seg.onnx', embedding: '/m/emb.onnx' } },
  expectedSpeakers: 3,
  threshold: 0.5,
  threads: 2,
};

const pcm = (seconds: number) => ({ startMs: 0, samples: new Float32Array(seconds * 16_000) });

function windowOf(index: number, seconds: number[]): WindowAudio {
  return {
    index,
    startMs: 600_000 * index,
    endMs: 600_000 * (index + 1),
    chunks: (async function* () {
      for (const s of seconds) yield pcm(s);
    })(),
  };
}

const lastBuffer = () => binding.SampleBuffer.mock.results.at(-1)?.value as Binding;

// Scripts the binding to answer with `results` for whichever window is asked about.
function scripted(results: WindowResult[]): Diarizer {
  const real = createNativeDiarizer();
  return {
    available: real.available,
    diarizeWindow: (window, opts, onProgress, signal) => {
      const result = results[window.index] as WindowResult;
      if (signal.aborted) return real.diarizeWindow(window, opts, onProgress, signal);
      binding.diarizeBuffer.mockImplementationOnce(async (_buffer: unknown, o: Binding) => {
        (o.onProgress as unknown as (p: number, t: number) => void)(1, 2);
        return {
          numSpeakers: result.speakers.length,
          sampleRate: 16_000,
          turns: result.turns.map((t) => ({
            start: (t.startMs - result.startMs) / 1000,
            end: (t.endMs - result.startMs) / 1000,
            speaker: t.local,
          })),
        };
      });
      binding.speakerCentroids.mockImplementationOnce(
        async () =>
          new Map(result.speakers.flatMap((s) => (s.centroid ? [[s.local, s.centroid]] : []))),
      );
      return real.diarizeWindow(window, opts, onProgress, signal);
    },
  };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('native diarizer', () => {
  it('contract: answers the shared Diarizer contract', async () => {
    expect(await diarizerContract(scripted)).toEqual([]);
  });

  it('contract: fills one buffer from the window chunks, then releases the buffer and the extractor', async () => {
    const result = await createNativeDiarizer().diarizeWindow(
      windowOf(2, [30, 30, 12]),
      options,
      () => undefined,
      new AbortController().signal,
    );
    expect(result.turns).toEqual([]);
    expect(binding.SampleBuffer).toHaveBeenCalledTimes(1);
    expect(lastBuffer()?.append).toHaveBeenCalledTimes(3);
    expect(binding.SampleBuffer).toHaveBeenCalledWith(undefined, 9_600_000);
    expect(binding.diarizeBuffer).toHaveBeenCalledWith(
      lastBuffer(),
      expect.objectContaining({
        segmentationModel: '/m/seg.onnx',
        embeddingModel: '/m/emb.onnx',
        numClusters: 3,
        threshold: 0.5,
        numThreads: 2,
      }),
    );
    expect(binding.speakerCentroids).toHaveBeenCalledWith('extractor-1', lastBuffer(), [], {
      sampleRate: 16_000,
      maxTurnsPerSpeaker: 20,
      minTurnSeconds: 1,
    });
    expect(binding.release).toHaveBeenCalledWith('extractor-1');
    expect(lastBuffer()?.release).toHaveBeenCalledTimes(1);
  });

  it('contract: turns become absolute ms and speech is summed per speaker', async () => {
    binding.diarizeBuffer.mockResolvedValueOnce({
      numSpeakers: 2,
      sampleRate: 16_000,
      turns: [
        { start: 1, end: 4.5, speaker: 0 },
        { start: 4.5, end: 6, speaker: 1 },
        { start: 7, end: 8, speaker: 0 },
      ],
    });
    binding.speakerCentroids.mockResolvedValueOnce(new Map([[0, [1, 0]]]));
    const result = await createNativeDiarizer().diarizeWindow(
      windowOf(1, [30]),
      options,
      () => undefined,
      new AbortController().signal,
    );
    expect(result.turns[0]).toEqual({ startMs: 601_000, endMs: 604_500, local: 0 });
    expect(result.speakers).toEqual([
      { local: 0, centroid: [1, 0], speechMs: 4500 },
      { local: 1, centroid: null, speechMs: 1500 },
    ]);
  });

  it('abort: rejects with an AbortError before the pending native run resolves, cancels it and releases', async () => {
    const controller = new AbortController();
    let resolveNative: (value: unknown) => void = () => undefined;
    let requestId = '';
    binding.diarizeBuffer.mockImplementationOnce(
      (_buffer: unknown, o: { requestId: string }) =>
        new Promise((resolve) => {
          requestId = o.requestId;
          resolveNative = resolve;
        }),
    );
    const outcome = createNativeDiarizer().diarizeWindow(
      windowOf(0, [30]),
      options,
      () => undefined,
      controller.signal,
    );
    const settled = jest.fn();
    outcome.then(settled, settled);
    await new Promise((resolve) => setImmediate(resolve));
    expect(settled).not.toHaveBeenCalled();
    controller.abort();
    await expect(outcome).rejects.toMatchObject({ name: 'AbortError' });
    expect(binding.cancelDiarization).toHaveBeenCalledWith(requestId);
    expect(requestId).toMatch(/^window-0-\d+-\d+$/);
    expect(lastBuffer()?.release).toHaveBeenCalledTimes(1);
    expect(binding.createExtractor).not.toHaveBeenCalled();
    // The late native result is ignored.
    resolveNative({ turns: [], numSpeakers: 0, sampleRate: 16_000 });
    await new Promise((resolve) => setImmediate(resolve));
  });

  it('abort: during the centroids, releases the buffer and the extractor without a native cancel', async () => {
    const controller = new AbortController();
    binding.speakerCentroids.mockImplementationOnce(
      () =>
        new Promise(() => {
          controller.abort();
        }),
    );
    await expect(
      createNativeDiarizer().diarizeWindow(
        windowOf(0, [30]),
        options,
        () => undefined,
        controller.signal,
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(binding.cancelDiarization).not.toHaveBeenCalled();
    expect(binding.release).toHaveBeenCalledWith('extractor-1');
    expect(lastBuffer()?.release).toHaveBeenCalledTimes(1);
  });

  it('abort: an already aborted signal never touches the binding', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      createNativeDiarizer().diarizeWindow(
        windowOf(0, [30]),
        options,
        () => undefined,
        controller.signal,
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(binding.SampleBuffer).not.toHaveBeenCalled();
  });

  it('native error: releases both and rejects with the native message', async () => {
    binding.diarizeBuffer.mockRejectedValueOnce(new Error('Failed to create speaker diarization'));
    await expect(
      createNativeDiarizer().diarizeWindow(
        windowOf(0, [30]),
        options,
        () => undefined,
        new AbortController().signal,
      ),
    ).rejects.toThrow('Failed to create speaker diarization');
    expect(binding.createExtractor).not.toHaveBeenCalled();
    expect(lastBuffer()?.release).toHaveBeenCalledTimes(1);
    expect(binding.cancelDiarization).not.toHaveBeenCalled();
  });

  it('native error: a centroid failure still releases both', async () => {
    binding.speakerCentroids.mockRejectedValueOnce(new Error('Not enough audio'));
    await expect(
      createNativeDiarizer().diarizeWindow(
        windowOf(0, [30]),
        options,
        () => undefined,
        new AbortController().signal,
      ),
    ).rejects.toThrow('Not enough audio');
    expect(binding.release).toHaveBeenCalledWith('extractor-1');
    expect(lastBuffer()?.release).toHaveBeenCalledTimes(1);
  });
});
