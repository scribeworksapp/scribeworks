import { describe, expect, it } from 'vitest';
import { versionLabel } from './appVersion';

describe('versionLabel', () => {
  it('names the version', () => {
    expect(versionLabel('1.2.3')).toBe('Version 1.2.3');
  });

  it.each([undefined, '', '  '])('says unknown for %j', (version) => {
    expect(versionLabel(version)).toBe('Version unknown');
  });
});
