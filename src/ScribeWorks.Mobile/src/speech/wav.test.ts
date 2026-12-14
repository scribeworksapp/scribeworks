import { describe, expect, it } from 'vitest';
import { encodeWav, toBase64 } from './wav';

describe('encodeWav', () => {
  it('writes a mono 16-bit PCM header around the samples', () => {
    const wav = encodeWav(new Float32Array([0, 0.5, -0.5, 1, -1]), 16000);
    const view = new DataView(wav.buffer);
    const text = (at: number) => String.fromCharCode(...wav.slice(at, at + 4));
    expect(text(0)).toBe('RIFF');
    expect(text(8)).toBe('WAVE');
    expect(text(12)).toBe('fmt ');
    expect(text(36)).toBe('data');
    expect(wav.length).toBe(44 + 5 * 2);
    expect(view.getUint32(4, true)).toBe(36 + 10);
    expect(view.getUint16(20, true)).toBe(1); // PCM
    expect(view.getUint16(22, true)).toBe(1); // mono
    expect(view.getUint32(24, true)).toBe(16000);
    expect(view.getUint32(28, true)).toBe(32000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(10);
  });

  it('scales to 16 bits and clamps what is out of range', () => {
    const wav = encodeWav(new Float32Array([0.5, -0.5, 1, -1, 3, -3]), 16000);
    const view = new DataView(wav.buffer);
    const sample = (i: number) => view.getInt16(44 + i * 2, true);
    expect(sample(0)).toBe(16384);
    expect(sample(1)).toBe(-16384);
    expect(sample(2)).toBe(32767);
    expect(sample(3)).toBe(-32768);
    expect(sample(4)).toBe(32767);
    expect(sample(5)).toBe(-32768);
  });

  it('makes a header-only file for no samples', () => {
    expect(encodeWav(new Float32Array(0), 16000).length).toBe(44);
  });
});

describe('toBase64', () => {
  it('matches Buffer for every padding length and for bytes over 255 blocks', () => {
    for (const length of [0, 1, 2, 3, 4, 5, 100, 12288, 12289, 12290, 50001]) {
      const bytes = Uint8Array.from({ length }, (_, i) => (i * 37 + 11) % 256);
      expect(toBase64(bytes)).toBe(Buffer.from(bytes).toString('base64'));
    }
  });
});
