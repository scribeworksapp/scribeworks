// Synthetic 16 kHz PCM for the specs. Noise comes from a small seeded generator so runs are repeatable.
export function tone(ms: number, amplitude = 0.2): Float32Array {
  const out = new Float32Array((ms * 16000) / 1000);
  for (let i = 0; i < out.length; i++)
    out[i] = amplitude * Math.sin((2 * Math.PI * 220 * i) / 16000);
  return out;
}

// Speech-like: a 220 Hz carrier under a syllable envelope (2.5 Hz, dipping to 10% between syllables). A plain tone is
// steady and so, rightly, looks like noise to the floor tracker.
export function speech(ms: number, amplitude = 0.2): Float32Array {
  const out = new Float32Array((ms * 16000) / 1000);
  for (let i = 0; i < out.length; i++) {
    const envelope = 0.1 + 0.9 * Math.abs(Math.sin((Math.PI * 2.5 * i) / 16000));
    out[i] = amplitude * envelope * Math.sin((2 * Math.PI * 220 * i) / 16000);
  }
  return out;
}

// Sustained, low-modulation voice: the level swings `rippleDb` peak to peak at 3 Hz and never drops to the floor. The
// 200 Hz carrier fits whole cycles in a 20 ms frame, so frame levels follow the envelope.
export function voice(ms: number, amplitude = 0.2, rippleDb = 3): Float32Array {
  const out = new Float32Array((ms * 16000) / 1000);
  const low = 10 ** (-rippleDb / 20);
  for (let i = 0; i < out.length; i++) {
    const envelope = low + ((1 - low) * (1 + Math.sin((2 * Math.PI * 3 * i) / 16000))) / 2;
    out[i] = amplitude * envelope * Math.sin((2 * Math.PI * 200 * i) / 16000);
  }
  return out;
}

export function hiss(ms: number, amplitude: number, seed = 1): Float32Array {
  const out = new Float32Array((ms * 16000) / 1000);
  let state = seed;
  for (let i = 0; i < out.length; i++) {
    state = (state * 1664525 + 1013904223) >>> 0;
    out[i] = amplitude * ((state / 0xffffffff) * 2 - 1);
  }
  return out;
}

export function concat(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

export function overlay(a: Float32Array, b: Float32Array): Float32Array {
  const out = Float32Array.from(a);
  for (let i = 0; i < b.length && i < out.length; i++) out[i]! += b[i]!;
  return out;
}
