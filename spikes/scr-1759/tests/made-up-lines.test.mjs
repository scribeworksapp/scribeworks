// The made-up line rules (SCR-1756). Every test goes through the module's own createAfterDecode, as the runner does.
import '../loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const rule = await import('../rules/made-up-lines.ts');
const ON = { repeatLimit: 6, keep: 2, videoEndings: true };

function stored(text, levelDb = -20, options = ON) {
  rule.configure(options);
  const out = [];
  const after = rule.createAfterDecode((segment) => out.push(segment.text));
  after.push({ segment: { startMs: 0, endMs: 1000, text }, levelDb });
  after.flush();
  return out;
}

const times = (phrase, n, between = ' ') => Array(n).fill(phrase).join(between);

test('six repeats become the chosen number and five stay', () => {
  for (const keep of [1, 2]) {
    assert.deepEqual(stored(`${times('I think', 6, ', ')}.`, -20, { ...ON, keep }), [`${times('I think', keep, ', ')}.`]);
  }
  assert.deepEqual(stored(`${times('I think', 5, ', ')}.`), [`${times('I think', 5, ', ')}.`]);
  // With words after them, so a line that is long enough for six copies still keeps five.
  const five = `${times('I think', 5, ', ')}, and that is all we have for today.`;
  assert.deepEqual(stored(five), [five]);
});

test('the higher limits leave six repeats alone', () => {
  assert.deepEqual(stored(times('okay', 7), -20, { ...ON, repeatLimit: 8 }), [times('okay', 7)]);
  assert.deepEqual(stored(times('okay', 8), -20, { ...ON, repeatLimit: 8 }), [times('okay', 2)]);
  assert.deepEqual(stored(times('okay', 9), -20, { ...ON, repeatLimit: 10 }), [times('okay', 9)]);
});

test('a repeat inside a longer sentence keeps the sentence', () => {
  assert.deepEqual(stored(`So we said ${times('the', 9)} plan is fine.`), ['So we said the the plan is fine.']);
  assert.deepEqual(stored(`A ${times('yes', 6, ', ')}. Then ${times('go on', 7)} and stop.`), ['A yes, yes. Then go on go on and stop.']);
});

test('no, no, no stays', () => {
  assert.deepEqual(stored('No, no, no.'), ['No, no, no.']);
});

test('a loud thank you stays and a quiet one goes', () => {
  assert.deepEqual(stored('Thank you.', -20), ['Thank you.']);
  assert.deepEqual(stored('Thank you.', -40), []);
});

test('a line with no level is never dropped as a quiet polite phrase', () => {
  for (const text of ['Thank you.', 'Bye.', 'Thank you. Thank you. Thank you. Thank you. Thank you. Thank you.']) {
    assert.equal(stored(text, null).length, 1, text);
  }
});

test('a video ending goes at any level', () => {
  for (const level of [-5, -60, null]) {
    assert.deepEqual(stored('Thanks for watching!', level), []);
    assert.deepEqual(stored(' Thank you for watching.', level), []);
  }
  assert.deepEqual(stored(times('Thank you for watching.', 8), -10), []);
});

test('thanks for watching the kids stays', () => {
  assert.deepEqual(stored('Thanks for watching the kids.'), ['Thanks for watching the kids.']);
  assert.deepEqual(stored('OK, thanks for watching.'), ['OK, thanks for watching.']);
});

test('a repeat in Thai, which has no spaces, is found', () => {
  assert.deepEqual(stored(times('ครับผม', 7, '')), [times('ครับผม', 2, '')]);
  assert.deepEqual(stored(`แล้ว${times('ไม่', 9, '')}ได้`, -20, { ...ON, keep: 1 }), ['แล้วไม่ได้']);
  assert.deepEqual(stored(times('ครับผม', 5, '')), [times('ครับผม', 5, '')]);
});

test('a drawn-out Thai letter and a long number are not repeats', () => {
  assert.deepEqual(stored('มากกกกกกกกก'), ['มากกกกกกกกก']);
  assert.deepEqual(stored('1,000,000,000,000,000,000'), ['1,000,000,000,000,000,000']);
  assert.deepEqual(stored('555555555555'), ['555555555555']);
});

test('with the rules off nothing changes, not even a video ending', () => {
  const off = { repeatLimit: null, videoEndings: false };
  for (const text of [times('okay', 20), 'Thanks for watching!']) assert.deepEqual(stored(text, -20, off), [text]);
});

test('a bad option is refused', () => {
  for (const bad of [{ keep: 0 }, { repeatLimit: 1, keep: 2 }, { limit: 6 }, { videoEndings: 'yes' }]) {
    assert.throws(() => rule.configure(bad));
  }
});
