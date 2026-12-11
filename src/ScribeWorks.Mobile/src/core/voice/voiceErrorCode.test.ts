import { describe, expect, it } from 'vitest';
import { failureFor } from '../../upload/httpRecordingsApi';
import { ApiFailure } from '../upload/RecordingsApi';
import { voiceErrorCode } from './voiceErrorCode';

describe('voiceErrorCode', () => {
  it('reads voice_profiles_off from failureFor(409, ...)', () => {
    const failure = failureFor(409, JSON.stringify({ error: 'voice_profiles_off' }));
    expect(voiceErrorCode(failure)).toBe('voice_profiles_off');
  });

  it('is null for an offline failure', () => {
    expect(
      voiceErrorCode(new ApiFailure('offline', undefined, 'No connection to the server')),
    ).toBeNull();
  });

  it('is null for a non-JSON body', () => {
    expect(voiceErrorCode(failureFor(502, '<html>Bad gateway</html>'))).toBeNull();
  });

  it('is null for an error that is not an ApiFailure', () => {
    expect(voiceErrorCode(new Error('consent_incomplete (400)'))).toBeNull();
    expect(voiceErrorCode('consent_incomplete (400)')).toBeNull();
  });
});
