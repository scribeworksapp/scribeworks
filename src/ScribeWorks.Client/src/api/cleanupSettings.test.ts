import { afterEach, describe, expect, it } from 'vitest';
import { stubContract } from '../test-support/stubContract';
import { ApiError } from './client';
import { cleanupSettingsApi } from './cleanupSettings';
import type { CleanupSettings } from './cleanupSettingsTypes';

const keys: Record<keyof CleanupSettings, true> = {
  autoCleanUp: true,
  openIn: true,
  defaultMode: true,
  modes: true,
  rawExample: true,
  model: true,
  privacyNote: true,
};

describe('cleanupSettingsApi', () => {
  let restore = () => {};
  afterEach(() => restore());

  it.each(['member', 'admin', 'not-set-up'])(
    'every golden loads and type-checks: %s.json',
    async (name) => {
      restore = stubContract({ 'GET /api/settings/cleanup': `cleanup-settings/${name}.json` });

      const settings = await cleanupSettingsApi.get();

      expect(Object.keys(settings).sort()).toEqual(Object.keys(keys).sort());
    },
  );

  it('saves the request golden and gets the view back', async () => {
    restore = stubContract({ 'PUT /api/settings/cleanup': 'cleanup-settings/admin.json' });

    const settings = await cleanupSettingsApi.save({
      autoCleanUp: true,
      openIn: 'raw',
      defaultMode: 'polished',
    });

    expect(settings.model.canEdit).toBe(true);
  });

  it('a 400 becomes an ApiError with its field', async () => {
    restore = stubContract({
      'PUT /api/settings/cleanup': { status: 400, file: 'cleanup-settings/error-field.json' },
    });

    const error = await cleanupSettingsApi.save({}).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, field: 'defaultMode' });
  });
});
