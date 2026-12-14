import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { CorrectStartStory } from './CorrectStartStory';

const TEXT = 'I ran cube control rollout restart last night and the pods came back.';
const THAI = 'ประชุมพรุ่งนี้ก้าวโมงเช้านะครับ';

// Selects the first `phrase` found in the line and ends the gesture the way a mouse would.
const select = ({ phrase }: { phrase: string }) => {
  const node = document.getElementById('line')!.firstChild!;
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
async function selectUntilShown(page: Page, phrase: string) {
  await expect(async () => {
    await page.evaluate(select, { phrase });
    await expect(page.getByRole('toolbar')).toBeVisible({ timeout: 500 });
  }).toPass();
}

const box = (page: Page) => page.getByRole('textbox', { name: 'Correct this line' });
const selected = (page: Page) =>
  box(page).evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd]);

test('SelectionToolbar_WhenCanCorrect_ShowsCorrectFirst', async ({ mount, page }) => {
  await mount(<CorrectStartStory />);

  await selectUntilShown(page, 'cube control');
  const buttons = page.getByRole('toolbar').getByRole('button');
  await expect(buttons.first()).toHaveText('Correct');
  await buttons.first().click();

  await expect(box(page)).toBeFocused();
  expect(await selected(page)).toEqual([6, 18]);
});

test('SelectionToolbar_InChanges_HasNoCorrect', async ({ mount, page }) => {
  await mount(<CorrectStartStory view="changes" />);

  await selectUntilShown(page, 'cube control');
  await expect(page.getByRole('button', { name: 'Copy' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Correct', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Correct this line' })).toHaveCount(0);
});

test('SelectionToolbar_WhenCannotCorrect_HasNoCorrect', async ({ mount, page }) => {
  await mount(<CorrectStartStory canCorrect={false} />);

  await selectUntilShown(page, 'cube control');
  await expect(page.getByRole('button', { name: 'Copy' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Correct', exact: true })).toHaveCount(0);
  await page.getByTestId('row').hover();
  await expect(page.getByRole('button', { name: 'Correct this line' })).toHaveCount(0);
});

test('CorrectButton_OnHoverOrFocus_StartsFromLine', async ({ mount, page }) => {
  await mount(<CorrectStartStory />);
  const button = page.getByRole('button', { name: 'Correct this line' });

  // Hidden until the line is hovered or has focus, and then it takes no click from the line below.
  await expect(button).toHaveCSS('opacity', '0');
  await page.locator('#line').hover();
  await expect(button).toHaveCSS('opacity', '1');
  await button.click();

  await expect(box(page)).toBeFocused();
  // A whole line puts the caret at its end.
  expect(await selected(page)).toEqual([TEXT.length, TEXT.length]);
  expect(await page.evaluate(() => window.startEvents ?? [])).toEqual([]);
});

test('CorrectButton_OnFocus_ShowsAndKeyboardStarts', async ({ mount, page }) => {
  await mount(<CorrectStartStory />);
  const button = page.getByRole('button', { name: 'Correct this line' });

  await button.focus();
  await expect(button).toHaveCSS('opacity', '1');
  await page.keyboard.press('Enter');

  await expect(box(page)).toBeFocused();
});

test('CorrectButton_WhenBoxCloses_FocusReturnsToTheRow', async ({ mount, page }) => {
  await mount(<CorrectStartStory />);

  await page.locator('#line').hover();
  await page.getByRole('button', { name: 'Correct this line' }).click();
  await expect(box(page)).toBeFocused();
  await page.keyboard.press('Escape');

  await expect(box(page)).toHaveCount(0);
  await expect(page.getByTestId('row')).toBeFocused();
});

test('LineClick_StillPlays', async ({ mount, page }) => {
  await mount(<CorrectStartStory />);

  await page.locator('#line').click();
  await expect(box(page)).toHaveCount(0);
  expect(await page.evaluate(() => window.startEvents ?? [])).toEqual(['play']);
});

test('CleanupRunning_ShowsWaitLabelAndNoCorrect', async ({ mount, page }) => {
  await mount(
    <CorrectStartStory
      canCorrect={false}
      waitLabel="Cleaning up… You can correct lines when it's done."
    />,
  );

  await expect(page.getByText(/^Cleaning up/)).toHaveText(
    "Cleaning up… You can correct lines when it's done.",
  );
  await selectUntilShown(page, 'cube control');
  await expect(page.getByRole('button', { name: 'Correct', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Correct this line' })).toHaveCount(0);
});

test('Thai_DragSelection_StartsCorrection', async ({ mount, page }) => {
  await mount(<CorrectStartStory view="raw" text={THAI} />);

  await selectUntilShown(page, 'ก้าวโมง');
  await page.getByRole('toolbar').getByRole('button', { name: 'Correct', exact: true }).click();

  await expect(box(page)).toBeFocused();
  const start = THAI.indexOf('ก้าวโมง');
  expect(await selected(page)).toEqual([start, start + 'ก้าวโมง'.length]);
});

test('Thai_LineButton_StartsCorrection', async ({ mount, page }) => {
  await mount(<CorrectStartStory view="raw" text={THAI} />);

  await page.locator('#line').hover();
  await page.getByRole('button', { name: 'Correct this line' }).click();

  await expect(box(page)).toHaveValue(THAI);
});

test('CorrectButton_WhenSelectingAcrossLines_HoldsNoCorrectText', async ({ mount, page }) => {
  await mount(<CorrectStartStory />);

  const text = await page.evaluate(() => {
    const range = document.createRange();
    range.selectNodeContents(document.getElementById('transcript')!);
    const sel = document.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
    return sel.toString();
  });
  expect(text).toContain('came back.');
  expect(text).toContain('The health check');
  expect(text).not.toContain('Correct');
});

test('CorrectButton_WhenNotJoined_AddsNoElement', async ({ mount, page }) => {
  await mount(<CorrectStartStory canCorrect={false} />);

  // The line sits directly in its paragraph, as it does today (D10).
  expect(await page.locator('#line').evaluate((el) => el.parentElement?.tagName)).toBe('P');
});
