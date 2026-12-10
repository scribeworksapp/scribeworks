import { describe, expect, test } from 'vitest';
import { ApiError } from '../../../../api/client';
import {
  barPct,
  errorCode,
  markPct,
  partKeptLabel,
  readProblem,
  speechSoFarLabel,
  stepStatus,
  testProblem,
  wholeSeconds,
} from './readSteps';

describe('readSteps', () => {
  test('wholeSeconds rounds milliseconds to seconds', () => {
    expect(wholeSeconds(9400)).toBe(9);
    expect(wholeSeconds(9600)).toBe(10);
  });

  test('stepStatus marks earlier parts done and the current one', () => {
    expect([1, 2, 3].map((part) => stepStatus(part, 2))).toEqual(['done', 'current', 'todo']);
  });

  test('barPct and markPct are shares of what is needed, kept within 0 to 100', () => {
    expect(barPct(9000, 30000)).toBe(30);
    expect(barPct(40000, 30000)).toBe(100);
    expect(barPct(0, 0)).toBe(0);
    expect(markPct(20000, 30000)).toBeCloseTo(66.67, 1);
  });

  test('labels say whole seconds', () => {
    expect(partKeptLabel(1, 9400)).toBe('Part 1 kept · 9 s');
    expect(speechSoFarLabel(18000, 30000)).toBe('18 of 30 s');
    expect(speechSoFarLabel(0, null)).toBe('0 s');
  });

  test('errorCode reads a 4xx code and calls anything else failed', () => {
    expect(errorCode(new ApiError('bad_audio', 400))).toBe('bad_audio');
    expect(errorCode(new ApiError('bad_audio', 500))).toBe('failed');
    expect(errorCode(new ApiError('something_else', 400))).toBe('failed');
    expect(errorCode(new TypeError('Failed to fetch'))).toBe('failed');
  });

  test('readProblem words each code and names the part', () => {
    expect(readProblem('failed', 2, 'send')).toEqual({
      message: "Couldn't send part 2. Check your connection.",
      action: 'retry',
    });
    expect(readProblem('bad_audio', 2, 'send').action).toBe('again');
    expect(readProblem('consent_unknown', 1, 'send').action).toBe('restart');
    expect(readProblem('voice_profiles_off', 1, 'send').action).toBe('none');
    expect(readProblem('not_enough_speech', 3, 'create').message).toBe(
      'Too little speech — read part 3 again',
    );
  });

  test('testProblem words no_profile and a network failure', () => {
    expect(testProblem('no_profile')).toBe("You don't have a voice profile yet.");
    expect(testProblem('failed')).toBe("Couldn't test it. Check your connection.");
  });
});
