import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { SelectionToolbarStory } from './SelectionToolbarStory';
import { STORY_RECORDING } from './storyRecording';

// Selects the first `phrase` found in the element and ends the gesture the way a mouse would.
const select = ({ id, phrase }: { id: string; phrase: string }) => {
  const node = document.getElementById(id)!.firstChild!;
  const start = node.textContent!.indexOf(phrase);
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, start + phrase.length);
  const sel = document.getSelection()!;
  sel.removeAllRanges();
  sel.addRange(range);
  document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
};

// The listeners attach just after mount, so a first selection can be missed: select again until the toolbar shows.
async function selectUntilShown(page: Page, id: string, phrase: string) {
  await expect(async () => {
    await page.evaluate(select, { id, phrase });
    await expect(page.getByRole('toolbar')).toBeVisible({ timeout: 500 });
  }).toPass();
}

test('appears for a selection in the transcript', async ({ mount, page }) => {
  await mount(<SelectionToolbarStory />);

  await selectUntilShown(page, 'transcript', 'cube control');
  await expect(page.getByRole('button', { name: 'Copy' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Always write as…' })).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.getByRole('toolbar')).toHaveCount(0);

  await page.evaluate(select, { id: 'outside', phrase: 'transcript' });
  await expect(page.getByRole('toolbar')).toHaveCount(0);
});

test('Add to vocabulary posts a spelling-only term', async ({ mount, page }) => {
  await mount(<SelectionToolbarStory />);

  await selectUntilShown(page, 'transcript', 'build box');
  await page.getByRole('button', { name: 'Add to vocabulary' }).click();

  await expect(page.getByRole('status')).toContainText('kubectl added.');
  const calls = await page.evaluate(() => window.calls ?? []);
  const post = calls.find((c) => c.startsWith('POST /api/vocabulary '));
  expect(JSON.parse(post!.slice('POST /api/vocabulary '.length))).toEqual({
    list: 'mine',
    writeAs: 'build box',
    heardAs: [],
    note: null,
    source: 'transcript',
    fromRecordingId: STORY_RECORDING,
    cleanUpRecordingIds: [],
  });
});

test('Always write as opens the form with the selection as heard-as', async ({ mount, page }) => {
  await mount(<SelectionToolbarStory isAdmin />);

  await selectUntilShown(page, 'transcript', 'cube control');
  await page.getByRole('button', { name: 'Always write as…' }).click();

  await expect(page.getByRole('dialog', { name: 'Always write as…' })).toBeVisible();
  await expect(page.getByLabel('Heard as')).toHaveValue('cube control');
});
