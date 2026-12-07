import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { SummariesSectionStory } from './SummariesSectionStory';

const admin = 'summary-settings/settings-admin.json';
const member = 'summary-settings/settings-member.json';
const base = 'GET /api/settings/summaries';

const calls = (page: Page) => page.evaluate(() => (window as unknown as { calls: string[] }).calls);

test('admin: save sends the form', async ({ mount, page }) => {
  const component = await mount(
    <SummariesSectionStory routes={{ [base]: admin, 'PUT /api/settings/summaries': admin }} />,
  );

  await component.getByRole('button', { name: 'Save' }).click();

  await expect(component.getByText('Saved', { exact: true })).toBeVisible();
  const put = (await calls(page)).find((c) => c.startsWith('PUT /api/settings/summaries '));
  expect(JSON.parse(put!.slice('PUT /api/settings/summaries '.length))).toEqual({
    autoSummarise: true,
    newPeopleMode: 'detect',
    newPeopleTemplateId: null,
  });
});

test('member: sees the AI settings note and the admin, no model fields', async ({ mount }) => {
  const component = await mount(<SummariesSectionStory routes={{ [base]: member }} />);

  const note = component.getByTestId('summary-privacy');
  await expect(note).toContainText('Transcript text for 1 of 3 tasks leaves your network');
  await expect(note).toContainText('Joel');
  await expect(component.getByLabel('Base URL')).toHaveCount(0);
  await expect(component.getByLabel('Model')).toHaveCount(0);
  await expect(component.getByRole('button', { name: 'Save' })).toHaveCount(0);
});

test('your default: switching to Always use sends mine', async ({ mount, page }) => {
  const component = await mount(
    <SummariesSectionStory
      routes={{ [base]: member, 'PUT /api/settings/summaries/mine': member }}
    />,
  );

  await component.getByLabel('Always use', { exact: true }).click();

  await expect
    .poll(async () =>
      (await calls(page)).find((c) => c.startsWith('PUT /api/settings/summaries/mine')),
    )
    .toBeTruthy();
  const put = (await calls(page)).find((c) => c.startsWith('PUT /api/settings/summaries/mine'))!;
  expect(JSON.parse(put.slice('PUT /api/settings/summaries/mine '.length))).toEqual({
    mode: 'fixed',
    templateId: '5b1e0c3a-0000-4a6e-9d10-000000000001',
  });
});

test('backfill: Summarise all, then Stop', async ({ mount, page }) => {
  const component = await mount(
    <SummariesSectionStory
      routes={{
        [base]: admin,
        'POST /api/settings/summaries/backfill': 'summary-settings/backfill-status.json',
      }}
    />,
  );

  await component.getByRole('button', { name: 'Summarise all 38' }).click();
  await expect(component.getByTestId('backfill-label')).toHaveText(
    'Summarising 38 recordings, oldest last.',
  );

  await component.getByRole('button', { name: 'Stop' }).click();
  await expect
    .poll(async () =>
      (await calls(page)).filter((c) => c.startsWith('POST /api/settings/summaries/backfill')),
    )
    .toEqual([
      'POST /api/settings/summaries/backfill {"action":"start"}',
      'POST /api/settings/summaries/backfill {"action":"stop"}',
    ]);
});

test('member: a 403 never shows the admin part', async ({ mount }) => {
  const component = await mount(
    <SummariesSectionStory
      routes={{ [base]: { status: 403, file: 'summary-settings/settings-error.json' } }}
    />,
  );

  await expect(component.getByRole('alert')).toBeVisible();
  await expect(component.getByLabel('Base URL')).toHaveCount(0);
  await expect(component.getByRole('button', { name: 'Save' })).toHaveCount(0);
});

test('privacy note is an info panel with a lock icon', async ({ mount }) => {
  const component = await mount(<SummariesSectionStory routes={{ [base]: admin }} />);

  const note = component.getByTestId('summary-privacy');
  await expect(note.locator('svg')).toHaveCount(1);
});

test('ShouldLinkToAiSettings: admin gets a link, a member plain words, and no endpoint form', async ({
  mount,
}) => {
  const asAdmin = await mount(<SummariesSectionStory routes={{ [base]: admin }} />);

  await expect(asAdmin.getByTestId('summary-models-note')).toContainText('Models are set in');
  await expect(asAdmin.getByRole('link', { name: 'Settings › AI' })).toHaveAttribute(
    'href',
    '/settings/ai',
  );
  await expect(asAdmin.getByLabel('Base URL')).toHaveCount(0);
  await expect(asAdmin.getByRole('button', { name: 'Test connection' })).toHaveCount(0);
});

test('ShouldLinkToAiSettings: a member sees the words without a link', async ({ mount }) => {
  const asMember = await mount(<SummariesSectionStory routes={{ [base]: member }} />);

  await expect(asMember.getByTestId('summary-models-note')).toContainText(
    'Models are set in Settings › AI.',
  );
  await expect(asMember.getByRole('link', { name: 'Settings › AI' })).toHaveCount(0);
});
