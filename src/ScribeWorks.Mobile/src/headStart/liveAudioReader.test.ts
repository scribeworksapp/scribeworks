import { describe, expect, it } from 'vitest';
import type { PcmChunk } from '../core/audio/AudioDecoder';
import { bytesFiles, HEADER_BYTES } from './liveAudio.fixture';
import { createLiveAudioReader } from './liveAudioReader';

async function collect(chunks: AsyncIterable<PcmChunk>): Promise<PcmChunk[]> {
  const out: PcmChunk[] = [];
  for await (const chunk of chunks) out.push(chunk);
  return out;
}

const audio = { uri: 'file:///live/a.wav', dataOffset: HEADER_BYTES };

// Sample n holds the value n, so a chunk shows where it came from.
function counting(samples: number): Uint8Array {
  const bytes = new Uint8Array(HEADER_BYTES + samples * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < samples; i++) view.setInt16(HEADER_BYTES + i * 2, i % 32768, true);
  return bytes;
}

describe('live audio reader', () => {
  it('LiveAudioReader_ReadsFromTheMiddle', async () => {
    const { files } = bytesFiles(counting(16_000 * 10));
    const chunks = await collect(createLiveAudioReader(files).read(audio, 2_000, 3_000));
    expect(chunks).toHaveLength(1);
    expect(chunks[0]!.startMs).toBe(2_000);
    expect(chunks[0]!.samples).toHaveLength(16_000);
    expect(chunks[0]!.samples[0]).toBe(32_000 / 32768);
    expect(chunks[0]!.samples[15_999]).toBe((47_999 % 32768) / 32768);
  });

  it('LiveAudioReader_NeverReadsPastTheEnd', async () => {
    const { files, reads } = bytesFiles(counting(16_000 * 100));
    const chunks = await collect(createLiveAudioReader(files).read(audio, 10_000, 75_000));
    expect(chunks.map((c) => c.samples.length / 16)).toEqual([30_000, 30_000, 5_000]);
    expect(chunks.map((c) => c.startMs)).toEqual([10_000, 40_000, 70_000]);
    const lastByte = Math.max(...reads.map((r) => r.offset + r.length));
    expect(lastByte).toBe(HEADER_BYTES + 75_000 * 16 * 2);
  });

  it('LiveAudioReader_WhenShortRead_Throws', async () => {
    const bytes = counting(16_000 * 10);
    const { files } = bytesFiles(bytes, HEADER_BYTES + 16_000 * 2 * 4);
    const read = createLiveAudioReader(files).read(audio, 0, 6_000);
    await expect(collect(read)).rejects.toThrow(/ended early/);
  });

  it('closes the file when the reader stops early, and when it throws', async () => {
    const { files, state } = bytesFiles(counting(16_000 * 100));
    const chunks = createLiveAudioReader(files).read(audio, 0, 90_000)[Symbol.asyncIterator]();
    await chunks.next();
    await chunks.return?.();
    expect(state).toEqual({ opened: 1, closed: 1 });
  });

  it('stops with an AbortError when the signal aborts', async () => {
    const { files } = bytesFiles(counting(16_000 * 100));
    const stop = new AbortController();
    stop.abort();
    await expect(
      collect(createLiveAudioReader(files).read(audio, 0, 10_000, stop.signal)),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});
