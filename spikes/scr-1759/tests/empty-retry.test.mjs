// timeout 60 node --test tests/empty-retry.test.mjs   (run from spikes/scr-1759)
import '../loader.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { configure, createPiece } = await import('../rules/empty-retry.ts');
const appPiece = await import('../rules/app-piece.ts');

const RATE = 16000;
const PARAKEET = 'parakeet-tdt-0.6b-int8';
// `loud` seconds of loud noise and the rest quiet, so the app's voice measure counts the loud part.
function audio(seconds, loud) {
  const x = new Float32Array(seconds * RATE);
  let seed = 7;
  for (let i = 0; i < x.length; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    x[i] = (seed / 0x7fffffff - 0.5) * (i < loud * RATE ? 0.4 : 0.002);
  }
  return x;
}

// A fake engine that says `texts[n]` on its n-th call; its tokens sit 0.2 s and 1.3 s into what it was given.
async function run(texts, { modelId = PARAKEET, raw = audio(4, 2), options = { sideS: 0.5 }, stack = appPiece.createPiece() } = {}) {
  configure(options);
  const calls = [];
  const decode = async (samples) => {
    const text = texts[calls.length] ?? '';
    calls.push(samples.slice());
    if (text instanceof Error) throw text;
    return { text, language: 'en', ms: 5, tokens: text ? [text, text] : [], times: text ? [0.2, 1.3] : [], durations: text ? [0.1, 0.1] : [],
             decodedSamples: samples.length };
  };
  const piece = await createPiece(stack)({ raw, gained: raw, modelId, decode });
  return { piece, calls };
}

test('an empty result with voice is decoded a second time, once', async () => {
  const { piece, calls } = await run(['', 'we agreed on friday']);
  assert.equal(calls.length, 2);
  assert.equal(piece.text, 'we agreed on friday');
  assert.equal(piece.notes.emptyRetry, 'kept');
  const still = await run(['', '', 'a third try']);
  assert.equal(still.calls.length, 2);
  assert.equal(still.piece.text, '');
  assert.equal(still.piece.notes.emptyRetry, 'dropped');
});

test('one letter counts as empty', async () => {
  assert.equal((await run(['a.', 'we agreed'])).piece.text, 'we agreed');
});

test('a result with text is never decoded again', async () => {
  const { piece, calls } = await run(['ok', 'something else']);
  assert.equal(calls.length, 1);
  assert.equal(piece.text, 'ok');
  assert.equal(piece.notes.emptyRetry, undefined);
});

test('under 1 s of voice is never decoded again', async () => {
  assert.equal((await run(['', 'words'], { raw: audio(4, 0.8) })).calls.length, 1);
  assert.equal((await run(['', 'words'], { raw: audio(4, 1.2) })).calls.length, 2);
});

test('a second result that is only a label or a quiet silence phrase is dropped', async () => {
  const label = await run(['', '[static]']);
  assert.equal(label.piece.text, '');
  assert.equal(label.piece.notes.emptyRetry, 'dropped');
  const quiet = audio(4, 2).map((v) => v * 0.05); // the same voice, far below the app's quiet line
  assert.equal((await run(['', 'thank you.'], { raw: quiet })).piece.text, '');
  assert.equal((await run(['', 'thank you.'])).piece.text, 'thank you.'); // at speaking level the app keeps it
});

test('Whisper and the Thai model are never touched', async () => {
  for (const modelId of ['whisper-small', 'gigaspeech2-thai']) {
    let inner = 0;
    const next = async (input) => {
      inner++;
      return input.decode(input.gained);
    };
    const { piece } = await run(['', 'words'], { modelId, stack: next });
    assert.equal(inner, 1, modelId);
    assert.equal(piece.text, '');
    assert.equal(piece.notes, undefined);
  }
});

test('silence goes on both sides and the times move back by what went in front', async () => {
  const raw = audio(4, 2);
  const { piece, calls } = await run(['', 'we agreed'], { raw });
  assert.equal(calls[1].length, raw.length + RATE);
  assert.ok(calls[1].slice(0, RATE / 2).every((v) => v === 0));
  assert.ok(calls[1].slice(-RATE / 2).every((v) => v === 0));
  assert.deepEqual(calls[1].slice(RATE / 2, -RATE / 2), calls[0]);
  assert.deepEqual(piece.times.map((t) => Math.round(t * 100) / 100), [0, 0.8]); // 0.2 fell in the padding
  assert.equal(piece.decodedSamples, raw.length * 2 + RATE);
});

test('a rule that fills up to a length adds nothing to a piece that is long enough', async () => {
  const short = await run(['', 'we agreed'], { options: { minTotalS: 8 } });
  assert.equal(short.calls[1].length, 8 * RATE);
  const long = await run(['', 'we agreed'], { options: { minTotalS: 8 }, raw: audio(9, 3) });
  assert.equal(long.calls.length, 1);
  const both = await run(['', 'we agreed'], { options: { sideS: 2, minTotalS: 8 }, raw: audio(9, 3) });
  assert.equal(both.calls[1].length, 13 * RATE);
});

test('a failing second decode fails the piece, it does not return the empty first result', async () => {
  await assert.rejects(run(['', new Error('engine died')]), /engine died/);
});

test('options that add no silence are refused', () => {
  assert.throws(() => configure({}), /empty-retry/);
});
