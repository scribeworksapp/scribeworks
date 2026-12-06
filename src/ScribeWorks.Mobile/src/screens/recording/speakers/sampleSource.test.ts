import { describe, expect, it } from 'vitest';
import { sampleSource } from './sampleSource';

const headers = { Authorization: 'Bearer secret' };

describe('sampleSource', () => {
  it('prefers the local copy', () => {
    expect(sampleSource({ localUri: 'file:///a.m4a', remoteUrl: 'https://x/audio', headers })).toBe(
      'file:///a.m4a',
    );
  });

  it('uses the remote url with its headers when there is no local copy', () => {
    expect(sampleSource({ localUri: null, remoteUrl: 'https://x/audio', headers })).toEqual({
      uri: 'https://x/audio',
      headers,
    });
  });

  it('has no source with neither', () => {
    expect(sampleSource({ localUri: null, remoteUrl: null, headers })).toBeNull();
  });
});
