import { describe, expect, it } from 'vitest';
import { appVersionHeader } from './appVersionHeader';

describe('appVersionHeader', () => {
  it('names the version', () => {
    expect(appVersionHeader('0.0.52')).toEqual({ 'X-App-Version': '0.0.52' });
  });

  it('an unknown version sends no header', () => {
    expect(appVersionHeader('unknown')).toEqual({});
    expect(appVersionHeader('')).toEqual({});
    expect(appVersionHeader(undefined)).toEqual({});
    expect(appVersionHeader(null)).toEqual({});
  });
});
