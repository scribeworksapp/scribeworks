// timeout 60 node --test tests/seams.test.mjs   (run from spikes/scr-1759)
import '../loader.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const appJoin = await import('../rules/app-join.ts');
const appPiece = await import('../rules/app-piece.ts');
const appLines = await import('../rules/app-lines.ts');
const voice = await import('../rules/voice.ts');
const retry = await import('../../../src/ScribeWorks.Mobile/src/speech/thinRetry.ts');
const appJoinDirect = await import('../../../src/ScribeWorks.Mobile/src/core/speakers/speakerJoin.ts');
const appAfterDirect = await import('../../../src/ScribeWorks.Mobile/src/transcribe/afterDecode.ts');

const RATE = 16000;
// A made-up piece: `loud` seconds of loud noise and the rest quiet, so the app's voice measure counts the loud part.
function piece(seconds, loud) {
  const x = new Float32Array(seconds * RATE);
  let seed = 7;
  for (let i = 0; i < x.length; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const noise = seed / 0x7fffffff - 0.5;
    x[i] = noise * (i < loud * RATE ? 0.4 : 0.002);
  }
  return x;
}

// A made-up piece whose frames have every level from quiet to loud, so the 10 dB margin of the voice measure matters.
function graded(seconds, seed) {
  const x = new Float32Array(seconds * RATE);
  for (let f = 0; f * 320 < x.length; f++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const gain = 0.002 * 200 ** (seed / 0x7fffffff);
    for (let i = f * 320; i < Math.min(x.length, (f + 1) * 320); i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      x[i] = (seed / 0x7fffffff - 0.5) * gain;
    }
  }
  return x;
}

// A fake engine. `script(samples)` says what it hears; every call is recorded.
// `options.sent(samples, n)`: what it says it sent to the engine (default: the samples given).
// `options.language(n)`: the language it reports. `options.stray(n)`: tokens it returns even when it heard nothing.
function engine(script, options = {}) {
  const calls = [];
  const decode = async (samples) => {
    const n = calls.length;
    const heard = script(samples, n);
    calls.push(samples.length);
    const words = heard.split(' ').filter(Boolean);
    const stray = heard === '' ? (options.stray?.(n) ?? []) : [];
    return {
      text: heard, language: options.language?.(n) ?? 'en', ms: 5,
      tokens: [...words.map((w) => ` ${w}`), ...stray], times: [...words.map((_, k) => k * 0.25), ...stray.map(() => 0)],
      durations: [...words.map(() => 0.2), ...stray.map(() => 0.1)],
      decodedSamples: options.sent?.(samples, n) ?? samples.length,
    };
  };
  return { decode, calls };
}
const plain = (decode) => async (samples) => {
  const { text, language, ms } = await decode(samples);
  return { text, language, ms };
};

const cases = {
  parakeet: { modelId: 'parakeet-tdt-0.6b-int8', raw: piece(4, 3), script: () => 'one' },
  'whisper, no retry': { modelId: 'whisper-small', raw: piece(4, 3), script: () => 'a b c d e f g' },
  'whisper, retry kept': {
    modelId: 'whisper-small', raw: piece(6, 5),
    script: (s, n) => (n === 0 ? 'one' : `part${n} x${n} y${n}`),
  },
  'whisper, retry rejected (not fuller)': {
    modelId: 'whisper-small', raw: piece(6, 5), script: (s, n) => (n === 0 ? 'one two' : n === 1 ? 'three' : ''),
  },
  'whisper, retry rejected (a label)': {
    modelId: 'whisper-small', raw: piece(6, 5), script: (s, n) => (n === 0 ? 'one' : '[blank_audio] [blank_audio]'),
  },
};

for (const [name, c] of Object.entries(cases)) {
  test(`app-piece gives the same text as decodeWithRetry: ${name}`, async () => {
    const direct = engine(c.script);
    const want = await retry.decodeWithRetry(plain(direct.decode), c.raw, c.raw, c.modelId);
    const mine = engine(c.script);
    const got = await appPiece.createPiece()({ raw: c.raw, gained: c.raw, modelId: c.modelId, decode: mine.decode });
    assert.equal(got.text, want.text);
    assert.equal(got.language, want.language);
    assert.equal(got.ms, want.ms);
    assert.deepEqual(mine.calls, direct.calls);
    assert.equal(got.decodedSamples, mine.calls.reduce((a, b) => a + b, 0));
  });
}

test('app-piece: the retry really happens where the test says it does', async () => {
  // Guards the cases above: without this a test that never retries would pass for "retry kept".
  const kept = engine(cases['whisper, retry kept'].script);
  const c = cases['whisper, retry kept'];
  const got = await appPiece.createPiece()({ raw: c.raw, gained: c.raw, modelId: c.modelId, decode: kept.decode });
  assert.equal(kept.calls.length, 4);
  assert.equal(got.notes.retryKept, true);
  const rej = cases['whisper, retry rejected (not fuller)'];
  const e = engine(rej.script);
  const r = await appPiece.createPiece()({ raw: rej.raw, gained: rej.raw, modelId: rej.modelId, decode: e.decode });
  assert.equal(e.calls.length, 4);
  assert.equal(r.notes.retryKept, false);
  const none = cases['whisper, no retry'];
  const n = engine(none.script);
  await appPiece.createPiece()({ raw: none.raw, gained: none.raw, modelId: none.modelId, decode: n.decode });
  assert.equal(n.calls.length, 1);
});

test('app-piece: the first decode keeps its tokens and times when the retry is not kept', async () => {
  const c = cases['whisper, retry rejected (not fuller)'];
  const e = engine(c.script);
  const got = await appPiece.createPiece()({ raw: c.raw, gained: c.raw, modelId: c.modelId, decode: e.decode });
  assert.deepEqual(got.tokens, [' one', ' two']);
  assert.deepEqual(got.times, [0, 0.25]);
});

test('app-piece: kept parts are joined with their times moved by each part start', async () => {
  const c = cases['whisper, retry kept'];
  const e = engine(c.script);
  const got = await appPiece.createPiece()({ raw: c.raw, gained: c.raw, modelId: c.modelId, decode: e.decode });
  const [, p1, p2, p3] = e.calls;
  assert.deepEqual(got.tokens, [' part1', ' x1', ' y1', ' part2', ' x2', ' y2', ' part3', ' x3', ' y3']);
  const s2 = p1 / RATE;
  const s3 = (p1 + p2) / RATE;
  assert.deepEqual(got.times, [0, 0.25, 0.5, s2, s2 + 0.25, s2 + 0.5, s3, s3 + 0.25, s3 + 0.5]);
  assert.equal(p1 + p2 + p3, c.raw.length);
  assert.equal(got.decodedSamples, c.raw.length * 2);
  assert.equal(got.text, 'part1 x1 y1 part2 x2 y2 part3 x3 y3');
});

test('decodedSamples adds up what each decode reports, not the samples given', async () => {
  const c = cases['whisper, retry kept'];
  // The engine decodes again with added silence on the first call and says so: 3 times the samples it was given.
  const e = engine(c.script, { sent: (samples, n) => (n === 0 ? samples.length * 3 : samples.length) });
  const got = await appPiece.createPiece()({ raw: c.raw, gained: c.raw, modelId: c.modelId, decode: e.decode });
  assert.equal(e.calls.reduce((a, b) => a + b, 0), c.raw.length * 2);
  assert.equal(got.decodedSamples, c.raw.length * 3 + c.raw.length);
  const p = cases.parakeet;
  const one = engine(p.script, { sent: (samples) => samples.length + 4000 });
  const got1 = await appPiece.createPiece()({ raw: p.raw, gained: p.raw, modelId: p.modelId, decode: one.decode });
  assert.equal(got1.decodedSamples, p.raw.length + 4000);
});

test('a retry part with no text adds no tokens but still moves the start of the next part', async () => {
  const c = cases['whisper, retry kept'];
  const e = engine((s, n) => (n === 0 ? 'one' : n === 1 ? 'a b c' : n === 2 ? '' : 'd e f'), { stray: () => ['stray'] });
  const got = await appPiece.createPiece()({ raw: c.raw, gained: c.raw, modelId: c.modelId, decode: e.decode });
  const [, p1, p2] = e.calls;
  assert.equal(got.text, 'a b c d e f');
  assert.deepEqual(got.tokens, [' a', ' b', ' c', ' d', ' e', ' f']);
  const s3 = (p1 + p2) / RATE;
  assert.deepEqual(got.times, [0, 0.25, 0.5, s3, s3 + 0.25, s3 + 0.5]);
  assert.equal(got.durations.length, 6);
});

test('a kept retry keeps the language the app gives it (the first decode\'s)', async () => {
  const c = cases['whisper, retry kept'];
  const e = engine(c.script, { language: (n) => (n === 0 ? 'en' : 'th') });
  const got = await appPiece.createPiece()({ raw: c.raw, gained: c.raw, modelId: c.modelId, decode: e.decode });
  assert.equal(got.notes.retryKept, true);
  assert.equal(got.language, 'en');
  const want = await retry.decodeWithRetry(plain(engine(c.script, { language: (n) => (n === 0 ? 'en' : 'th') }).decode), c.raw, c.raw, c.modelId);
  assert.equal(got.language, want.language);
});

test('createPiece rejects when decode rejects', async () => {
  const failing = async () => {
    throw new Error('engine down');
  };
  const raw = piece(4, 3);
  for (const modelId of ['parakeet-tdt-0.6b-int8', 'whisper-small']) {
    await assert.rejects(appPiece.createPiece()({ raw, gained: raw, modelId, decode: failing }), /engine down/);
  }
  // A failure in a retry part is a failure too, not an empty piece.
  const c = cases['whisper, retry kept'];
  const second = engine(c.script);
  const late = async (samples) => {
    if (second.calls.length === 2) throw new Error('part failed');
    return second.decode(samples);
  };
  await assert.rejects(appPiece.createPiece()({ raw: c.raw, gained: c.raw, modelId: c.modelId, decode: late }), /part failed/);
});

test('voice.ts picks the same thin pieces as decodeWithRetry', async () => {
  let thinSeen = 0, fullSeen = 0, seed = 11;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let k = 0; k < 120; k++) {
    const seconds = 2 + Math.floor(rnd() * 6);
    const raw = k % 2 ? piece(seconds, rnd() * seconds) : graded(seconds, k + 1);
    const v = voice.voiceSeconds(raw);
    for (const words of [Math.max(0, Math.floor(v) - 1), Math.floor(v), Math.ceil(v), Math.ceil(v) + 1]) {
      const e = engine((s, n) => (n === 0 ? Array(words).fill('w').join(' ') : 'p q r s t u v w x y z'));
      await retry.decodeWithRetry(plain(e.decode), raw, raw, 'whisper-small');
      const retried = e.calls.length > 1;
      assert.equal(retried, v >= 2 && words < v, `seconds ${seconds} voice ${v} words ${words}`);
      retried ? thinSeen++ : fullSeen++;
    }
  }
  assert.ok(thinSeen > 20 && fullSeen > 20, `thin ${thinSeen}, not thin ${fullSeen}`);
});

test('voice.ts: voiceBetween over the whole piece is voiceSeconds, and the parts add up', () => {
  const raw = piece(6, 3.5);
  const all = voice.voiceSeconds(raw);
  assert.ok(Math.abs(voice.voiceBetween(raw, 0, 6) - all) < 1e-9);
  const sum = voice.voiceBetween(raw, 0, 2) + voice.voiceBetween(raw, 2, 4) + voice.voiceBetween(raw, 4, 6);
  assert.ok(Math.abs(sum - all) < 1e-9);
  assert.ok(voice.voiceBetween(raw, 0, 3) > 2.9 && voice.voiceBetween(raw, 4, 6) < 0.1);
});

const golden = JSON.parse(readFileSync(here('../../../src/contracts/speakers/join-golden.json'), 'utf8')).cases;

test('app-join equals the app on every golden case', () => {
  assert.equal(golden.length, 13);
  for (const c of golden) {
    const got = appJoin.joinWindows(c.windows, c.options);
    const direct = appJoinDirect.joinWindows(c.windows, c.options);
    assert.deepEqual({ ...got, speakerOf: Object.fromEntries(got.speakerOf) }, { ...direct, speakerOf: Object.fromEntries(direct.speakerOf) }, c.name);
    assert.equal(got.count, c.expected.count, c.name);
    assert.deepEqual(Object.fromEntries(got.speakerOf), c.expected.speakerOf, c.name);
    assert.deepEqual(got.turns, c.expected.turns, c.name);
  }
});

test('app-lines is the app createAfterDecode: noise dropped, the rest delivered', () => {
  const run = (make) => {
    const out = [];
    const after = make((s) => out.push(s));
    after.push({ segment: { startMs: 0, endMs: 1000, text: '[BLANK_AUDIO]' }, levelDb: -20 });
    after.push({ segment: { startMs: 1000, endMs: 2000, text: 'real words here' }, levelDb: -20 });
    after.flush();
    return out;
  };
  const mine = run(appLines.createAfterDecode);
  assert.deepEqual(mine, run(appAfterDirect.createAfterDecode));
  assert.equal(mine.length, 1);
  assert.equal(mine[0].text, 'real words here');
});
