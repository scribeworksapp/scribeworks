// A mono 16-bit PCM WAV file around Float32 samples in -1..1. WAV is the one format every speech host on OpenRouter is
// documented to take, and the phone already holds the audio as 16 kHz mono samples.
export function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const dataBytes = samples.length * 2;
  const out = new Uint8Array(44 + dataBytes);
  const view = new DataView(out.buffer);
  const text = (at: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(at + i, value.charCodeAt(i));
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // bytes per second
  view.setUint16(32, 2, true); // bytes per frame
  view.setUint16(34, 16, true); // bits per sample
  text(36, 'data');
  view.setUint32(40, dataBytes, true);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]!));
    view.setInt16(44 + i * 2, Math.round(clamped * (clamped < 0 ? 0x8000 : 0x7fff)), true);
  }
  return out;
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

// Standard base64 with padding. Written out because the JS engine on the phone has no Buffer.
export function toBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  // Joined in blocks so a 500 KB phrase doesn't build one string a character at a time.
  for (let block = 0; block < bytes.length; block += 3 * 4096) {
    let chunk = '';
    const end = Math.min(bytes.length, block + 3 * 4096);
    for (let i = block; i < end; i += 3) {
      const a = bytes[i]!;
      const b = i + 1 < end ? bytes[i + 1]! : 0;
      const c = i + 2 < end ? bytes[i + 2]! : 0;
      chunk +=
        ALPHABET[a >> 2]! +
        ALPHABET[((a & 3) << 4) | (b >> 4)]! +
        (i + 1 < end ? ALPHABET[((b & 15) << 2) | (c >> 6)]! : '=') +
        (i + 2 < end ? ALPHABET[c & 63]! : '=');
    }
    parts.push(chunk);
  }
  return parts.join('');
}
