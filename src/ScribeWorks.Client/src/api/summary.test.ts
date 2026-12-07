import { afterEach, describe, expect, it } from 'vitest';
import { stubContract } from '../test-support/stubContract';
import { ApiError } from './client';
import { summaryApi } from './summary';

describe('summaryApi', () => {
  let restore = () => {};
  afterEach(() => restore());

  it('gets the card', async () => {
    restore = stubContract({
      'GET /api/recordings/r1/summary': 'summaries/summary-card-ready.json',
    });

    const card = await summaryApi.get('r1');

    expect(card.state).toBe('ready');
    expect(card.sections[0].items[0].atLabel).toBe('04:12');
  });

  it('summarises and gets the card back', async () => {
    restore = stubContract({
      'POST /api/recordings/r1/summary': {
        status: 202,
        file: 'summaries/summary-card-running.json',
      },
    });

    const card = await summaryApi.summarise('r1', { templateId: 't1' });

    expect(card.pollAfterMs).toBe(3000);
  });

  it('saves an edit', async () => {
    restore = stubContract({
      'PUT /api/recordings/r1/summary': 'summaries/summary-card-edited.json',
    });

    expect((await summaryApi.edit('r1', '## Overview\nx\n')).editedLabel).toContain('Edited');
  });

  it('lists versions and restores one', async () => {
    restore = stubContract({
      'GET /api/recordings/r1/summary/versions': 'summaries/summary-versions.json',
      'POST /api/recordings/r1/summary/versions/2/restore': 'summaries/summary-card-edited.json',
    });

    expect((await summaryApi.versions('r1')).versions).toHaveLength(3);
    expect((await summaryApi.restore('r1', 2)).state).toBe('ready');
  });

  it('reads the owner speaker and the suggested title from their goldens', async () => {
    restore = stubContract({
      'GET /api/recordings/r1/summary': 'summaries/summary-card-ready-owners.json',
      'GET /api/recordings/r2/summary': 'summaries/summary-card-ready-suggested.json',
    });

    const owners = await summaryApi.get('r1');
    const suggested = await summaryApi.get('r2');

    const items = owners.sections.flatMap((s) => s.items);
    expect(items.find((i) => i.ownerSpeakerId)?.owner).toBe('Joel');
    expect(suggested.suggestedTitle).toBe('Weekly planning: Android beta and the import bug');
  });

  it('dismisses a title suggestion and gets the card back', async () => {
    restore = stubContract({
      'POST /api/recordings/r1/summary/title-suggestion/dismiss':
        'summaries/summary-card-ready.json',
    });

    const card = await summaryApi.dismissTitleSuggestion('r1');

    expect(card.state).toBe('ready');
    expect(card.suggestedTitle).toBeNull();
  });

  it('builds the download url', () => {
    expect(summaryApi.downloadUrl('r1', 'both')).toBe(
      '/api/recordings/r1/summary/download?format=both',
    );
  });

  it('a 400 carries the status and no field', async () => {
    restore = stubContract({
      'PUT /api/recordings/r1/summary': { status: 400, file: 'summaries/error-bad-request.json' },
    });

    const error = await summaryApi.edit('r1', '').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, message: 'The summary cannot be blank.' });
  });

  it('a 404 carries the status', async () => {
    restore = stubContract({
      'GET /api/recordings/r1/summary': { status: 404, file: 'summaries/error-not-found.json' },
    });

    await expect(summaryApi.get('r1')).rejects.toMatchObject({ status: 404 });
  });
});
