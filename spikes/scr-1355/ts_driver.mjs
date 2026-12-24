// Runs the app's own TypeScript for the port checks: node ts_driver.mjs <cutter|turns|join|after> <module.ts> <input> [gain-free]
import { readFileSync, writeSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';

// The app's imports carry no extension; node needs one.
registerHooks({
  resolve: (specifier, context, next) =>
    next(specifier.startsWith('.') && !/\.\w+$/.test(specifier) ? `${specifier}.ts` : specifier, context),
});
const [what, module, input] = process.argv.slice(2);
const app = await import(pathToFileURL(module).href);
const say = (value) => {
  const text = Buffer.from(JSON.stringify(value));
  for (let at = 0; at < text.length; ) at += writeSync(1, text, at);
};

if (what === 'after') {
  // {lines:[{segment,levelDb}]} -> {segments}: every line pushed in order, then flushed, as the transcriber does.
  const { lines } = JSON.parse(readFileSync(input, 'utf8'));
  const segments = [];
  const after = app.createAfterDecode((segment) => segments.push(segment));
  for (const line of lines) after.push(line);
  after.flush();
  say({ segments });
} else if (what === 'cutter') {
  const bytes = readFileSync(input);
  const samples = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
  const phrases = [];
  const segmenter = app.createPhraseSegmenter(0, (p) => phrases.push([p.startedAtMs, p.endedAtMs, p.samples.length]));
  // Odd sizes, so the carried-over part of a frame is used too.
  for (let at = 0, k = 0; at < samples.length; k++) {
    const size = [4096, 1000, 16001][k % 3];
    segmenter.push(samples.subarray(at, at + size));
    at += size;
  }
  segmenter.flush();
  say({ phrases, floor: segmenter.noiseFloor });
} else {
  const cases = JSON.parse(readFileSync(input, 'utf8'));
  if (what === 'turns')
    say(
      cases.map(({ phrase, turns }) => ({
        pieces: app.cutAtTurns(phrase, turns).map((p) => [p.startMs, p.endMs, app.speakerOf(p.startMs, p.endMs, turns)]),
        speaker: app.speakerOf(phrase.startMs, phrase.endMs, turns),
      })),
    );
  else
    say(
      cases.map(({ windows, options }) => {
        const joined = app.joinWindows(windows, options);
        return { ...joined, speakerOf: Object.fromEntries(joined.speakerOf) };
      }),
    );
}
