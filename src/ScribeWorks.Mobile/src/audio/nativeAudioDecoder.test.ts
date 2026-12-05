import { describe, expect, it } from 'vitest';
import { UnsupportedAudioError } from '../core/audio/AudioDecoder';
import type {
  AudioDecodeNative,
  NativeChunk,
} from '../../modules/audio-decode/src/AudioDecode.types';
import { createNativeAudioDecoder } from './nativeAudioDecoder';

function encode(samples: number[]): string {
  return Buffer.from(new Float32Array(samples).buffer).toString('base64');
}

function fakeNative(chunks: NativeChunk[], opts: { failOpen?: unknown; onRead?: () => void } = {}) {
  const calls = { opened: [] as [string, number][], closed: [] as string[], reads: 0 };
  const native: AudioDecodeNative = {
    open: async (uri, fromMs) => {
      calls.opened.push([uri, fromMs]);
      if (opts.failOpen) throw opts.failOpen;
      return 'session-1';
    },
    read: async () => {
      calls.reads += 1;
      opts.onRead?.();
      return chunks[calls.reads - 1] ?? null;
    },
    close: async (id) => {
      calls.closed.push(id);
    },
  };
  return { native, calls };
}

async function collect(iterable: AsyncIterable<unknown>) {
  const out: unknown[] = [];
  for await (const item of iterable) out.push(item);
  return out;
}

describe('nativeAudioDecoder', () => {
  it('yields chunks with startMs', async () => {
    const { native, calls } = fakeNative([
      { startMs: 5_000, data: encode([0.5, -0.5]) },
      { startMs: 35_000, data: encode([0.25]) },
    ]);
    const chunks = (await collect(
      createNativeAudioDecoder(native).decode('file:///a.m4a', {
        fromMs: 5_000,
        signal: new AbortController().signal,
      }),
    )) as { startMs: number; samples: Float32Array }[];

    expect(calls.opened).toEqual([['file:///a.m4a', 5_000]]);
    expect(chunks.map((c) => c.startMs)).toEqual([5_000, 35_000]);
    expect(Array.from(chunks[0].samples)).toEqual([0.5, -0.5]);
    expect(Array.from(chunks[1].samples)).toEqual([0.25]);
    expect(calls.closed).toEqual(['session-1']);
  });

  it('cancel stops', async () => {
    const controller = new AbortController();
    const many = Array.from({ length: 10 }, (_, i) => ({
      startMs: i * 30_000,
      data: encode([0]),
    }));
    const { native, calls } = fakeNative(many);
    const seen: number[] = [];
    for await (const chunk of createNativeAudioDecoder(native).decode('file:///a.wav', {
      fromMs: 0,
      signal: controller.signal,
    })) {
      seen.push(chunk.startMs);
      controller.abort();
    }
    expect(seen).toEqual([0]);
    expect(calls.reads).toBe(1);
    expect(calls.closed).toEqual(['session-1']);
  });

  it('unsupported format throws UnsupportedAudioError', async () => {
    const { native, calls } = fakeNative([], {
      failOpen: Object.assign(new Error('nope'), { code: 'ERR_UNSUPPORTED_AUDIO' }),
    });
    await expect(
      collect(
        createNativeAudioDecoder(native).decode('file:///a.xyz', {
          fromMs: 0,
          signal: new AbortController().signal,
        }),
      ),
    ).rejects.toBeInstanceOf(UnsupportedAudioError);
    expect(calls.closed).toEqual([]);
  });

  it('maps a "No audio track" native error to the no-sound message, other unsupported errors to the old one', async () => {
    async function failWith(message: string) {
      const { native } = fakeNative([], {
        failOpen: Object.assign(new Error(message), { code: 'ERR_UNSUPPORTED_AUDIO' }),
      });
      return collect(
        createNativeAudioDecoder(native).decode('file:///a.mp4', {
          fromMs: 0,
          signal: new AbortController().signal,
        }),
      ).catch((e: unknown) => e as Error);
    }
    const noSound = await failWith('No audio track in file:///a.mp4');
    expect(noSound).toBeInstanceOf(UnsupportedAudioError);
    expect((noSound as Error).message).toBe('This file has no sound to transcribe.');
    const other = await failWith('Unknown codec');
    expect(other).toBeInstanceOf(UnsupportedAudioError);
    expect((other as Error).message).toBe('This audio format is not supported');
  });

  it('rethrows other open failures unchanged', async () => {
    const boom = new Error('disk');
    const { native } = fakeNative([], { failOpen: boom });
    await expect(
      collect(
        createNativeAudioDecoder(native).decode('file:///a.wav', {
          fromMs: 0,
          signal: new AbortController().signal,
        }),
      ),
    ).rejects.toBe(boom);
  });
});
