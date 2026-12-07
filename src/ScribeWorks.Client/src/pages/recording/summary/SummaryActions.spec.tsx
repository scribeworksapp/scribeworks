import { expect, test } from '@playwright/experimental-ct-react';
import { readFileSync } from 'node:fs';
import type { SummaryCard, SummaryVersions } from '../../../api/summaryTypes';
import type { TemplatesPage } from '../../../api/summaryTemplatesTypes';
import { SummaryCardStory } from './SummaryCardStory';
import { summaryTestIds } from './testIds';

const contract = <T,>(path: string) =>
  JSON.parse(
    readFileSync(new URL(`../../../../../contracts/${path}.json`, import.meta.url), 'utf8'),
  ) as T;
const card = (name: string) => contract<SummaryCard>(`summaries/${name}`);
const bad = contract<{ error: string }>('summaries/error-bad-request');
const templates = contract<TemplatesPage>('summary-templates/templates-page-member');

const id = 'rec-1';
const summaryUrl = `**/api/recordings/${id}/summary`;
const noSeek = () => undefined;

test('edit: save sends the Markdown and shows Edited by hand', async ({ mount, page }) => {
  const ready = card('summary-card-ready');
  const edited = card('summary-card-edited');
  const puts: unknown[] = [];
  await page.route(summaryUrl, (r) => {
    puts.push(r.request().postDataJSON());
    return r.fulfill({ status: 200, json: edited });
  });
  const component = await mount(
    <SummaryCardStory initial={ready} recordingId={id} onSeek={noSeek} />,
  );
  await component.getByRole('button', { name: 'Edit' }).click();
  const box = component.getByRole('textbox', { name: 'Summary Markdown' });
  await expect(box).toHaveValue(ready.markdown!);
  await box.fill(edited.markdown!);
  await component.getByRole('button', { name: 'Save' }).click();
  await expect(component.getByText(edited.editedLabel!)).toBeVisible();
  await expect(component.getByTestId(summaryTestIds.editor)).toHaveCount(0);
  expect(puts).toEqual([{ markdown: edited.markdown }]);
});

test('edit: cancel keeps the old text', async ({ mount }) => {
  const ready = card('summary-card-ready');
  const component = await mount(
    <SummaryCardStory initial={ready} recordingId={id} onSeek={noSeek} />,
  );
  await component.getByRole('button', { name: 'Edit' }).click();
  await component.getByRole('textbox', { name: 'Summary Markdown' }).fill('changed');
  await component.getByRole('button', { name: 'Cancel' }).click();
  await expect(component.getByTestId(summaryTestIds.editor)).toHaveCount(0);
  await expect(component.getByText(ready.overview!)).toBeVisible();
  await component.getByRole('button', { name: 'Edit' }).click();
  await expect(component.getByRole('textbox', { name: 'Summary Markdown' })).toHaveValue(
    ready.markdown!,
  );
});

test('edit: a 400 on save keeps the editor open with the message', async ({ mount, page }) => {
  await page.route(summaryUrl, (r) => r.fulfill({ status: 400, json: bad }));
  const component = await mount(
    <SummaryCardStory initial={card('summary-card-ready')} recordingId={id} onSeek={noSeek} />,
  );
  await component.getByRole('button', { name: 'Edit' }).click();
  await component.getByRole('textbox', { name: 'Summary Markdown' }).fill('');
  await component.getByRole('button', { name: 'Save' }).click();
  await expect(component.getByRole('alert')).toHaveText(bad.error);
  await expect(component.getByTestId(summaryTestIds.editor)).toBeVisible();
});

test('picker: picking another template regenerates', async ({ mount, page }) => {
  const ready = card('summary-card-ready');
  const posted: unknown[] = [];
  await page.route('**/api/summary-templates', (r) => r.fulfill({ json: templates }));
  await page.route(summaryUrl, (r) => {
    posted.push(r.request().postDataJSON());
    return r.fulfill({ status: 202, json: card('summary-card-regenerating') });
  });
  const component = await mount(
    <SummaryCardStory initial={ready} recordingId={id} onSeek={noSeek} />,
  );
  await component.getByRole('button', { name: /▾/ }).click();
  await expect(component.getByRole('group', { name: 'Built-in' })).toBeVisible();
  await expect(component.getByRole('group', { name: 'Server' })).toBeVisible();
  await expect(component.getByRole('group', { name: 'Yours' })).toBeVisible();
  await expect(component.getByRole('link', { name: 'Manage templates' })).toHaveAttribute(
    'href',
    '/settings/summary-templates',
  );
  await component.getByRole('menuitemradio', { name: /Interview/ }).click();
  await expect(component.getByText('Making a new summary with')).toBeVisible();
  expect(posted).toEqual([{ templateId: templates.server[1].id }]);
});

test('picker: Another template in the not-sure state opens the picker', async ({ mount, page }) => {
  await page.route('**/api/summary-templates', (r) => r.fulfill({ json: templates }));
  const component = await mount(
    <SummaryCardStory initial={card('summary-card-not-sure')} recordingId={id} onSeek={noSeek} />,
  );
  await component.getByRole('button', { name: 'Another template' }).click();
  await expect(component.getByRole('menu', { name: 'Templates' })).toBeVisible();
  await expect(component.getByRole('menuitemradio', { name: /Candidate debrief/ })).toBeVisible();
});

test('regenerate over hand edits asks first', async ({ mount, page }) => {
  const posted: unknown[] = [];
  await page.route(summaryUrl, (r) => {
    posted.push(r.request().postDataJSON());
    return r.fulfill({ status: 202, json: card('summary-card-regenerating') });
  });
  const edited = card('summary-card-edited');
  const component = await mount(
    <SummaryCardStory initial={edited} recordingId={id} onSeek={noSeek} />,
  );
  await component.getByRole('button', { name: 'Regenerate' }).click();
  const dialog = component.getByRole('dialog', { name: 'Regenerate this summary?' });
  await expect(dialog).toBeVisible();
  expect(posted).toEqual([]);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  expect(posted).toEqual([]);
  await component.getByRole('button', { name: 'Regenerate' }).click();
  await dialog.getByRole('button', { name: 'Regenerate' }).click();
  await expect(component.getByText('Making a new summary with')).toBeVisible();
  expect(posted).toEqual([{}]);
});

test('regenerate over hand edits: the confirm posts the template picked in it', async ({
  mount,
  page,
}) => {
  const posted: unknown[] = [];
  await page.route('**/api/summary-templates', (r) => r.fulfill({ json: templates }));
  await page.route(summaryUrl, (r) => {
    posted.push(r.request().postDataJSON());
    return r.fulfill({ status: 202, json: card('summary-card-regenerating') });
  });
  const component = await mount(
    <SummaryCardStory initial={card('summary-card-edited')} recordingId={id} onSeek={noSeek} />,
  );
  await component.getByRole('button', { name: 'Regenerate' }).click();
  const dialog = component.getByRole('dialog', { name: 'Regenerate this summary?' });
  await dialog.getByRole('button', { name: /▾/ }).click();
  await dialog.getByRole('menuitemradio', { name: /Interview/ }).click();
  expect(posted).toEqual([]);
  await expect(dialog.getByRole('button', { name: /Interview/ })).toBeVisible();
  await dialog.getByRole('button', { name: 'Regenerate' }).click();
  await expect(component.getByText('Making a new summary with')).toBeVisible();
  expect(posted).toEqual([{ templateId: templates.server[1].id }]);
});

test('regenerate over hand edits: a failed POST shows the error and keeps the summary', async ({
  mount,
  page,
}) => {
  await page.route(summaryUrl, (r) => r.fulfill({ status: 400, json: bad }));
  const edited = card('summary-card-edited');
  const component = await mount(
    <SummaryCardStory initial={edited} recordingId={id} onSeek={noSeek} />,
  );
  await component.getByRole('button', { name: 'Regenerate' }).click();
  await component
    .getByRole('dialog', { name: 'Regenerate this summary?' })
    .getByRole('button', { name: 'Regenerate' })
    .click();
  await expect(component.getByRole('alert')).toHaveText(bad.error);
  await expect(component.getByText(edited.editedLabel!)).toBeVisible();
  await expect(component.getByText('Making a new summary with')).toHaveCount(0);
});

test('regenerate without hand edits just runs', async ({ mount, page }) => {
  const posted: unknown[] = [];
  await page.route(summaryUrl, (r) => {
    posted.push(r.request().postDataJSON());
    return r.fulfill({ status: 202, json: card('summary-card-regenerating') });
  });
  const component = await mount(
    <SummaryCardStory initial={card('summary-card-ready')} recordingId={id} onSeek={noSeek} />,
  );
  await component.getByRole('button', { name: 'Regenerate' }).click();
  await expect(component.getByText('Making a new summary with')).toBeVisible();
  await expect(component.getByRole('dialog')).toHaveCount(0);
  expect(posted).toEqual([{}]);
});

test('history: restore makes that version current', async ({ mount, page }) => {
  const versions = contract<SummaryVersions>('summaries/summary-versions');
  const restored = card('summary-card-edited');
  const posts: string[] = [];
  await page.route(`${summaryUrl}/versions`, (r) => r.fulfill({ json: versions }));
  await page.route(`${summaryUrl}/versions/2/restore`, (r) => {
    posts.push(r.request().url());
    return r.fulfill({ json: restored });
  });
  const component = await mount(
    <SummaryCardStory initial={card('summary-card-ready')} recordingId={id} onSeek={noSeek} />,
  );
  await component.getByRole('button', { name: 'History' }).click();
  await expect(component.getByText('Meeting · regenerated')).toBeVisible();
  const preview = component.getByRole('region', { name: 'Version preview' });
  await expect(preview).toContainText('Hover a version to preview it');
  await component.getByRole('listitem').filter({ hasText: 'v2' }).hover();
  await expect(preview).toContainText(
    versions.versions.find((v) => v.number === 2)!.previewMarkdown,
  );
  await expect(component.getByRole('button', { name: 'Restore version 3' })).toHaveCount(0);
  await component.getByRole('button', { name: 'Restore version 2' }).click();
  await expect(component.getByTestId(summaryTestIds.historyPanel)).toHaveCount(0);
  await expect(component.getByText(restored.editedLabel!)).toBeVisible();
  expect(posts).toHaveLength(1);
});

test('history: focusing the current version previews it', async ({ mount, page }) => {
  const versions = contract<SummaryVersions>('summaries/summary-versions');
  await page.route(`${summaryUrl}/versions`, (r) => r.fulfill({ json: versions }));
  const component = await mount(
    <SummaryCardStory initial={card('summary-card-ready')} recordingId={id} onSeek={noSeek} />,
  );
  await component.getByRole('button', { name: 'History' }).click();
  const current = component.getByRole('listitem').filter({ hasText: 'v3' });
  await current.focus();
  await expect(component.getByRole('region', { name: 'Version preview' })).toContainText(
    versions.versions.find((v) => v.number === 3)!.previewMarkdown,
  );
});

test('regenerate confirm: the picker does not promise a new version', async ({ mount, page }) => {
  await page.route('**/api/summary-templates', (r) => r.fulfill({ json: templates }));
  const component = await mount(
    <SummaryCardStory initial={card('summary-card-edited')} recordingId={id} onSeek={noSeek} />,
  );
  await component.getByRole('button', { name: 'Regenerate' }).click();
  const dialog = component.getByRole('dialog', { name: 'Regenerate this summary?' });
  await dialog.getByRole('button', { name: /▾/ }).click();
  await expect(dialog.getByRole('menu', { name: 'Templates' })).toBeVisible();
  await expect(dialog.getByText('Picking another template makes a new version')).toHaveCount(0);
  await expect(dialog.getByText('Your edits are kept')).toBeVisible();
});

test('history: a failed restore leaves the current version', async ({ mount, page }) => {
  const versions = contract<SummaryVersions>('summaries/summary-versions');
  await page.route(`${summaryUrl}/versions`, (r) => r.fulfill({ json: versions }));
  await page.route(`${summaryUrl}/versions/2/restore`, (r) =>
    r.fulfill({ status: 400, json: bad }),
  );
  const ready = card('summary-card-ready');
  const component = await mount(
    <SummaryCardStory initial={ready} recordingId={id} onSeek={noSeek} />,
  );
  await component.getByRole('button', { name: 'History' }).click();
  await component.getByRole('button', { name: 'Restore version 2' }).click();
  await expect(component.getByRole('alert')).toHaveText(bad.error);
  await expect(component.getByTestId(summaryTestIds.historyPanel)).toBeVisible();
  await component.getByRole('button', { name: 'Close' }).click();
  await expect(component.getByText(ready.overview!)).toBeVisible();
  await expect(component.getByText('Edited by hand')).toHaveCount(0);
});

const aiGoldenPath = '../../../../../contracts/ai/recording-ai.json';
const recordingAi = JSON.parse(
  readFileSync(new URL(aiGoldenPath, import.meta.url), 'utf8'),
) as import('../../../api/aiTypes').RecordingAiView;
const firstOption = recordingAi.regenerate.options[0];
const optionId = `regenerate-option-${firstOption.model.providerId}:${firstOption.model.modelId}`;

test('Regenerate_WithModel_ShouldSendIt', async ({ mount, page }) => {
  const posted: unknown[] = [];
  await page.route('**/api/recordings/*/ai', (r) => r.fulfill({ json: recordingAi }));
  await page.route(summaryUrl, (r) => {
    posted.push(r.request().postDataJSON());
    return r.fulfill({ status: 202, json: card('summary-card-regenerating') });
  });
  const component = await mount(
    <SummaryCardStory initial={card('summary-card-ready')} recordingId={id} onSeek={noSeek} />,
  );
  await component.getByTestId(optionId).click();
  await expect(component.getByText('Making a new summary with')).toBeVisible();
  expect(posted).toEqual([{ model: firstOption.model }]);
});

test('Regenerate_WithoutModel_ShouldSendNone', async ({ mount, page }) => {
  const posted: unknown[] = [];
  await page.route('**/api/recordings/*/ai', (r) => r.fulfill({ json: recordingAi }));
  await page.route(summaryUrl, (r) => {
    posted.push(r.request().postDataJSON());
    return r.fulfill({ status: 202, json: card('summary-card-regenerating') });
  });
  const component = await mount(
    <SummaryCardStory initial={card('summary-card-ready')} recordingId={id} onSeek={noSeek} />,
  );
  await component.getByRole('button', { name: 'Regenerate', exact: true }).click();
  await expect(component.getByText('Making a new summary with')).toBeVisible();
  expect(posted).toEqual([{}]);
});

test('Regenerate_WhenHandEdited_ShouldStillConfirm', async ({ mount, page }) => {
  const posted: unknown[] = [];
  await page.route('**/api/recordings/*/ai', (r) => r.fulfill({ json: recordingAi }));
  await page.route(summaryUrl, (r) => {
    posted.push(r.request().postDataJSON());
    return r.fulfill({ status: 202, json: card('summary-card-regenerating') });
  });
  const component = await mount(
    <SummaryCardStory initial={card('summary-card-edited')} recordingId={id} onSeek={noSeek} />,
  );
  await component.getByTestId(optionId).click();
  const dialog = component.getByRole('dialog', { name: 'Regenerate this summary?' });
  await expect(dialog).toBeVisible();
  expect(posted).toEqual([]);
  await dialog.getByRole('button', { name: 'Regenerate' }).click();
  await expect.poll(() => posted).toEqual([{ model: firstOption.model }]);
});
