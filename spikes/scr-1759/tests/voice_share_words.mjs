// Share of reference words that fall where the audio has voice, by the app's own voice measure (rules/voice.ts).
// node tests/voice_share_words.mjs <wav 16 kHz mono 16-bit> <reference json> <shift seconds>...   prints one share per shift
import '../loader.mjs';
import { readFileSync } from 'node:fs';
const { voiceBetween } = await import('../rules/voice.ts');
const [wavPath, refPath, ...shifts] = process.argv.slice(2);
const buf = readFileSync(wavPath);
let at = 12;
while (buf.toString('latin1', at, at + 4) !== 'data') at += 8 + buf.readUInt32LE(at + 4);
const n = Math.floor(buf.readUInt32LE(at + 4) / 2);
const samples = new Float32Array(n);
for (let i = 0; i < n; i++) samples[i] = buf.readInt16LE(at + 8 + 2 * i) / 32768;
const words = JSON.parse(readFileSync(refPath, 'utf8')).map((w) => [w.start, w.end]);
const FRAME_S = 0.02, PIECE_S = 10; // the app judges voice inside a piece of at most 15 s, against that piece's own floor; so do we
const frames = Math.floor(n / 320);
const voiced = new Uint8Array(frames);
for (let f0 = 0; f0 < frames; f0 += PIECE_S / FRAME_S) {
  const f1 = Math.min(frames, f0 + PIECE_S / FRAME_S);
  const piece = samples.subarray(f0 * 320, f1 * 320);
  for (let f = f0; f < f1; f++) voiced[f] = voiceBetween(piece, (f - f0) * FRAME_S + 0.001, (f - f0 + 1) * FRAME_S - 0.001) > 0 ? 1 : 0;
}
// A word counts as on voice when at least one frame it covers is voiced; the annotation is moved by each shift.
const out = shifts.map((sh) => {
  let hit = 0;
  for (const [a, b] of words) {
    const f0 = Math.max(0, Math.floor((a + +sh) / FRAME_S)), f1 = Math.min(frames, Math.max(f0 + 1, Math.ceil((b + +sh) / FRAME_S)));
    for (let f = f0; f < f1; f++) if (voiced[f]) { hit++; break; }
  }
  return hit / words.length;
});
console.log(JSON.stringify(out));
