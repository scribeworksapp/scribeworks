import { expect, test } from '@playwright/experimental-ct-react';
import { readFileSync } from 'node:fs';
import type { SummaryCard } from '../../api/summaryTypes';
import { RecordingTitleStory } from './RecordingTitleStory';

const load = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`../../../../contracts/summaries/${name}.json`, import.meta.url), 'utf8'),
  ) as SummaryCard;

const HOOKS = { route: '/recordings/0193c7a1-5d3e-7b21-9c44-6a1e0f2b8d10' };
const suggested = load('summary-card-ready-suggested');
const SUGGESTION = 'Weekly planning: Android beta and the import bug';
const OLD = 'Plaud NOTE · 3 Dec 10:00';

test('owner with a suggestion sees the strip and its three actions', async ({ mount }) => {
  const c = await mount(<RecordingTitleStory card={suggested} />, { hooksConfig: HOOKS });
  await expect(c.getByText('Suggested title from the summary')).toBeVisible();
  await expect(c.getByText(SUGGESTION)).toBeVisible();
  await expect(c.getByRole('button', { name: 'Use this title' })).toBeVisible();
  await expect(c.getByRole('button', { name: 'Edit first' })).toBeVisible();
  await expect(c.getByRole('button', { name: 'Not now' })).toBeVisible();
});

test('a viewer, or a card without a suggestion, sees no strip', async ({ mount }) => {
  const viewer = await mount(<RecordingTitleStory card={suggested} viewer />, {
    hooksConfig: HOOKS,
  });
  await expect(viewer.getByText('Suggested title from the summary')).toHaveCount(0);
  await viewer.unmount();
  const none = await mount(<RecordingTitleStory card={load('summary-card-ready')} />, {
    hooksConfig: HOOKS,
  });
  await expect(none.getByText('Suggested title from the summary')).toHaveCount(0);
  await expect(none.getByRole('heading', { name: OLD })).toBeVisible();
});

test('Use this title renames, shows the toast, and Undo sends the old title', async ({
  mount,
  page,
}) => {
  const c = await mount(<RecordingTitleStory card={suggested} />, { hooksConfig: HOOKS });
  await c.getByRole('button', { name: 'Use this title' }).click();
  await expect(c.getByRole('heading', { name: SUGGESTION })).toBeVisible();
  await expect(c.getByText('Suggested title from the summary')).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText(`Renamed from “${OLD}”`);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => page.evaluate(() => window.saved)).toEqual([SUGGESTION, OLD]);
});

test('Edit first opens the editor with the suggestion; Save renames with the edit', async ({
  mount,
  page,
}) => {
  const c = await mount(<RecordingTitleStory card={suggested} />, { hooksConfig: HOOKS });
  await c.getByRole('button', { name: 'Edit first' }).click();
  const box = c.getByRole('textbox', { name: 'Title' });
  await expect(box).toHaveValue(SUGGESTION);
  await box.fill('Weekly planning');
  await c.getByRole('button', { name: 'Save' }).click();
  await expect(c.getByRole('heading', { name: 'Weekly planning' })).toBeVisible();
  expect(await page.evaluate(() => window.saved)).toEqual(['Weekly planning']);
});

test('Edit first then Cancel brings the strip back', async ({ mount }) => {
  const c = await mount(<RecordingTitleStory card={suggested} />, { hooksConfig: HOOKS });
  await c.getByRole('button', { name: 'Edit first' }).click();
  await expect(c.getByText('Suggested title from the summary')).toHaveCount(0);
  await c.getByRole('button', { name: 'Cancel' }).click();
  await expect(c.getByText('Suggested title from the summary')).toBeVisible();
  await expect(c.getByRole('heading', { name: OLD })).toBeVisible();
});

test('Not now posts the dismiss and hides the strip from the returned card', async ({
  mount,
  page,
}) => {
  const c = await mount(<RecordingTitleStory card={suggested} />, { hooksConfig: HOOKS });
  await c.getByRole('button', { name: 'Not now' }).click();
  await expect(c.getByText('Suggested title from the summary')).toHaveCount(0);
  expect(await page.evaluate(() => window.cards)).toEqual([null]);
  await expect(c.getByRole('heading', { name: OLD })).toBeVisible();
});

test('a failed rename keeps the strip and shows the error', async ({ mount }) => {
  const c = await mount(<RecordingTitleStory card={suggested} rename={false} />, {
    hooksConfig: HOOKS,
  });
  await c.getByRole('button', { name: 'Use this title' }).click();
  await expect(c.getByRole('alert')).toContainText('Could not rename');
  await expect(c.getByText('Suggested title from the summary')).toBeVisible();
});

test('a failed dismiss keeps the strip and shows the error', async ({ mount }) => {
  const c = await mount(<RecordingTitleStory card={suggested} dismiss={{ status: 500 }} />, {
    hooksConfig: HOOKS,
  });
  await c.getByRole('button', { name: 'Not now' }).click();
  await expect(c.getByRole('alert')).toBeVisible();
  await expect(c.getByText('Suggested title from the summary')).toBeVisible();
});

test('the pencil still renames', async ({ mount, page }) => {
  const c = await mount(<RecordingTitleStory card={load('summary-card-ready')} />, {
    hooksConfig: HOOKS,
  });
  await c.getByRole('button', { name: 'Rename' }).click();
  await c.getByRole('textbox', { name: 'Title' }).fill('Mine');
  await c.getByRole('button', { name: 'Save' }).click();
  await expect(c.getByRole('heading', { name: 'Mine' })).toBeVisible();
  expect(await page.evaluate(() => window.saved)).toEqual(['Mine']);
});
