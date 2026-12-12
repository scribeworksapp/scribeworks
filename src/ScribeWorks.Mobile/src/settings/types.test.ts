import { describe, expect, it } from 'vitest';
import { sectionTestId } from './types';

describe('sectionTestId', () => {
  it('names a section root after its id', () => {
    expect(sectionTestId('who-can-join')).toBe('section-settings-who-can-join');
    expect(sectionTestId('languages')).toBe('section-settings-languages');
  });
});
