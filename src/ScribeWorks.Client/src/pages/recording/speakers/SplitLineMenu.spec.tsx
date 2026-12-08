import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright';
import type { RecordingPage } from '../../../api/recordingsTypes';
import { goldenFile, goldenRecordingId, type GoldenName } from './goldens';
import { SpeakersStory } from './SpeakersStory';
import { testIds } from './testIds';

function readGolden(name: GoldenName): RecordingPage {
  return JSON.parse(
    readFileSync(new URL(`../../../../../contracts/${goldenFile(name)}`, import.meta.url), 'utf8'),
  ) as RecordingPage;
}

const route = { hooksConfig: { route: `/recordings/${goldenRecordingId}` } };
const done = readGolden('speakers');
const identifying = readGolden('identifying');
const line = done.segments.find((s) => s.index === 8)!; // Mara: "Most of them leave on the microphone prompt, …"
const mara = done.speakers.rows.find((r) => r.id === line.speakerId)!;
const dev = done.speakers.rows.find((r) => r.name === 'Dev Patel')!;
const splitPath = `**/api/recordings/${goldenRecordingId}/segments/${line.index}/split`;
const movePath = `**/api/recordings/${goldenRecordingId}/segments/move`;

async function serve(page: Page, view: RecordingPage = done) {
  await page.route(`**/api/recordings/${goldenRecordingId}`, (r) =>
    r.request().method() === 'GET' ? r.fulfill({ json: view }) : r.fallback(),
  );
}

// Right-click in the middle of a word of the line, wherever the line's text nodes happen to break.
async function rightClickWord(page: Page, component: Locator, word: string) {
  const box = await component.getByText(line.text).evaluate((el, target) => {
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
  }, word);
  await page.mouse.click(box.x, box.y, { button: 'right' });
}

const menuOf = (component: Locator) => component.getByTestId(testIds.splitMenu);

test('Split_ContextMenuOnAWord_ShouldOfferSplitBeforeThatWord', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<SpeakersStory />, route);

  await rightClickWord(page, component, 'leave');

  const menu = menuOf(component);
  await expect(menu).toHaveAttribute('data-index', String(line.index));
  await expect(menu.getByRole('menuitem', { name: 'Split line before “leave”' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Move this line to' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Play from here' })).toBeVisible();
  await expect(
    menu.getByRole('button', { name: /After the split, the second part is/ }),
  ).toBeVisible();
});

test('Split_WhenTheFindHighlightSplitsTheText_ShouldStillFindTheWord', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<SpeakersStory />, route);
  await component.getByLabel('Find in transcript').fill('them');

  await rightClickWord(page, component, 'prompt');

  await expect(
    menuOf(component).getByRole('menuitem', {
      name: 'Split line before “prompt,”'.replace(',”', '”'),
    }),
  ).toBeVisible();
});

test('Split_PickASpeaker_ShouldPostAtCharAndApply', async ({ mount, page }) => {
  await serve(page);
  const posted: unknown[] = [];
  await page.route(splitPath, (r) => {
    posted.push(r.request().postDataJSON());
    return r.fulfill({ json: readGolden('one-speaker') });
  });
  const component = await mount(<SpeakersStory />, route);
  await rightClickWord(page, component, 'leave');
  const menu = menuOf(component);

  await menu.getByRole('button', { name: /After the split, the second part is/ }).click();
  await menu.getByRole('option', { name: dev.label }).click();
  await menu.getByRole('menuitem', { name: 'Split line before “leave”' }).click();

  await expect
    .poll(() => posted)
    .toEqual([{ atChar: line.text.indexOf('leave'), toSpeakerId: dev.id }]);
  await expect(menu).toHaveCount(0);
  await expect(component.getByTestId(testIds.speakersCard)).toContainText('One speaker');
});

test('Split_NewSpeaker_ShouldSendNullAsToSpeakerId', async ({ mount, page }) => {
  await serve(page);
  const posted: unknown[] = [];
  await page.route(splitPath, (r) => {
    posted.push(r.request().postDataJSON());
    return r.fulfill({ json: done });
  });
  const component = await mount(<SpeakersStory />, route);
  await rightClickWord(page, component, 'leave');
  const menu = menuOf(component);

  await menu.getByRole('button', { name: /After the split, the second part is/ }).click();
  await menu.getByRole('option', { name: 'New speaker' }).click();
  await menu.getByRole('menuitem', { name: 'Split line before “leave”' }).click();

  await expect
    .poll(() => posted)
    .toEqual([{ atChar: line.text.indexOf('leave'), toSpeakerId: null }]);
});

test('Split_MoveThisLineTo_ShouldMoveThatOneLine', async ({ mount, page }) => {
  await serve(page);
  const posted: unknown[] = [];
  await page.route(movePath, (r) => {
    posted.push(r.request().postDataJSON());
    return r.fulfill({ json: done });
  });
  const component = await mount(<SpeakersStory />, route);
  await rightClickWord(page, component, 'leave');
  const menu = menuOf(component);

  await menu.getByRole('menuitem', { name: 'Move this line to' }).click();
  await expect(menu.getByRole('menuitem', { name: mara.label })).toHaveCount(0);
  await menu.getByRole('menuitem', { name: dev.label }).click();

  await expect.poll(() => posted).toEqual([{ indexes: [line.index], toSpeakerId: dev.id }]);
  await expect(menu).toHaveCount(0);
});

test('Split_OnTheFirstWord_ShouldOfferNoSplit', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<SpeakersStory />, route);

  await rightClickWord(page, component, 'Most');

  const menu = menuOf(component);
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: /Split line before/ })).toHaveCount(0);
  await expect(menu.getByRole('menuitem', { name: 'Move this line to' })).toBeVisible();
});

test('Split_PlayFromHere_ShouldSeekToTheLine', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<SpeakersStory />, route);
  await component.locator('audio').evaluate((a: HTMLAudioElement) => {
    a.play = () => Promise.resolve();
  });
  await rightClickWord(page, component, 'leave');

  await menuOf(component).getByRole('menuitem', { name: 'Play from here' }).click();

  expect(
    await component.locator('audio').evaluate((a: HTMLAudioElement) => a.currentTime),
  ).toBeCloseTo(line.startMs / 1000, 1);
  await expect(menuOf(component)).toHaveCount(0);
});

for (const [status, error, words] of [
  [409, 'speakers_busy', 'being identified'],
  [400, 'invalid_request', 'can’t be split or moved'],
] as const) {
  test(`Split_WhenTheServerSays409Or400_ShouldShowAMessageInWords (${status})`, async ({
    mount,
    page,
  }) => {
    await serve(page);
    await page.route(splitPath, (r) => r.fulfill({ status, json: { error } }));
    const component = await mount(<SpeakersStory />, route);
    await rightClickWord(page, component, 'leave');
    const menu = menuOf(component);

    await menu.getByRole('menuitem', { name: 'Split line before “leave”' }).click();

    await expect(menu.getByRole('alert')).toContainText(words);
    await expect(menu.getByRole('alert')).not.toContainText(error);
    await expect(menu).toBeVisible();
  });
}

test('Split_WhenNotDone_ShouldLeaveTheBrowsersOwnMenu', async ({ mount, page }) => {
  await serve(page, identifying);
  const component = await mount(<SpeakersStory />, route);
  await component.getByText(line.text).waitFor();
  await page.evaluate(() => {
    (window as unknown as { prevented: boolean[] }).prevented = [];
    document.addEventListener('contextmenu', (e) =>
      (window as unknown as { prevented: boolean[] }).prevented.push(e.defaultPrevented),
    );
  });

  await component.getByText(line.text).click({ button: 'right' });

  expect(
    await page.evaluate(() => (window as unknown as { prevented: boolean[] }).prevented),
  ).toEqual([false]);
  await expect(menuOf(component)).toHaveCount(0);
});

test('Split_FromTheKeyboard_ShouldOpenWithAWordPickerCloseOnEscapeAndReturnFocus', async ({
  mount,
  page,
}) => {
  await serve(page);
  const posted: unknown[] = [];
  await page.route(splitPath, (r) => {
    posted.push(r.request().postDataJSON());
    return r.fulfill({ json: done });
  });
  const component = await mount(<SpeakersStory />, route);
  const text = component.getByText(line.text);
  await text.focus();

  await page.keyboard.press('ContextMenu');

  const menu = menuOf(component);
  await expect(menu).toHaveAttribute('data-via', 'key');
  await expect(page.getByRole('dialog', { name: /Line actions/ })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Move this line to' })).toBeVisible();
  await menu
    .getByRole('combobox', { name: 'Split line before' })
    .selectOption({ label: 'microphone' });
  await expect(
    menu.getByRole('menuitem', { name: 'Split line before “microphone”' }),
  ).toBeVisible();
  await menu.getByRole('menuitem', { name: 'Split line before “microphone”' }).click();
  await expect.poll(() => posted).toHaveLength(1);
  // The reply closes the menu and gives the line its focus back; only then is it safe to open another.
  await expect(menu).toHaveCount(0);
  await expect(text).toBeFocused();

  await text.focus();
  await page.keyboard.press('ContextMenu');
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');

  await expect(menu).toHaveCount(0);
  await expect(text).toBeFocused();
});

test('Split_AfterALongPress_ShouldNotAlsoSeekToTheLine', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<SpeakersStory />, route);
  const text = component.getByText(line.text);
  await text.dispatchEvent('pointerdown', { pointerType: 'touch' });
  await expect(menuOf(component)).toHaveAttribute('data-via', 'longpress', { timeout: 2000 });

  await text.dispatchEvent('pointerup', { pointerType: 'touch' });
  await text.dispatchEvent('click');

  expect(await component.locator('audio').evaluate((a: HTMLAudioElement) => a.currentTime)).toBe(0);
  await expect(menuOf(component)).toBeVisible();
});

test('Split_WhenAnotherMenuOpensBeforeTheReplyArrives_ShouldKeepTheNewMenuOpen', async ({
  mount,
  page,
}) => {
  await serve(page);
  let reply: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (reply = resolve));
  await page.route(splitPath, async (r) => {
    await held;
    await r.fulfill({ json: done });
  });
  const component = await mount(<SpeakersStory />, route);
  const text = component.getByText(line.text);
  await text.focus();
  await page.keyboard.press('ContextMenu');
  await menuOf(component)
    .getByRole('combobox', { name: 'Split line before' })
    .selectOption({ label: 'microphone' });
  await menuOf(component).getByRole('menuitem', { name: 'Split line before “microphone”' }).click();
  await text.focus();
  await page.keyboard.press('ContextMenu');
  await expect(menuOf(component)).toBeVisible();

  reply();
  await page.waitForTimeout(300);

  await expect(menuOf(component)).toBeVisible();
});

test('Split_ShouldShowAnIconOnEachMenuItem', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<SpeakersStory />, route);
  await rightClickWord(page, component, 'leave');
  const menu = menuOf(component);

  await expect(menu.getByTestId('split-icon')).toBeVisible();
  await expect(menu.getByTestId('move-line-icon')).toBeVisible();
  await expect(menu.getByTestId('play-from-icon')).toBeVisible();
});

test('Split_SecondPartPicker_ShouldBeAKeyboardListboxWithAvatars', async ({ mount, page }) => {
  await serve(page);
  const posted: unknown[] = [];
  await page.route(splitPath, (r) => {
    posted.push(r.request().postDataJSON());
    return r.fulfill({ json: done });
  });
  const component = await mount(<SpeakersStory />, route);
  await rightClickWord(page, component, 'leave');
  const menu = menuOf(component);
  const picker = menu.getByTestId('second-part-picker');
  await expect(picker.getByRole('img')).toBeVisible();
  await expect(menu.locator('select')).toHaveCount(0);

  await picker.focus();
  await page.keyboard.press('ArrowDown');
  const listbox = menu.getByRole('listbox', { name: 'After the split, the second part is' });
  await expect(listbox).toBeVisible();
  await expect(listbox.getByRole('option').first().getByRole('img')).toBeVisible();
  const focused = listbox.locator('[role="option"]:focus');
  await expect(focused).toHaveCount(1);
  const before = await focused.textContent();
  await page.keyboard.press('ArrowDown');
  await expect(focused).not.toHaveText(before ?? '');
  const picked = (await focused.textContent()) ?? '';
  await page.keyboard.press('Enter');

  await expect(listbox).toHaveCount(0);
  await expect(picker).toBeFocused();
  await expect(picker).toContainText(picked);
  await menu.getByRole('menuitem', { name: 'Split line before “leave”' }).click();
  await expect
    .poll(() => posted)
    .toEqual([{ atChar: line.text.indexOf('leave'), toSpeakerId: expect.any(String) }]);
  const body = posted[0] as { toSpeakerId: string };
  const chosen = done.speakers.rows.find((r) => picked.includes(r.label));
  expect(chosen).toBeDefined();
  expect(body.toSpeakerId).toBe(chosen!.id);
});

test('Split_ListboxEscape_ShouldCloseOnlyTheListAndFocusThePicker', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<SpeakersStory />, route);
  await rightClickWord(page, component, 'leave');
  const menu = menuOf(component);
  const picker = menu.getByTestId('second-part-picker');
  await picker.focus();
  await page.keyboard.press('ArrowDown');
  const listbox = menu.getByRole('listbox');
  await expect(listbox).toBeVisible();

  await page.keyboard.press('Escape');

  await expect(listbox).toHaveCount(0);
  await expect(menu).toBeVisible();
  await expect(picker).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
});

for (const key of ['Tab', 'Shift+Tab']) {
  test(`Split_ListboxTab_ShouldStayInsideTheDialog (${key})`, async ({ mount, page }) => {
    await serve(page);
    const component = await mount(<SpeakersStory />, route);
    await rightClickWord(page, component, 'leave');
    const menu = menuOf(component);
    const picker = menu.getByTestId('second-part-picker');
    await picker.focus();
    await page.keyboard.press('ArrowDown');
    await expect(menu.getByRole('listbox')).toBeVisible();

    await page.keyboard.press(key);

    await expect(menu.getByRole('listbox')).toHaveCount(0);
    await expect(menu).toBeVisible();
    await expect(picker).toBeFocused();
  });
}

test('Split_With12Speakers_ShouldKeepEveryOptionReachableInsideTheViewport', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const rows = Array.from({ length: 12 }, (_, i) => {
    const base = done.speakers.rows[i % done.speakers.rows.length];
    return i < done.speakers.rows.length
      ? base
      : { ...base, id: `extra-${i}`, number: i + 1, label: `Speaker ${i + 1}`, name: null };
  });
  await serve(page, { ...done, speakers: { ...done.speakers, rows } });
  const component = await mount(<SpeakersStory />, route);
  await rightClickWord(page, component, 'leave');
  const menu = menuOf(component);
  await menu.getByTestId('second-part-picker').click();
  const options = menu.getByRole('option');
  await expect(options).toHaveCount(13);

  await options.last().scrollIntoViewIfNeeded();
  await expect(options.last()).toBeInViewport();
  const box = (await menu.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(900);
});

test('Split_ShouldUnderlineTheSecondPartWithADottedLine', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<SpeakersStory />, route);
  await rightClickWord(page, component, 'leave');
  await expect(menuOf(component)).toBeVisible();

  const marked = await page.evaluate(() => CSS.highlights.get('split-part')?.size ?? 0);
  expect(marked).toBe(1);
  const text = await page.evaluate(() => {
    const range = [...(CSS.highlights.get('split-part') ?? [])][0] as Range;
    return range.toString();
  });
  expect(text).toBe(line.text.slice(line.text.indexOf('leave')));

  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => CSS.highlights.has('split-part'))).toBe(false);
});
