// timeout 60 node --test tests/gap-fill.test.mjs   (run from spikes/scr-1759)
import '../loader.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';

const gap = await import('../rules/gap-fill.ts');
gap.configure({ gapS: 0.5, padS: 1.5 });

const RATE = 16000;
const PARAKEET = 'parakeet-tdt-0.6b-int8';

// A made-up piece of `seconds`: quiet noise, loud in each [from, to] of `loud`, so the voice measure counts those.
function sound(seconds, loud) {
  const x = new Float32Array(seconds * RATE);
  let seed = 7;
  for (let i = 0; i < x.length; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    x[i] = (seed / 0x7fffffff - 0.5) * (loud.some(([a, b]) => i >= a * RATE && i < b * RATE) ? 0.4 : 0.002);
  }
  return x;
}

// words: [token, time]; each word is 0.2 s long.
function decoded(text, words) {
  return { text, language: 'en', ms: 5, tokens: words.map(([w]) => ` ${w}`), times: words.map(([, t]) => t),
    durations: words.map(() => 0.2), decodedSamples: 100 };
}

// "We ship on Friday." with a voiced gap of 1.8 s after "ship"; the rest of the piece is quiet.
const PIECE = () => decoded('We ship on Friday.', [['We', 0.0], ['ship', 0.2], ['on', 2.2], ['Friday.', 2.4]]);
const AUDIO = sound(3, [[0.6, 2.0]]);

async function run(again, { piece = PIECE(), raw = AUDIO, modelId = PARAKEET } = {}) {
  const calls = [];
  const decoder = gap.createPiece(async () => piece);
  const out = await decoder({ raw, gained: raw, modelId, decode: async (samples) => {
    calls.push(samples.length);
    return { ...decoded(again, []), decodedSamples: samples.length };
  } });
  return { out, calls };
}

test('a word heard in the gap goes in at the right place, and the words there stay as they were', async () => {
  const { out, calls } = await run('we ship the build on friday');
  assert.equal(out.text, 'We ship the build on Friday.');
  assert.equal(calls.length, 1);
  assert.equal(out.decodedSamples, 100 + calls[0]);
  assert.equal(out.notes.filled, 1);
  assert.equal(out.notes.addedWords, 2);
});

test('the gap is decoded again with the padding on each side, inside the piece', async () => {
  const raw = sound(10, [[4.3, 5.7]]);
  const piece = decoded('a b c d', [['a', 3.8], ['b', 4.0], ['c', 6.0], ['d', 6.2]]);
  gap.configure({ padS: 0.5 });
  try {
    const { calls } = await run('', { piece, raw });
    assert.deepEqual(calls, [Math.trunc(6.5 * RATE) - Math.trunc((4.2 - 0.5) * RATE)]);
  } finally {
    gap.configure({ padS: 1.5 });
  }
});

test('words outside the gap do not go in', async () => {
  const { out, calls } = await run('so we ship on friday then');
  assert.equal(calls.length, 1); // the collector works: the gap was decoded
  assert.equal(out.text, 'We ship on Friday.');
  assert.equal(out.notes.filled, 0);
});

test('existing words are never changed or removed, whatever the second decode says', async () => {
  const { out } = await run('they sheep quickly now on monday');
  assert.equal(out.text, 'We ship on Friday.');
  const other = await run('we sheep on friday');
  assert.equal(other.out.text, 'We ship on Friday.');
});

test('new words are not put in when the word next to the gap is heard differently', async () => {
  // Heard "in" where the text has "on": the aligner calls "the build in" a replacement of "on", not an insertion.
  const { out, calls } = await run('we ship the build in friday');
  assert.equal(calls.length, 1);
  assert.equal(out.text, 'We ship on Friday.');
  assert.equal(out.notes.filled, 0);
});

test('the gap is decoded from the gained sound, not the raw one', async () => {
  const gained = AUDIO.map((v) => v * 2);
  let given;
  const decoder = gap.createPiece(async () => PIECE());
  await decoder({ raw: AUDIO, gained, modelId: PARAKEET, decode: async (samples) => {
    given = samples;
    return { ...decoded('', []), decodedSamples: samples.length };
  } });
  // The gap is 0.4 to 2.2 s and the padding reaches both ends of the piece.
  assert.equal(given.length, gained.length);
  // Not deepEqual: printing two long arrays that differ takes minutes.
  assert.ok(given.every((v, i) => v === gained[i]), 'the samples given are not the gained ones');
});

test('a label is dropped', async () => {
  const { out, calls } = await run('[we ship static on friday]');
  assert.equal(calls.length, 1);
  assert.equal(out.text, 'We ship on Friday.');
  assert.equal(out.notes.droppedNoise, 1);
});

test('a silence phrase is dropped, and the same words inside a sentence are not', async () => {
  // The same gap, at the end of a piece, so a lone "thank you" would be put in if nothing dropped it.
  const raw = sound(3, [[0.6, 2.8]]);
  const piece = () => decoded('We ship', [['We', 0.0], ['ship', 0.2]]);
  const silence = await run('Thank you.', { piece: piece(), raw });
  assert.equal(silence.out.text, 'We ship');
  assert.equal(silence.out.notes.droppedNoise, 1);
  const sentence = await run('we ship thank you', { piece: piece(), raw });
  assert.equal(sentence.out.text, 'We ship thank you');
});

test('more than 4 words a second plus 1 are dropped, and one fewer are kept', async () => {
  const fits = 'one two three four five six seven eight'; // the gap is 1.8 s: 8.2 words at most
  assert.equal((await run(`we ship ${fits} on friday`)).out.notes.addedWords, 8);
  const { out } = await run(`we ship ${fits} nine on friday`);
  assert.equal(out.text, 'We ship on Friday.');
  assert.equal(out.notes.droppedRate, 1);
});

test('a gap without voice is not decoded, and the same gap with voice is', async () => {
  assert.equal((await run('we ship it on friday', { raw: sound(3, [[0, 0.3]]) })).calls.length, 0);
  assert.equal((await run('we ship it on friday')).calls.length, 1);
});

test('the start and the end of a piece are gaps too', async () => {
  const piece = () => decoded('ship', [['ship', 1.4]]);
  const raw = sound(3, [[0.0, 1.3], [1.7, 3.0]]);
  const calls = [];
  const decoder = gap.createPiece(async () => piece());
  const answers = ['we ship', 'ship it'];
  const out = await decoder({ raw, gained: raw, modelId: PARAKEET, decode: async (s) => {
    calls.push(s.length);
    return { ...decoded(answers[calls.length - 1], []), decodedSamples: s.length };
  } });
  assert.equal(out.text, 'we ship it');
});

test('an empty piece passes through untouched', async () => {
  const piece = decoded('', []);
  const { out, calls } = await run('something', { piece });
  assert.equal(out, piece);
  assert.equal(calls.length, 0);
});

test('Whisper and the Thai model pass through, even with no times', async () => {
  for (const modelId of ['whisper-small', 'gigaspeech2-thai']) {
    const piece = { ...PIECE(), times: [], durations: [] };
    const { out, calls } = await run('we ship it on friday', { piece, modelId });
    assert.equal(out, piece);
    assert.equal(calls.length, 0);
  }
});

test('tokens and times of different lengths fail', async () => {
  await assert.rejects(run('x', { piece: { ...PIECE(), times: [0] } }), /4 tokens, 1 times/);
  await assert.rejects(run('x', { piece: { ...PIECE(), durations: [0.1] } }), /1 durations/);
});

test('the added ranges, taken out again, give back the first text', async () => {
  const { out } = await run('we ship the build on friday');
  let text = out.text;
  for (const span of out.notes.added.split(',').reverse()) {
    const [at, length] = span.split('+').map(Number);
    text = text.slice(0, at) + text.slice(at + length);
  }
  assert.equal(text, PIECE().text);
});

test("the words are lined up as Python's difflib does it", () => {
  let seed = 11;
  const word = () => 'abcd'[(seed = (seed * 1103515245 + 12345) & 0x7fffffff) % 4];
  const cases = Array.from({ length: 400 }, (_, n) => [Array.from({ length: n % 13 }, word), Array.from({ length: (n * 7) % 17 }, word)]);
  const python = execFileSync('python3', ['-c', 'import difflib,json,sys\nprint(json.dumps([difflib.SequenceMatcher(None,a,b,autojunk=False).get_opcodes() for a,b in json.load(sys.stdin)]))'],
    { input: JSON.stringify(cases) });
  assert.deepEqual(cases.map(([a, b]) => gap.opcodes(a, b)), JSON.parse(python));
});
