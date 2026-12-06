import { afterEach, describe, expect, it } from 'vitest';
import { stubContract } from '../test-support/stubContract';
import { ApiError } from './client';
import { summarySettingsApi } from './summarySettings';

describe('summarySettingsApi', () => {
  let restore = () => {};
  afterEach(() => restore());

  it('gets the admin variant', async () => {
    restore = stubContract({
      'GET /api/settings/summaries': 'summary-settings/settings-admin.json',
    });

    const settings = await summarySettingsApi.get();

    expect(settings.admin?.endpoint.hasKey).toBe(true);
    expect(settings.yourDefault.mode).toBe('detect');
  });

  it('gets the member variant with no admin block', async () => {
    restore = stubContract({
      'GET /api/settings/summaries': 'summary-settings/settings-member.json',
    });

    expect((await summarySettingsApi.get()).admin).toBeNull();
  });

  it('saves, saves mine, tests and runs the backfill', async () => {
    restore = stubContract({
      'PUT /api/settings/summaries': 'summary-settings/settings-admin.json',
      'PUT /api/settings/summaries/mine': 'summary-settings/settings-member.json',
      'POST /api/settings/summaries/test': 'summary-settings/test-connection-ok.json',
      'POST /api/settings/summaries/backfill': 'summary-settings/backfill-status.json',
    });

    expect(
      (
        await summarySettingsApi.save({
          baseUrl: 'https://openrouter.ai/api/v1',
          apiKey: null,
          model: 'm',
          contextTokens: 8192,
          requestTimeoutSeconds: 120,
          autoSummarise: true,
          newPeopleMode: 'detect',
          newPeopleTemplateId: null,
        })
      ).isAdmin,
    ).toBe(true);
    expect((await summarySettingsApi.saveMine({ mode: 'detect', templateId: null })).isAdmin).toBe(
      false,
    );
    expect(
      (
        await summarySettingsApi.test({
          baseUrl: 'https://openrouter.ai/api/v1',
          apiKey: null,
          model: 'm',
          contextTokens: 8192,
          requestTimeoutSeconds: 120,
        })
      ).ok,
    ).toBe(true);
    expect((await summarySettingsApi.backfill('start')).running).toBe(true);
  });

  it('a 403-style error body surfaces its message', async () => {
    restore = stubContract({
      'GET /api/settings/summaries': { status: 403, file: 'summary-settings/settings-error.json' },
    });

    const error = await summarySettingsApi.get().catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 403, message: 'admins_only' });
  });
});
