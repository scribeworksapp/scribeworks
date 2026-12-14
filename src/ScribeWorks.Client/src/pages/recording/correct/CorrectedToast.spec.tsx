import { expect, test } from '@playwright/experimental-ct-react';
import { readFileSync } from 'node:fs';
import type { CorrectionResultView } from '../../../api/correctionsTypes';
import { CorrectedToastStory } from './CorrectedToastStory';

const read = (path: string) =>
  JSON.parse(readFileSync(new URL(`../../../../../contracts/${path}`, import.meta.url), 'utf8'));

const saved = read('corrections/correction-result.json') as CorrectionResultView;
const undone = read('corrections/undo-result.json') as CorrectionResultView;
const withWriteAs: CorrectionResultView = {
  ...saved,
  writeAs: { heardAs: 'cube control', writeAs: 'kubectl' },
};
const withoutWriteAs: CorrectionResultView = { ...saved, writeAs: null };
const undoUrl = `**/api/recordings/rec-1/corrections/${saved.correctionId}/undo`;

test('CorrectedToast_ShowsUndoForTenSeconds', async ({ mount, page }) => {
  await page.clock.install();
  await mount(<CorrectedToastStory result={withoutWriteAs} />);
  await expect(page.getByTestId('corrected-toast')).toHaveCount(0);
  await page.getByRole('button', { name: 'Save a correction' }).click();
  const toast = page.getByTestId('corrected-toast');
  await expect(toast).toContainText('Corrected.');
  await expect(toast.getByRole('button', { name: 'Undo' })).toBeVisible();
  await page.clock.runFor(9_000);
  await expect(toast).toBeVisible();
  await page.clock.runFor(1_500);
  await expect(toast).toHaveCount(0);
});

test('CorrectedToast_Undo_ShowsChangedBack', async ({ mount, page }) => {
  await page.route(undoUrl, (route) => route.fulfill({ status: 200, json: undone }));
  await mount(<CorrectedToastStory result={withoutWriteAs} />);
  await page.getByRole('button', { name: 'Save a correction' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  const toast = page.getByTestId('corrected-toast');
  await expect(toast).toContainText('Changed back.');
  await expect(toast.getByRole('button', { name: 'Undo' })).toHaveCount(0);
  const replaced = (await page.evaluate(() => window.toastPages ?? [])).join();
  expect(replaced).toBe(undone.page.id);
});

test('CorrectedToast_Undo_LineChanged_ShowsPlainWords', async ({ mount, page }) => {
  await page.route(undoUrl, (route) =>
    route.fulfill({ status: 409, json: { error: 'line_changed', currentText: 'x' } }),
  );
  await mount(<CorrectedToastStory result={withoutWriteAs} />);
  await page.getByRole('button', { name: 'Save a correction' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  const toast = page.getByTestId('corrected-toast');
  await expect(toast.getByRole('alert')).toHaveText(
    'This line has changed since, so it can’t be changed back.',
  );
  await expect(toast).not.toContainText('line_changed');
});

test('CorrectedToast_WriteAs_OpensDialogFilledIn', async ({ mount, page }) => {
  await mount(<CorrectedToastStory result={withWriteAs} />);
  await page.getByRole('button', { name: 'Save a correction' }).click();
  await page.getByRole('button', { name: 'Always write it this way?' }).click();
  const dialog = page.getByRole('dialog', { name: 'Always write as…' });
  await expect(dialog.getByLabel('Heard as')).toHaveValue('cube control');
  await expect(dialog.getByRole('textbox', { name: 'Write as' })).toHaveValue('kubectl');
});

test('CorrectedToast_NoWriteAs_HidesAlwaysWrite', async ({ mount, page }) => {
  await mount(<CorrectedToastStory result={withoutWriteAs} />);
  await page.getByRole('button', { name: 'Save a correction' }).click();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Always write it this way?' })).toHaveCount(0);
});

test('CorrectedToast_UnchangedSave_ShowsNothing', async ({ mount, page }) => {
  await mount(
    <CorrectedToastStory
      result={{ ...saved, correctionId: '00000000-0000-0000-0000-000000000000' }}
    />,
  );
  await page.getByRole('button', { name: 'Save a correction' }).click();
  await expect(page.getByTestId('corrected-toast')).toHaveCount(0);
});

test('CorrectedToast_RemovedLine_ShowsLineRemovedWithUndo', async ({ mount, page }) => {
  await mount(<CorrectedToastStory result={withWriteAs} removed />);
  await page.getByRole('button', { name: 'Save a correction' }).click();
  const toast = page.getByTestId('corrected-toast');
  await expect(toast).toContainText('Line removed.');
  await expect(toast).not.toContainText('Corrected.');
  await expect(toast.getByRole('button', { name: 'Undo' })).toBeVisible();
  await expect(toast.getByRole('button', { name: 'Always write it this way?' })).toHaveCount(0);
});

test('CorrectedToast_SecondSave_RestartsTenSeconds', async ({ mount, page }) => {
  await page.clock.install();
  await mount(<CorrectedToastStory result={withoutWriteAs} />);
  const save = page.getByRole('button', { name: 'Save a correction' });
  const toast = page.getByTestId('corrected-toast');
  await save.click();
  await page.clock.runFor(8_000);
  await save.click();
  await page.clock.runFor(9_000);
  await expect(toast).toBeVisible();
  await page.clock.runFor(1_500);
  await expect(toast).toHaveCount(0);
});

test('CorrectedToast_UndoAnswersAfterNewerSave_KeepsNewerToast', async ({ mount, page }) => {
  const newer = { ...saved, correctionId: '7a1b2c3d-0000-4000-8000-00000000abcd' };
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const posts: string[] = [];
  await page.route('**/api/recordings/rec-1/corrections/*/undo', async (route) => {
    posts.push(route.request().url());
    if (posts.length === 1) await gate;
    await route.fulfill({ status: 200, json: undone });
  });
  await mount(<CorrectedToastStory result={withoutWriteAs} newer={newer} />);
  await page.getByRole('button', { name: 'Save a correction' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('button', { name: 'Save a newer correction' }).click();
  release();
  const toast = page.getByTestId('corrected-toast');
  await expect(toast).toContainText('Corrected.');
  await expect(toast).not.toContainText('Changed back.');
  await expect.poll(() => page.evaluate(() => window.toastPages?.length)).toBe(1);
  // The Undo that is still on screen belongs to the newer save, not to the undo row.
  await toast.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => posts.length).toBe(2);
  expect(posts[1]).toContain(`/corrections/${newer.correctionId}/undo`);
});
