// SCR-1817 contract C3.
import { expect, it as test } from 'vitest';
import { splitPiece, type SplitLine, type TimedPiece } from './splitLines';

// Speaker 1 to 5 s, speaker 2 from 5 s: the cut falls at 5000 ms.
const TWO = [
  { startMs: 0, endMs: 5000, speaker: 1 },
  { startMs: 5000, endMs: 10000, speaker: 2 },
];
const piece = (tokens: string[], times: number[], more: Partial<TimedPiece> = {}): TimedPiece => ({
  startMs: 0,
  endMs: 10000,
  text: tokens.join('').replaceAll('▁', ' ').trim(),
  tokens,
  times,
  ...more,
});
const said = (lines: SplitLine[]) => lines.map((l) => [l.text, l.speaker]);
const bare = (text: string) => text.replace(/\s/g, '');

test('a piece with one speaker comes back unchanged', () => {
  const one = piece([' Hello', ' there'], [1, 7], { text: ' Hello there ' });
  const got = splitPiece(one, [{ startMs: 0, endMs: 10000, speaker: 3 }]);
  expect(got).toEqual({
    lines: [{ startMs: 0, endMs: 10000, text: ' Hello there ', speaker: 3 }],
    unsplit: null,
  });
});

test('two speakers give two lines, each word with the speaker at its first token', () => {
  const got = splitPiece(piece([' one', ' two', ' three', ' four'], [1, 4.9, 5.1, 8]), TWO);
  expect(got.lines).toEqual([
    { startMs: 0, endMs: 5000, text: 'one two', speaker: 1 },
    { startMs: 5000, endMs: 10000, text: 'three four', speaker: 2 },
  ]);
});

test('token times are seconds from the start of the piece, turns are milliseconds', () => {
  const later = piece([' one', ' two'], [1, 3], { startMs: 3000, endMs: 10000 });
  expect(said(splitPiece(later, TWO).lines)).toEqual([
    ['one', 1],
    ['two', 2],
  ]);
});

test('a cut never falls inside an English word', () => {
  // "stretching" starts before the cut and ends after it; the full stop comes later still.
  const got = splitPiece(
    piece(['▁go', '▁stre', 'tch', 'ing', '.', '▁Yes'], [1, 4.8, 5.2, 5.4, 6, 7]),
    TWO,
  );
  expect(said(got.lines)).toEqual([
    ['go stretching.', 1],
    ['Yes', 2],
  ]);
  const spaced = splitPiece(piece([' mi', 'c', ' ok'], [4.9, 5.1, 6]), TWO);
  expect(said(spaced.lines)).toEqual([
    ['mic', 1],
    ['ok', 2],
  ]);
});

test('Thai splits between tokens but never before a combining mark', () => {
  // ก ร | ั บ: the vowel above and the final consonant sit after the cut; only the consonant may move.
  const marked = splitPiece(piece(['ค', 'ร', 'ั', 'บ'], [1, 4.9, 5.1, 5.3]), TWO);
  expect(said(marked.lines)).toEqual([
    ['ครั', 1],
    ['บ', 2],
  ]);
  const plain = splitPiece(piece(['ดี', 'มาก'], [4.9, 5.1]), TWO);
  expect(said(plain.lines)).toEqual([
    ['ดี', 1],
    ['มาก', 2],
  ]);
  // A tone mark as a token of its own stays with its letter.
  const tone = splitPiece(piece(['ม', '้', 'า'], [4.9, 5.1, 5.2]), TWO);
  expect(tone.lines[0]!.text).toBe('ม้');
});

test('a token exactly on a cut goes to the part that begins there', () => {
  const got = splitPiece(piece([' one', ' two'], [1, 5]), TWO);
  expect(said(got.lines)).toEqual([
    ['one', 1],
    ['two', 2],
  ]);
});

test('a piece whose token times go back stays one line', () => {
  const given = piece([' a', ' b', ' c', ' d'], [1, 6, 4, 7]);
  expect(splitPiece(given, TWO)).toEqual({
    lines: [{ startMs: 0, endMs: 10000, text: given.text, speaker: 1 }],
    unsplit: 'times-go-back',
  });
});

test('two tokens with the same time do not go back, so the piece is still split', () => {
  const got = splitPiece(piece([' a', ' b', ' c', ' d'], [1, 4, 4, 7]), TWO);
  expect(got.unsplit).toBeNull();
  expect(said(got.lines)).toEqual([
    ['a b c', 1],
    ['d', 2],
  ]);
});

test('a part without tokens gives no line', () => {
  const three = [
    { startMs: 0, endMs: 3000, speaker: 1 },
    { startMs: 3000, endMs: 6000, speaker: 2 },
    { startMs: 6000, endMs: 10000, speaker: 3 },
  ];
  const got = splitPiece(piece([' a', ' b'], [1, 8]), three);
  expect(said(got.lines)).toEqual([
    ['a', 1],
    ['b', 3],
  ]);
});

test('a unit before the first part goes to the first, one after the last to the last', () => {
  const got = splitPiece(piece([' early', ' late'], [-0.2, 12]), TWO);
  expect(said(got.lines)).toEqual([
    ['early', 1],
    ['late', 2],
  ]);
});

test('all parts together hold the same text, apart from spaces at the cuts', () => {
  const tokens = [' We', ' sho', 'uld', ',', ' I', ' think', ' go', '.'];
  const whole = piece(tokens, [0.5, 2, 4.9, 5, 5.1, 6, 8, 9]);
  const got = splitPiece(whole, TWO);
  expect(got.lines).toHaveLength(2);
  expect(bare(got.lines.map((l) => l.text).join(''))).toBe(bare(whole.text));
});

test('a piece without usable times stays one line, with the speaker speakerOf gives it', () => {
  const turns = [
    { startMs: 0, endMs: 3000, speaker: 1 },
    { startMs: 3000, endMs: 10000, speaker: 2 },
  ];
  const cases: [string, TimedPiece][] = [
    ['no-times', piece([' a', ' b'], [])],
    ['length-mismatch', piece([' a', ' b'], [1])],
    ['text-mismatch', piece([' a', ' b'], [1, 8], { text: 'something else' })],
  ];
  for (const [why, given] of cases) {
    expect(splitPiece(given, turns)).toEqual({
      lines: [{ startMs: 0, endMs: 10000, text: given.text, speaker: 2 }],
      unsplit: why,
    });
  }
});

test('a cut on half a millisecond gives whole milliseconds', () => {
  const turns = [
    { startMs: 0, endMs: 4000, speaker: 1 },
    { startMs: 4001, endMs: 10000, speaker: 2 },
  ];
  const got = splitPiece(piece([' one', ' two'], [1, 8]), turns);
  expect(got.lines.map((l) => [l.startMs, l.endMs])).toEqual([
    [0, 4001],
    [4001, 10000],
  ]);
});
