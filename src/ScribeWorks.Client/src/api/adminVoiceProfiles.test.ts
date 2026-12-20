import { afterEach, describe, expect, it, vi } from 'vitest';
import { stubFetch } from '../test-support/stubFetch';
import { ApiError } from './client';
import { getAdminVoice, setAdminShared, setAdminVoice } from './adminVoiceProfiles';
import type { AdminSharedRequest, AdminVoiceRequest } from './voiceProfileTypes';

const view = { enabled: false };

function call(fetchMock: ReturnType<typeof stubFetch>) {
  const [path, init] = fetchMock.mock.calls[0];
  return { path, method: init.method, body: init.body ? JSON.parse(init.body) : undefined };
}

describe('admin voice profiles api', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('getAdminVoice gets the view', async () => {
    const fetchMock = stubFetch(200, view);
    expect(await getAdminVoice()).toEqual(view);
    expect(call(fetchMock)).toMatchObject({ path: '/api/admin/voice-profiles', method: 'GET' });
  });

  it.each<[string, AdminVoiceRequest]>([
    [
      'turn on',
      {
        enabled: true,
        policyUrl: 'https://example.com/policy',
        checklist: true,
        unusedMonths: 12,
      },
    ],
    ['turn off', { enabled: false, confirm: 'DELETE' }],
    ['months only', { unusedMonths: 6 }],
    ['a new policy url while on', { policyUrl: 'https://example.com/new', checklist: true }],
  ])('setAdminVoice puts the body for %s', async (_name, request) => {
    const fetchMock = stubFetch(200, view);
    expect(await setAdminVoice(request)).toEqual(view);
    expect(call(fetchMock)).toEqual({
      path: '/api/admin/voice-profiles',
      method: 'PUT',
      body: request,
    });
  });

  it.each([
    [400, 'policy_url_required'],
    [400, 'checklist_required'],
    [400, 'confirm_required'],
    [400, 'invalid_request'],
    [409, 'voice_keys_missing'],
  ])('a %i rejects with the error code %s', async (status, code) => {
    stubFetch(status, { error: code });
    const failure = await setAdminVoice({ unusedMonths: 6 }).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({ status, message: code });
  });

  it.each<[string, AdminSharedRequest]>([
    ['turn on', { enabled: true, places: ['Texas'], checklist: true }],
    ['turn off', { enabled: false }],
    ['places', { places: ['Texas', 'Singapore'] }],
  ])('setAdminShared puts %s', async (_name, request) => {
    const fetchMock = stubFetch(200, view);
    expect(await setAdminShared(request)).toEqual(view);
    expect(call(fetchMock)).toMatchObject({
      path: '/api/admin/voice-profiles/shared',
      method: 'PUT',
      body: request,
    });
  });
});
