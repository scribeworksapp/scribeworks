import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { loadCleanup } from '../cleanup/testLoad';
import { CorrectCleanStory } from './CorrectCleanStory';

const ready = loadCleanup('cleanup-ready');
const keptRaw = loadCleanup('cleanup-kept-raw');
// "We deploy it with kubectl on the Halyard cluster." has fixes at 18-25 and 33-40.
const FIRST = ready.segments![0].text;
const SECOND = ready.segments![1].text;

const box = (page: Page) => page.getByRole('textbox', { name: 'Correct this line' });
const selected = (page: Page) =>
  box(page).evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd]);
const events = (page: Page) => page.evaluate(() => window.cleanEvents ?? []);

// Selects from `from` (a text node picked by its text) to `to`, and ends the gesture the way a mouse would.
const selectBetween = ({
  fromText,
  fromOffset,
  toText,
  toOffset,
}: {
  fromText: string;
  fromOffset: number;
  toText: string;
  toOffset: number;
}) => {
  const find = (needle: string) => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode())
      if (n.textContent === needle && !n.parentElement?.closest('[role="tooltip"]')) return n;
    throw new Error(`no text node ${needle}`);
  };
  const range = document.createRange();
  range.setStart(find(fromText), fromOffset);
  range.setEnd(find(toText), toOffset);
  const sel = document.getSelection()!;
  sel.removeAllRanges();
  sel.addRange(range);
  document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
};

// The listeners attach just after mount, so a first selection can be missed: select again until the toolbar shows.
async function selectUntilShown(page: Page, args: Parameters<typeof selectBetween>[0]) {
  await expect(async () => {
    await page.evaluate(selectBetween, args);
    await expect(page.getByRole('toolbar')).toBeVisible({ timeout: 500 });
  }).toPass();
}

test('Clean_LineClick_StillPlaysAndOpensNoBox', async ({ mount, page }) => {
  await mount(<CorrectCleanStory cleanup={ready} />);

  await page.getByText('Then we looked at the numbers again.').click();
  expect(await events(page)).toEqual(['seek:27000']);
  await expect(box(page)).toHaveCount(0);
});

test('Clean_HoverCorrect_OpensTheBoxOnThatSentence', async ({ mount, page }) => {
  await mount(<CorrectCleanStory cleanup={ready} />);
  const sentence = page.getByTestId('cleanup-sentence').nth(1);

  await sentence.hover();
  await page.getByRole('button', { name: 'Correct this line' }).nth(1).click();

  await expect(box(page)).toHaveCount(1);
  await expect(box(page)).toHaveValue(SECOND);
  expect(await events(page)).toEqual([]);
});

test('Clean_SelectionAcrossAFixAndItsCard_CountsOnlyTheLine', async ({ mount, page }) => {
  await mount(<CorrectCleanStory cleanup={ready} />);
  // The card of a fix that is open sits inside the sentence: its words are not the line's.
  await page.getByTestId('cleanup-vocab-fix').first().focus();
  await expect(page.getByRole('tooltip')).toBeVisible();

  await selectUntilShown(page, {
    fromText: 'kubectl',
    fromOffset: 0,
    toText: ' on the ',
    toOffset: 3,
  });
  await page.getByRole('toolbar').getByRole('button', { name: 'Correct', exact: true }).click();

  await expect(box(page)).toHaveValue(FIRST);
  expect(await selected(page)).toEqual([18, 28]);
});

test('Clean_DoubleClickAfterFixAndFindMarks_SelectsThatWord', async ({ mount, page }) => {
  await mount(<CorrectCleanStory cleanup={ready} matches={[{ segment: 0, start: 3, end: 9 }]} />);
  await expect(page.locator('mark')).toHaveText('deploy');

  await expect(async () => {
    const sentence = page.getByTestId('cleanup-sentence').first();
    const size = (await sentence.boundingBox())!;
    // Near the right end of the sentence, on "cluster".
    await sentence.dblclick({ position: { x: size.width - 14, y: size.height / 2 } });
    await expect(page.getByRole('toolbar')).toBeVisible({ timeout: 500 });
  }).toPass();
  const buttons = page.getByRole('toolbar').getByRole('button');
  await expect(buttons.first()).toHaveText('Correct');
  await buttons.first().click();

  expect(await selected(page)).toEqual([41, 48]);
});

test('Clean_KeptRawLabel_IsNotPartOfTheLine', async ({ mount, page }) => {
  const kept = keptRaw.segments!.find((s) => s.keptRaw)!;
  await mount(<CorrectCleanStory cleanup={keptRaw} />);

  // From "numbers" to the end of the sentence, label included.
  await selectUntilShown(page, {
    fromText: kept.text,
    fromOffset: kept.text.indexOf('numbers'),
    toText: 'kept raw',
    toOffset: 8,
  });
  await page.getByRole('toolbar').getByRole('button', { name: 'Correct', exact: true }).click();

  const start = kept.text.indexOf('numbers');
  expect(await selected(page)).toEqual([start, kept.text.length]);
});

test('Clean_SelectionAcrossTwoLines_DoesNotHoldTheWordCorrect', async ({ mount, page }) => {
  await mount(<CorrectCleanStory cleanup={ready} />);

  const text = await page.evaluate(() => {
    const sentences = document.querySelectorAll('[data-testid="cleanup-sentence"]');
    const range = document.createRange();
    range.setStartBefore(sentences[0]);
    range.setEndAfter(sentences[1]);
    const sel = document.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
    return sel.toString();
  });
  expect(text).toContain('Halyard cluster.');
  expect(text).toContain('Priya moved');
  expect(text).not.toContain('Correct');
});

test('Clean_WhenNotJoined_LinesHaveNoWrapper', async ({ mount, page }) => {
  await mount(<CorrectCleanStory cleanup={ready} canCorrect={false} />);

  await expect(page.locator('.group')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Correct this line' })).toHaveCount(0);
});
