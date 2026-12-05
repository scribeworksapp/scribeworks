import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright';
import type { RecordingPage, SpeakerNames } from '../../../../api/recordingsTypes';
import { goldenFile, goldenRecordingId, type GoldenName } from '../goldens';
import { SpeakersStory } from '../SpeakersStory';
import { testIds } from '../testIds';

// Same viewport and scale as the other design-parity specs, so baselines pair with design/scr-5-speakers/png.
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

const read = <T,>(file: string) =>
  JSON.parse(
    readFileSync(new URL(`../../../../../../contracts/${file}`, import.meta.url), 'utf8'),
  ) as T;
const golden = (name: GoldenName) => read<RecordingPage>(goldenFile(name));
const done = golden('speakers');
const names = read<SpeakerNames>('speakers/speaker-names.json');
const route = { hooksConfig: { route: `/recordings/${goldenRecordingId}` } };
const base = `**/api/recordings/${goldenRecordingId}`;
const unnamed = done.speakers.rows.find((row) => row.name === null)!;

async function serve(page: Page, view: RecordingPage = done) {
  await page.route(base, (r) =>
    r.request().method() === 'GET' ? r.fulfill({ json: view }) : r.fallback(),
  );
  await page.route('**/api/speaker-names*', (r) => r.fulfill({ json: names }));
  await page.route(`${base}/speakers/*/merge`, (r) => r.fulfill({ json: view }));
}

const lineBox = (component: Locator, index: number) =>
  component.getByRole('checkbox', { name: `Select line ${index}` });

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`design parity: speakers dialogs (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test(`w7-name-a-speaker (${scheme})`, async ({ mount, page }) => {
      await serve(page);
      const component = await mount(<SpeakersStory />, route);
      await component
        .getByTestId(testIds.speakersCard)
        .locator(`[data-speaker-id="${unnamed.id}"]`)
        .getByRole('button', { name: 'Name…' })
        .click();
      const dialog = component.getByTestId(testIds.nameDialog);
      await expect(dialog).toContainText(names.names[0].name);
      await expect(page).toHaveScreenshot(`w7-name-a-speaker-${scheme}.png`);
    });

    test(`w8-merge-two-speakers (${scheme})`, async ({ mount, page }) => {
      await serve(page);
      const component = await mount(<SpeakersStory />, route);
      const item = component
        .getByTestId(testIds.speakersCard)
        .locator(`[data-speaker-id="${unnamed.id}"]`);
      await item.hover();
      await item.getByRole('button', { name: `Actions for ${unnamed.label}` }).click();
      await item.getByRole('menuitem', { name: /Merge/ }).click();
      await expect(component.getByTestId(testIds.mergePreview)).toBeVisible();
      await expect(page).toHaveScreenshot(`w8-merge-two-speakers-${scheme}.png`);
    });

    test(`w8-undo-toast (${scheme})`, async ({ mount, page }) => {
      await serve(page);
      const component = await mount(<SpeakersStory />, route);
      const item = component
        .getByTestId(testIds.speakersCard)
        .locator(`[data-speaker-id="${unnamed.id}"]`);
      await item.hover();
      await item.getByRole('button', { name: `Actions for ${unnamed.label}` }).click();
      await item.getByRole('menuitem', { name: /Merge/ }).click();
      await component.getByRole('button', { name: /^Merge into/ }).click();
      await expect(component.getByTestId(testIds.undoMergeToast)).toBeVisible();
      await expect(page).toHaveScreenshot(`w8-undo-toast-${scheme}.png`);
    });

    test(`w9-move-lines (${scheme})`, async ({ mount, page }) => {
      await serve(page);
      const component = await mount(<SpeakersStory />, route);
      const [a, b, c] = done.segments;
      await lineBox(component, a.index).click({ force: true });
      await lineBox(component, b.index).click({ force: true });
      await lineBox(component, c.index).click({ force: true });
      const bar = component.getByTestId(testIds.selectionBar);
      await expect(bar).toContainText('3 lines');
      await bar.getByRole('button', { name: 'Move to ▾' }).click();
      await expect(bar.getByRole('menu')).toBeVisible();
      await expect(page).toHaveScreenshot(`w9-move-lines-${scheme}.png`);
    });

    test(`w10-split-a-line (${scheme})`, async ({ mount, page }) => {
      await serve(page);
      const component = await mount(<SpeakersStory />, route);
      const line = done.segments.find((s) => s.index === 8)!;
      // Right-click on a word of the line, wherever its text nodes break.
      const point = await component.getByText(line.text).evaluate((el, target) => {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const at = (node.textContent ?? '').indexOf(target);
          if (at === -1) continue;
          const range = document.createRange();
          range.setStart(node, at + 1);
          range.setEnd(node, at + 2);
          const rect = range.getBoundingClientRect();
          return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
        }
        throw new Error(`no ${target}`);
      }, 'leave');
      await page.mouse.click(point.x, point.y, { button: 'right' });
      const menu = component.getByTestId(testIds.splitMenu);
      await expect(menu).toBeVisible();
      await expect(page).toHaveScreenshot(`w10-split-a-line-${scheme}.png`);
    });

    test(`s15-identify-again (${scheme})`, async ({ mount, page }) => {
      await serve(page);
      const component = await mount(<SpeakersStory />, route);
      await component
        .getByTestId(testIds.speakersCard)
        .getByRole('button', { name: 'Identify again' })
        .click();
      await expect(
        component.getByRole('dialog', { name: 'Identify speakers again?' }),
      ).toBeVisible();
      await expect(page).toHaveScreenshot(`s15-identify-again-${scheme}.png`);
    });
  });
}

async function openMerge(component: Locator) {
  const item = component
    .getByTestId(testIds.speakersCard)
    .locator(`[data-speaker-id="${unnamed.id}"]`);
  await item.hover();
  await item.getByRole('button', { name: `Actions for ${unnamed.label}` }).click();
  await item.getByRole('menuitem', { name: /Merge/ }).click();
  return component.getByTestId(testIds.mergeDialog);
}

test('Merge_ShouldBeModalTrapTabAndCloseOnBackdropOrEscape', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<SpeakersStory />, route);
  const dialog = await openMerge(component);
  await expect(dialog).toHaveAttribute('aria-modal', 'true');
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press('Tab');
  await expect(dialog.locator(':focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  const again = await openMerge(component);
  await page.mouse.click(5, 5);
  await expect(again).toHaveCount(0);
});

test('Name_ShouldBeAPopoverWithoutBackdropAndCloseOnEscapeOrOutsidePress', async ({
  mount,
  page,
}) => {
  await serve(page);
  const component = await mount(<SpeakersStory />, route);
  const open = async () => {
    await component
      .getByTestId(testIds.speakersCard)
      .locator(`[data-speaker-id="${unnamed.id}"]`)
      .getByRole('button', { name: 'Name…' })
      .click();
    return component.getByTestId(testIds.nameDialog);
  };
  let dialog = await open();
  await expect(dialog).toHaveAttribute('role', 'dialog');
  await expect(dialog).not.toHaveAttribute('aria-modal');
  await expect(dialog.getByRole('textbox')).toBeFocused();
  await expect(page.locator('[data-modal-backdrop]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  dialog = await open();
  await page.mouse.click(5, 5);
  await expect(dialog).toHaveCount(0);
});

test('IdentifyAgain_ShouldBeAnInlineCardWithoutBackdropAndReturnFocus', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<SpeakersStory />, route);
  const opener = component
    .getByTestId(testIds.speakersCard)
    .getByRole('button', { name: 'Identify again' });
  await opener.click();
  const dialog = component.getByRole('dialog', { name: 'Identify speakers again?' });
  await expect(dialog).not.toHaveAttribute('aria-modal');
  await expect(page.locator('[data-modal-backdrop]')).toHaveCount(0);
  await expect(dialog.getByLabel('Keep my names and fixes')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('Split_Menu_ShouldBeModalTrapTabAndLeaveArrowsToTheWordList', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<SpeakersStory />, route);
  const line = done.segments.find((s) => s.index === 8)!;
  await component.getByText(line.text).focus();
  await page.keyboard.press('ContextMenu');
  const menu = component.getByTestId(testIds.splitMenu);
  await expect(menu).toHaveAttribute('aria-modal', 'true');
  // No caret, so the word list shows; arrow keys there change the option instead of moving between menu items.
  const picker = menu.getByRole('combobox').first();
  await picker.focus();
  await page.keyboard.press('ArrowDown');
  await expect(picker).toBeFocused();
  await expect(picker).not.toHaveValue('');
  // Tab never leaves the menu.
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    await expect(menu.locator(':focus')).toHaveCount(1);
  }
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
});

test('MoveMenu_ShouldTakeArrowKeysAndCloseOnOutsidePressOrEscape', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<SpeakersStory />, route);
  await lineBox(component, done.segments[0].index).click({ force: true });
  const bar = component.getByTestId(testIds.selectionBar);
  const trigger = bar.getByRole('button', { name: 'Move to ▾' });
  await trigger.click();
  const items = bar.getByRole('menuitem');
  await expect(items.first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(items.nth(1)).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(items.last()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(bar.getByRole('menu')).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.mouse.click(5, 5);
  await expect(bar.getByRole('menu')).toHaveCount(0);
});
