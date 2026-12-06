import { expect, test } from 'vitest';
import { findInViews } from './findInViews';

const raw = ['um we deploy it with cube control', 'so basically yeah'];
const clean = ['We deploy it with kubectl.', 'Then we looked.'];

test('finds clean words in the Clean view', () => {
  expect(findInViews('clean', raw, clean, 'kubectl')).toEqual([{ segment: 0, start: 18, end: 25 }]);
});

test('finds a raw-only word in the Raw view', () => {
  expect(findInViews('raw', raw, clean, 'basically')).toHaveLength(1);
  expect(findInViews('clean', raw, clean, 'basically')).toHaveLength(0);
});

test('returns nothing for a blank query', () => {
  expect(findInViews('clean', raw, clean, '   ')).toEqual([]);
});
