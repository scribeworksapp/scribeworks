import { describe, expect, it } from 'vitest';
import { ApiFailure } from '../upload/RecordingsApi';
import { createFakeVoiceProfileApi } from './fakeVoiceProfileApi';
import { voiceErrorCode } from './voiceErrorCode';

describe('fakeVoiceProfileApi', () => {
  it('returns the page it was seeded with', async () => {
    const seeded = createFakeVoiceProfileApi();
    seeded.pageResult = { ...seeded.pageResult, state: 'ready', serverName: 'seeded.example.com' };
    const api = createFakeVoiceProfileApi({ pageResult: seeded.pageResult });
    expect(await api.page()).toEqual(seeded.pageResult);
  });

  it('fails a call it was told to fail, with the code or offline', async () => {
    const api = createFakeVoiceProfileApi();
    api.failNext('consent', { code: 'consent_incomplete', status: 400 });
    const coded = await api
      .consent({ version: '1', agreed: false, signedName: '', locale: 'en-GB', client: 'Pixel' })
      .catch((e: unknown) => e);
    expect(coded).toBeInstanceOf(ApiFailure);
    expect(voiceErrorCode(coded)).toBe('consent_incomplete');

    api.failNext('page', 'offline');
    const offline = await api.page().catch((e: unknown) => e);
    expect(offline).toMatchObject({ kind: 'offline' });
    expect(voiceErrorCode(offline)).toBeNull();
    await expect(api.page()).resolves.toBeDefined();
  });
});
