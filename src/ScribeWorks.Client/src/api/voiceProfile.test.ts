import { afterEach, describe, expect, it, vi } from 'vitest';
import { stubFetch } from '../test-support/stubFetch';
import { ApiError } from './client';
import {
  consentRecordUrl,
  createProfile,
  deleteVoiceProfile,
  getVoiceProfile,
  giveConsent,
  ownOnly,
  sendChunk,
  signShared,
  testVoice,
} from './voiceProfile';

const page = { state: 'none' };

function call(fetchMock: ReturnType<typeof stubFetch>) {
  const [path, init] = fetchMock.mock.calls[0];
  return { path, method: init.method, body: init.body, headers: init.headers };
}

describe('voice profile api', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('getVoiceProfile gets the page', async () => {
    const fetchMock = stubFetch(200, page);
    expect(await getVoiceProfile()).toEqual(page);
    expect(call(fetchMock)).toMatchObject({ path: '/api/voice-profile', method: 'GET' });
  });

  it('giveConsent posts the signed consent', async () => {
    const fetchMock = stubFetch(200, { consentId: 'c1' });
    const request = {
      version: '1',
      agreed: true,
      signedName: 'Lena Fischer',
      locale: 'en-GB',
      client: 'web',
    };
    expect(await giveConsent(request)).toEqual({ consentId: 'c1' });
    const sent = call(fetchMock);
    expect(sent).toMatchObject({ path: '/api/voice-profile/consent', method: 'POST' });
    expect(JSON.parse(sent.body)).toEqual(request);
  });

  it('sendChunk posts the blob unchanged with the ids encoded', async () => {
    const fetchMock = stubFetch(200, { step: 2 });
    const blob = new Blob(['abc'], { type: 'audio/webm;codecs=opus' });
    expect(await sendChunk('c 1&', 2, blob)).toEqual({ step: 2 });
    const sent = call(fetchMock);
    expect(sent.path).toBe('/api/voice-profile/chunks?consentId=c%201%26&step=2');
    expect(sent.method).toBe('POST');
    expect(sent.body).toBe(blob);
    expect(sent.headers['Content-Type']).toBe('audio/webm;codecs=opus');
  });

  it('createProfile posts the consent id', async () => {
    const fetchMock = stubFetch(200, { state: 'ready' });
    expect(await createProfile('c1')).toEqual({ state: 'ready' });
    const sent = call(fetchMock);
    expect(sent).toMatchObject({ path: '/api/voice-profile', method: 'POST' });
    expect(JSON.parse(sent.body)).toEqual({ consentId: 'c1' });
  });

  it('testVoice posts the blob unchanged', async () => {
    const fetchMock = stubFetch(200, { strength: 'ok', label: 'OK match' });
    const blob = new Blob(['abc'], { type: 'audio/mp4' });
    expect(await testVoice(blob)).toEqual({ strength: 'ok', label: 'OK match' });
    const sent = call(fetchMock);
    expect(sent).toMatchObject({ path: '/api/voice-profile/test', method: 'POST' });
    expect(sent.body).toBe(blob);
    expect(sent.headers['Content-Type']).toBe('audio/mp4');
  });

  it('deleteVoiceProfile deletes and resolves to the page', async () => {
    const fetchMock = stubFetch(200, page);
    expect(await deleteVoiceProfile()).toEqual(page);
    expect(call(fetchMock)).toMatchObject({ path: '/api/voice-profile', method: 'DELETE' });
  });

  it('deleteVoiceProfile can take the names off too', async () => {
    const fetchMock = stubFetch(200, page);
    await deleteVoiceProfile(true);
    expect(call(fetchMock)).toMatchObject({
      path: '/api/voice-profile?removeNames=true',
      method: 'DELETE',
    });
  });

  it('signShared posts the shared consent', async () => {
    const fetchMock = stubFetch(200, page);
    const request = {
      version: 'shared-1',
      agreed: true,
      livesOutside: true,
      signedName: 'Lena Fischer',
      locale: 'en-GB',
      client: 'web',
    };
    expect(await signShared(request)).toEqual(page);
    const sent = call(fetchMock);
    expect(sent).toMatchObject({ path: '/api/voice-profile/shared-consent', method: 'POST' });
    expect(JSON.parse(sent.body as string)).toEqual(request);
  });

  it('ownOnly posts whether to remove the names', async () => {
    const fetchMock = stubFetch(200, page);
    await ownOnly(true);
    const sent = call(fetchMock);
    expect(sent).toMatchObject({ path: '/api/voice-profile/own-only', method: 'POST' });
    expect(JSON.parse(sent.body as string)).toEqual({ removeNames: true });
  });

  it('signShared rejects with the error code', async () => {
    stubFetch(409, { error: 'shared_matching_off' });
    await expect(
      signShared({
        version: 'shared-1',
        agreed: true,
        livesOutside: true,
        signedName: 'Name',
        locale: null,
        client: 'web',
      }),
    ).rejects.toMatchObject({ message: 'shared_matching_off' });
  });

  it('the consent record is a link target', () => {
    expect(consentRecordUrl).toBe('/api/voice-profile/consent-record');
  });

  const blob = () => new Blob(['x'], { type: 'audio/wav' });
  it.each([
    ['voice_profiles_off', 409, () => getVoiceProfile()],
    ['voice_profiles_off', 409, () => sendChunk('c', 1, blob())],
    [
      'consent_incomplete',
      400,
      () =>
        giveConsent({ version: '1', agreed: false, signedName: '', locale: 'en', client: 'web' }),
    ],
    [
      'consent_outdated',
      400,
      () =>
        giveConsent({ version: '0', agreed: true, signedName: 'A', locale: 'en', client: 'web' }),
    ],
    ['consent_unknown', 400, () => sendChunk('c', 1, blob())],
    ['consent_unknown', 400, () => createProfile('c')],
    ['bad_audio', 400, () => sendChunk('c', 1, blob())],
    ['not_enough_speech', 400, () => createProfile('c')],
    ['no_profile', 409, () => testVoice(blob())],
  ])('%s (%i) rejects with the error code', async (code, status, run) => {
    stubFetch(status, { error: code });
    const failure = await run().catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({ status, message: code });
  });
});
