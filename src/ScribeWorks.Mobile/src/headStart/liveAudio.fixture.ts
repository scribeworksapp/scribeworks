import { open, rm } from 'node:fs/promises';
import type { LiveAudioFiles, LiveAudioHandle } from './liveAudioReader';

export const HEADER_BYTES = 44;

// Seeded noise: quiet room tone everywhere, loud noise inside the speech spans. Times in ms.
export function liveAudio(totalMs: number, speech: readonly [number, number][]): Uint8Array {
  const samples = Math.floor(totalMs * 16);
  const bytes = new Uint8Array(HEADER_BYTES + samples * 2);
  const view = new DataView(bytes.buffer);
  let seed = 12345;
  const noise = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };
  let span = 0;
  for (let i = 0; i < samples; i++) {
    const ms = i / 16;
    while (span < speech.length && speech[span]![1] <= ms) span++;
    const loud = span < speech.length && speech[span]![0] <= ms;
    view.setInt16(HEADER_BYTES + i * 2, Math.round(noise() * (loud ? 9000 : 60)), true);
  }
  return bytes;
}

// A growing file is a prefix of the final one: `ready` is how much of it exists.
export function bytesFiles(bytes: Uint8Array, ready = bytes.length) {
  const reads: { offset: number; length: number }[] = [];
  const state = { opened: 0, closed: 0 };
  const files: LiveAudioFiles = {
    async open() {
      state.opened++;
      return {
        async read(offset, length) {
          reads.push({ offset, length });
          return bytes.slice(offset, Math.min(offset + length, ready));
        },
        close: () => void state.closed++,
      };
    },
  };
  return { files, reads, state };
}

export async function realFile(
  path: string,
): Promise<LiveAudioFiles & { remove(): Promise<void> }> {
  return {
    async open(): Promise<LiveAudioHandle> {
      const handle = await open(path, 'r');
      return {
        async read(offset, length) {
          const buffer = new Uint8Array(length);
          const { bytesRead } = await handle.read(buffer, 0, length, offset);
          return buffer.subarray(0, bytesRead);
        },
        close: () => void handle.close(),
      };
    },
    remove: () => rm(path),
  };
}
