// Prints the app's voice measure (rules/voice.ts voiceSeconds) for each 16 kHz mono 16-bit wav in a JSON list of paths.
//   node --import ./loader.mjs nonspeech_voice.mjs <paths.json> <out.json>
import './loader.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
const { voiceSeconds } = await import('./rules/voice.ts');

function samples(path) {
  const b = readFileSync(path);
  let at = 12;
  while (at + 8 <= b.length) {
    const id = b.toString('ascii', at, at + 4);
    const size = b.readUInt32LE(at + 4);
    if (id === 'fmt ') {
      if (b.readUInt16LE(at + 8) !== 1 || b.readUInt16LE(at + 10) !== 1 || b.readUInt32LE(at + 12) !== 16000 || b.readUInt16LE(at + 22) !== 16) {
        throw new Error(`${path}: want 16 kHz mono 16-bit PCM`);
      }
    }
    if (id === 'data') {
      const n = Math.floor(Math.min(size, b.length - at - 8) / 2);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = b.readInt16LE(at + 8 + 2 * i) / 32768;
      return out;
    }
    at += 8 + size + (size % 2);
  }
  throw new Error(`${path}: no data chunk`);
}

const [listPath, outPath] = process.argv.slice(2);
const paths = JSON.parse(readFileSync(listPath, 'utf8'));
writeFileSync(outPath, JSON.stringify(paths.map((p) => voiceSeconds(samples(p)))));
