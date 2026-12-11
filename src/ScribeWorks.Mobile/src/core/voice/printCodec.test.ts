import { describe, expect, it } from 'vitest';
import { decodePrint, encodePrint } from './printCodec';

function base64Of(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

describe('printCodec', () => {
  it('round-trips a 192-float print as little-endian float32', () => {
    const print = Array.from({ length: 192 }, (_, i) => Math.fround(Math.sin(i) / 14));
    expect(decodePrint(encodePrint(print))).toEqual(print);
  });

  it('decodes a hand-made little-endian byte string', () => {
    const view = new DataView(new ArrayBuffer(8));
    view.setFloat32(0, 0.5, true);
    view.setFloat32(4, -2, true);
    expect(decodePrint(base64Of(new Uint8Array(view.buffer)))).toEqual([0.5, -2]);
  });

  it('throws on bad base64', () => {
    expect(() => decodePrint('not base64!!')).toThrow();
  });

  it('throws on a length that is not a multiple of 4', () => {
    expect(() => decodePrint(base64Of(new Uint8Array([1, 2, 3, 4, 5])))).toThrow();
  });
});
