import { expect, test } from '@playwright/experimental-ct-react';
import { readFileSync } from 'node:fs';
import type { SummaryCard } from '../../../api/summaryTypes';
import { SummaryCardStory } from './SummaryCardStory';
import { summaryTestIds } from './testIds';

const load = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../../../../../contracts/summaries/${name}.json`, import.meta.url),
      'utf8',
    ),
  ) as SummaryCard;
const error = JSON.parse(
  readFileSync(
    new URL('../../../../../contracts/summaries/error-not-found.json', import.meta.url),
    'utf8',
  ),
) as { error: string };

const id = 'rec-1';
const summaryUrl = `**/api/recordings/${id}/summary`;

test('summary card: ready shows overview, sections and owners', async ({ mount }) => {
  const ready = load('summary-card-ready');
  const component = await mount(
    <SummaryCardStory initial={ready} recordingId={id} onSeek={() => undefined} />,
  );
  await expect(component.getByText(ready.overview!)).toBeVisible();
  for (const section of ready.sections)
    await expect(component.getByRole('heading', { name: section.heading })).toBeVisible();
  await expect(component.getByText('No owner said')).toBeVisible();
  await expect(component.getByText('Marco', { exact: true })).toBeVisible();
});

test('time link seeks the player', async ({ mount }) => {
  const ready = load('summary-card-ready');
  const first = ready.sections[0].items[0];
  const seeks: number[] = [];
  const component = await mount(
    <SummaryCardStory initial={ready} recordingId={id} onSeek={(ms) => seeks.push(ms)} />,
  );
  await component.getByRole('button', { name: first.atLabel! }).first().click();
  expect(seeks).toEqual([first.atMs]);
});

test('fold hides the body', async ({ mount }) => {
  const component = await mount(
    <SummaryCardStory
      initial={load('summary-card-ready')}
      recordingId={id}
      onSeek={() => undefined}
    />,
  );
  await expect(component.getByTestId(summaryTestIds.body)).toBeVisible();
  await component.getByRole('button', { name: 'Hide summary' }).click();
  await expect(component.getByTestId(summaryTestIds.body)).toHaveCount(0);
  await component.getByRole('button', { name: 'Show summary' }).click();
  await expect(component.getByTestId(summaryTestIds.body)).toBeVisible();
});

test('copy puts copyText on the clipboard', async ({ mount, page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const ready = load('summary-card-ready');
  const component = await mount(
    <SummaryCardStory initial={ready} recordingId={id} onSeek={() => undefined} />,
  );
  await component.getByRole('button', { name: 'Copy' }).click();
  await expect(component.getByRole('button', { name: 'Copied as Markdown' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(ready.copyText);
});

test("not set up: admin sees the button, member doesn't", async ({ mount }) => {
  const admin = load('summary-card-not-set-up');
  const adminView = await mount(
    <SummaryCardStory initial={admin} recordingId={id} onSeek={() => undefined} />,
  );
  const link = adminView.getByRole('link', { name: 'Set up summaries' });
  await expect(link).toHaveAttribute('href', '/settings/summaries');
  await adminView.unmount();

  const member = await mount(
    <SummaryCardStory
      initial={{ ...admin, canSetUp: false }}
      recordingId={id}
      onSeek={() => undefined}
    />,
  );
  await expect(member.getByText(admin.stateDetail!)).toBeVisible();
  await expect(member.getByRole('link', { name: 'Set up summaries' })).toHaveCount(0);
});

test('not sure offers the top two', async ({ mount, page }) => {
  const notSure = load('summary-card-not-sure');
  const posted: unknown[] = [];
  await page.route(summaryUrl, (r) => {
    posted.push(r.request().postDataJSON());
    return r.fulfill({ status: 202, json: load('summary-card-running') });
  });
  const component = await mount(
    <SummaryCardStory initial={notSure} recordingId={id} onSeek={() => undefined} />,
  );
  await expect(component.getByText(notSure.notSure!.message)).toBeVisible();
  const [first, second] = notSure.notSure!.choices;
  await expect(component.getByRole('button', { name: first.label })).toBeVisible();
  await expect(component.getByRole('button', { name: second.label })).toBeVisible();
  await component.getByRole('button', { name: second.label }).click();
  await expect(component.getByText('Summarising part 3 of 5')).toBeVisible();
  expect(posted).toEqual([{ templateId: second.templateId }]);
});

test('failed shows the reason and Try again posts', async ({ mount, page }) => {
  const failed = load('summary-card-failed');
  let posts = 0;
  await page.route(summaryUrl, (r) => {
    posts += 1;
    return r.fulfill({ status: 202, json: load('summary-card-running') });
  });
  const component = await mount(
    <SummaryCardStory initial={failed} recordingId={id} onSeek={() => undefined} />,
  );
  await expect(component.getByText(failed.error!)).toBeVisible();
  await component.getByRole('button', { name: 'Try again' }).click();
  await expect(component.getByText('Summarising part 3 of 5')).toBeVisible();
  expect(posts).toBe(1);
});

test("summarise that returns 409 shows the server's words", async ({ mount, page }) => {
  const none = load('summary-card-none');
  await page.route(summaryUrl, (r) => r.fulfill({ status: 409, json: error }));
  const component = await mount(
    <SummaryCardStory initial={none} recordingId={id} onSeek={() => undefined} />,
  );
  await component.getByRole('button', { name: 'Summarise' }).click();
  await expect(component.getByRole('alert')).toHaveText(error.error);
});

test('summary card: tooShort offers Summarise anyway', async ({ mount }) => {
  const none = load('summary-card-none');
  const tooShort: SummaryCard = {
    ...none,
    state: 'tooShort',
    stateLabel: 'Too short',
    stateDetail: '38 words. The transcript says it all.',
  };
  const component = await mount(
    <SummaryCardStory initial={tooShort} recordingId={id} onSeek={() => undefined} />,
  );
  await expect(component.getByText('38 words. The transcript says it all.')).toBeVisible();
  await expect(component.getByRole('button', { name: 'Summarise anyway' })).toBeVisible();
});
