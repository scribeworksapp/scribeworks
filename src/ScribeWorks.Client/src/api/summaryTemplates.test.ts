import { afterEach, describe, expect, it } from 'vitest';
import { stubContract } from '../test-support/stubContract';
import { ApiError } from './client';
import { summaryTemplatesApi } from './summaryTemplates';

const id = '5b1e0c3a-0000-4a6e-9d10-000000000007';

describe('summaryTemplatesApi', () => {
  let restore = () => {};
  afterEach(() => restore());

  it('lists, gets and starts a blank one', async () => {
    restore = stubContract({
      'GET /api/summary-templates': 'summary-templates/templates-page-admin.json',
      'GET /api/summary-templates/new': 'summary-templates/template-new.json',
      [`GET /api/summary-templates/${id}`]: 'summary-templates/template.json',
    });

    expect((await summaryTemplatesApi.list()).canCreateServer).toBe(true);
    expect((await summaryTemplatesApi.blank()).id).toBeNull();
    expect((await summaryTemplatesApi.get(id)).name).toBe('Customer call');
  });

  it('creates, updates, duplicates, resets and removes', async () => {
    restore = stubContract({
      'POST /api/summary-templates': 'summary-templates/template.json',
      [`PUT /api/summary-templates/${id}`]: 'summary-templates/template.json',
      [`POST /api/summary-templates/${id}/duplicate`]: 'summary-templates/template.json',
      [`POST /api/summary-templates/${id}/reset`]: 'summary-templates/template.json',
      [`DELETE /api/summary-templates/${id}`]: { status: 204 },
    });
    const request = {
      name: 'Customer call',
      scope: 'server' as const,
      whenToUse: 'x',
      inDetect: true,
      sections: [],
      instructions: '',
    };

    expect((await summaryTemplatesApi.create(request)).version).toBe(3);
    expect((await summaryTemplatesApi.update(id, request)).version).toBe(3);
    expect((await summaryTemplatesApi.duplicate(id)).version).toBe(3);
    expect((await summaryTemplatesApi.reset(id)).version).toBe(3);
    await expect(summaryTemplatesApi.remove(id)).resolves.toBeUndefined();
  });

  it('tries a template on a recording', async () => {
    restore = stubContract({
      'POST /api/summary-templates/try': 'summary-templates/try-response.json',
    });

    const result = await summaryTemplatesApi.try({
      template: {
        name: 'n',
        scope: 'server',
        whenToUse: '',
        inDetect: true,
        sections: [],
        instructions: '',
      },
      recordingId: 'r1',
    });

    expect(result.partsLabel).toBe('2 parts');
  });

  it('a 400 carries the status and the field', async () => {
    restore = stubContract({
      'POST /api/summary-templates': { status: 400, file: 'summary-templates/template-error.json' },
    });

    const error = await summaryTemplatesApi
      .create({
        name: '',
        scope: 'personal',
        whenToUse: '',
        inDetect: true,
        sections: [],
        instructions: '',
      })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, field: 'name' });
  });
});
