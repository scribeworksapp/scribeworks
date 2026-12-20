import { describe, expect, it } from 'vitest';
import { ApiFailure } from '../upload/RecordingsApi';
import { createFakeVoiceProfileApi } from './fakeVoiceProfileApi';
import { sharedEveryone, sharedOwn, sharedPaused } from './sharedVoice.fixture';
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

  describe('shared matching', () => {
    const request = {
      version: 'shared-1',
      agreed: true,
      livesOutside: true,
      signedName: 'Lena Fischer',
      locale: 'en-GB',
      client: 'Pixel 9',
    };
    const readyWith = (shared: typeof sharedOwn | null) => {
      const api = createFakeVoiceProfileApi();
      api.pageResult = { ...api.pageResult, state: 'ready', shared };
      return api;
    };

    it('moves from own to everyone when signed, and back to own', async () => {
      const api = readyWith(sharedOwn);
      expect((await api.signShared(request)).shared?.state).toBe('everyone');
      expect((await api.page()).shared?.state).toBe('everyone');
      expect((await api.ownOnly(false)).shared?.state).toBe('own');
      expect((await api.page()).shared?.state).toBe('own');
    });

    it('moves from everyone to paused when the switch goes off, and back when it is on', async () => {
      const api = readyWith(sharedEveryone);
      api.switchShared(false);
      const paused = (await api.page()).shared;
      expect(paused?.state).toBe('paused');
      expect(paused?.noticeLabel).toBe(sharedPaused.noticeLabel);
      api.switchShared(true);
      expect((await api.page()).shared?.state).toBe('everyone');
    });

    it('takes the names off only when asked', async () => {
      const kept = readyWith(sharedEveryone);
      expect((await kept.ownOnly(false)).shared?.named).not.toBeNull();
      const removed = readyWith(sharedEveryone);
      expect((await removed.ownOnly(true)).shared?.named).toBeNull();
      expect(removed.removeNames).toEqual([true]);
    });

    it('lets someone who signed withdraw while it is paused', async () => {
      const api = readyWith(sharedEveryone);
      api.switchShared(false);
      expect((await api.ownOnly(false)).shared).toBeNull();
    });

    it('refuses a new signature while the switch is off, and without a profile or the ticks', async () => {
      const off = readyWith(null);
      const refused = await off.signShared(request).catch((e: unknown) => e);
      expect(voiceErrorCode(refused)).toBe('shared_matching_off');

      const none = createFakeVoiceProfileApi();
      expect(voiceErrorCode(await none.signShared(request).catch((e: unknown) => e))).toBe(
        'no_profile',
      );

      const api = readyWith(sharedOwn);
      const unticked = await api
        .signShared({ ...request, livesOutside: false })
        .catch((e: unknown) => e);
      expect(voiceErrorCode(unticked)).toBe('consent_incomplete');
      const old = await api
        .signShared({ ...request, version: 'shared-0' })
        .catch((e: unknown) => e);
      expect(voiceErrorCode(old)).toBe('consent_outdated');
    });
  });
});
