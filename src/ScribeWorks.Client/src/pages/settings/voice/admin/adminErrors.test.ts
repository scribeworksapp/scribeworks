import { describe, expect, it } from 'vitest';
import { ApiError } from '../../../../api/client';
import { errorCode, errorLine, profileCount } from './adminErrors';

describe('errorLine', () => {
  it.each([
    ['policy_url_required', 'Add the link to your published retention policy.'],
    ['checklist_required', 'Tick all three before you turn voice profiles on.'],
    ['confirm_required', 'Type DELETE to confirm.'],
    ['invalid_request', 'Check the link and the months (1–24).'],
    ['server_error', "Couldn't save. Try again."],
  ])('%s shows its line', (code, line) => {
    expect(errorLine(new ApiError(code, 400))).toBe(line);
  });

  it('a failure that is not an answer shows the fallback', () => {
    expect(errorLine(new TypeError('network'))).toBe("Couldn't save. Try again.");
    expect(errorCode(new TypeError('network'))).toBeNull();
  });
});

describe('profileCount', () => {
  it.each([
    ['4 people have a voice profile', 4],
    ['1 person has a voice profile', 1],
    ['Nobody has a voice profile', null],
  ])('%s', (label, count) => {
    expect(profileCount(label)).toBe(count);
  });
});
