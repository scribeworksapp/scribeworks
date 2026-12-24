// Share of reference speech that falls where the audio has voice, by the app's own voice measure (rules/voice.ts).
// node tests/voice_share.mjs <wav 16 kHz mono 16-bit> <rttm> <shift seconds>...   prints one share per shift
import '../loader.mjs';
import { readFileSync } from 'node:fs';
const { voiceBetween } = await import('../rules/voice.ts');
const [wavPath, rttmPath, ...shifts] = process.argv.slice(2);
const buf = readFileSync(wavPath);
let at = 12;
while (buf.toString('latin1', at, at + 4) !== 'data') at += 8 + buf.readUInt32LE(at + 4);
const n = Math.floor(buf.readUInt32LE(at + 4) / 2);
const samples = new Float32Array(n);
for (let i = 0; i < n; i++) samples[i] = buf.readInt16LE(at + 8 + 2 * i) / 32768;
const spans = readFileSync(rttmPath, 'utf8').split('\n').filter(Boolean).map((l) => { const p = l.split(/\s+/); return [+p[3], +p[3] + +p[4]]; });
const RATE = 16000, FRAME_S = 0.02, PIECE_S = 10; // the app judges voice inside a piece of at most 15 s, against that piece's own floor; so do we
const frames = Math.floor(n / 320);
// voiced[f] is 1 when the app's voice measure counts frame f of its 10 s piece as voice
const voiced = new Uint8Array(frames);
for (let f0 = 0; f0 < frames; f0 += PIECE_S / FRAME_S) {
  const f1 = Math.min(frames, f0 + PIECE_S / FRAME_S);
  const piece = samples.subarray(f0 * 320, f1 * 320);
  for (let f = f0; f < f1; f++) voiced[f] = voiceBetween(piece, (f - f0) * FRAME_S + 0.001, (f - f0 + 1) * FRAME_S - 0.001) > 0 ? 1 : 0;
}
// people[f] is how many annotated people speak in frame f; a person counts once per frame
const people = new Uint8Array(frames);
for (const [a, b] of spans) for (let f = Math.floor(a / FRAME_S); f < Math.min(frames, Math.ceil(b / FRAME_S)); f++) people[f]++;
// The share of reference speech (each person's speech counts) that falls on voiced frames, with the annotation moved by each shift.
const out = shifts.map((sh) => {
  const d = Math.round(+sh / FRAME_S);
  let hit = 0, all = 0;
  for (let f = 0; f < frames; f++) {
    const g = f - d; // annotation frame g is heard at frame f
    if (g < 0 || g >= frames) continue;
    all += people[g]; hit += people[g] * voiced[f];
  }
  return hit / all;
});
console.log(JSON.stringify(out));
