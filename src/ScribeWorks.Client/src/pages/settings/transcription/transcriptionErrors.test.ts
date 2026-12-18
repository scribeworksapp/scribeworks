import { expect, test } from 'vitest';
import { ApiError } from '../../../api/client';
import { transcriptionErrorText } from './transcriptionErrors';

test.each([
  ['not_offered', 'People are not offered this model. Offer it first, then make it the default.'],
  ['some_new_code', 'That did not work. Try again.'],
  ['conflict', 'That did not work. Try again.'],
  ['Request failed (502)', 'That did not work. Try again.'],
  ['That cloud speech model has not been added.', 'That cloud speech model has not been added.'],
])('ErrorText_%s_ReadsAsASentence', (message, expected) => {
  expect(transcriptionErrorText(new ApiError(message, 409))).toBe(expected);
});

test('ErrorText_NetworkFailure_IsNotTheBrowsersOwnText', () => {
  expect(transcriptionErrorText(new TypeError('Failed to fetch'))).toBe(
    'That did not work. Try again.',
  );
});
