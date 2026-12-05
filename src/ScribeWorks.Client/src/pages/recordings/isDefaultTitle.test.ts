import { expect, test } from 'vitest';
import { isDefaultTitle } from './isDefaultTitle';

test('isDefaultTitle: when auto-named, should be true', () => {
  expect(isDefaultTitle('Plaud · 28 Nov 14:05')).toBe(true);
  expect(isDefaultTitle('Phone mic · 5 Dec 07:15')).toBe(true);
});

test('isDefaultTitle: when renamed, should be false', () => {
  expect(isDefaultTitle('Weekly planning')).toBe(false);
  expect(isDefaultTitle('Voice note: villa checklist')).toBe(false);
});
