import { expect, test } from '@playwright/experimental-ct-react';
import { readFileSync } from 'node:fs';
import type { Locator, Page } from 'playwright';
import type { RecordingPage } from '../../../api/recordingsTypes';
import { goldenFile, goldenRecordingId } from '../speakers/goldens';
import { SpeakersStory } from '../speakers/SpeakersStory';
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

// The raw transcript on the recording page: the golden "speakers" recording has no clean-up, so Raw is its only view.
test.describe('Raw transcript', () => {
  const recordingUrl = `**/api/recordings/${goldenRecordingId}`;
  const contract = (file: string) =>
    readFileSync(new URL(`../../../../../contracts/${file}`, import.meta.url), 'utf8');
  const route = { hooksConfig: { route: `/recordings/${goldenRecordingId}` } };
  const golden = JSON.parse(contract(goldenFile('speakers'))) as RecordingPage;
  const line = golden.segments[1];

  async function serve(page: Page) {
    await page.route(recordingUrl, (r) =>
      r.request().method() === 'GET'
        ? r.fulfill({ body: contract(goldenFile('speakers')) })
        : r.fallback(),
    );
    await page.route('**/api/vocabulary/affected**', (r) =>
      r.fulfill({ body: contract('vocabulary/affected.json') }),
    );
    const posted: unknown[] = [];
    await page.route('**/api/vocabulary', (r) => {
      if (r.request().method() !== 'POST') return r.fallback();
      posted.push(r.request().postDataJSON());
      return r.fulfill({ status: 201, body: contract('vocabulary/add-result.json') });
    });
    return posted;
  }

  async function selectInLine(page: Page, phrase: string) {
    await expect(async () => {
      await page.evaluate(
        ({ text, phrase }) => {
          const el = Array.from(document.querySelectorAll('li span[tabindex="0"]')).find(
            (e) => e.textContent === text,
          )!;
          const node = el.firstChild!;
          const start = node.textContent!.indexOf(phrase);
          const range = document.createRange();
          range.setStart(node, start);
          range.setEnd(node, start + phrase.length);
          const sel = document.getSelection()!;
          sel.removeAllRanges();
          sel.addRange(range);
          document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
        },
        { text: line.text, phrase },
      );
      await expect(page.getByRole('toolbar')).toBeVisible({ timeout: 500 });
    }).toPass();
  }

  const stubPlay = (component: Locator) =>
    component.locator('audio').evaluate((a: HTMLAudioElement) => {
      a.play = () => Promise.resolve();
    });
  const currentTime = (component: Locator) =>
    component.locator('audio').evaluate((a: HTMLAudioElement) => a.currentTime);

  test('selecting a word offers Add to vocabulary with that word', async ({ mount, page }) => {
    const posted = await serve(page);
    await mount(<SpeakersStory />, route);
    await expect(page.getByText(line.text)).toBeVisible();

    const word = line.text.split(' ')[1];
    await selectInLine(page, word);
    await page.getByRole('button', { name: 'Add to vocabulary' }).click();

    await expect.poll(() => posted.length).toBe(1);
    expect(posted[0]).toMatchObject({ writeAs: word, source: 'transcript' });
  });

  test('a plain click on a line seeks and a selection does not', async ({ mount, page }) => {
    await serve(page);
    const component = await mount(<SpeakersStory />, route);
    await stubPlay(component);

    await selectInLine(page, line.text.split(' ')[1]);
    await component.getByText(line.text).dispatchEvent('click');
    expect(await currentTime(component)).toBe(0);

    await page.evaluate(() => document.getSelection()!.removeAllRanges());
    await component.getByText(line.text).click();
    expect(await currentTime(component)).toBeCloseTo(line.startMs / 1000, 1);
  });

  test('the time is a button that plays from the line', async ({ mount, page }) => {
    await serve(page);
    const component = await mount(<SpeakersStory />, route);
    await stubPlay(component);

    await component.getByRole('button', { name: `Play from ${line.timeLabel}` }).focus();
    await page.keyboard.press('Enter');

    expect(await currentTime(component)).toBeCloseTo(line.startMs / 1000, 1);
  });

  test('Always write as opens a popover under the selection and Escape closes it', async ({
    mount,
    page,
  }) => {
    await serve(page);
    await page.setViewportSize({ width: 1280, height: 1200 });
    await mount(<SpeakersStory />, route);
    await expect(page.getByText(line.text)).toBeVisible();

    await selectInLine(page, line.text.split(' ')[1]);
    const toolbar = (await page.getByRole('toolbar').boundingBox())!;
    await page.getByRole('button', { name: 'Always write as…' }).click();

    const popover = page.getByRole('dialog', { name: 'Always write as…' });
    await expect(popover).toBeVisible();
    await expect(popover).not.toHaveAttribute('aria-modal', 'true');
    const box = (await popover.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
    expect(box.y).toBeGreaterThanOrEqual(0);
    // The toolbar sits 8px under the selection, and so does the popover: its top is at or below that.
    expect(box.y).toBeGreaterThanOrEqual(toolbar.y - 1);

    await page.keyboard.press('Escape');
    await expect(popover).toHaveCount(0);
    await expect(page.locator('li span[tabindex="0"]', { hasText: line.text })).toBeFocused();
  });

  test('a click outside the popover closes it', async ({ mount, page }) => {
    await serve(page);
    await mount(<SpeakersStory />, route);
    await expect(page.getByText(line.text)).toBeVisible();

    await selectInLine(page, line.text.split(' ')[1]);
    await page.getByRole('button', { name: 'Always write as…' }).click();
    const popover = page.getByRole('dialog', { name: 'Always write as…' });
    await expect(popover).toBeVisible();

    await page.mouse.click(2, 2);
    await expect(popover).toHaveCount(0);
  });

  test('a line picked for a move is highlighted', async ({ mount, page }) => {
    await serve(page);
    const component = await mount(<SpeakersStory />, route);
    const row = component.getByRole('listitem').filter({ hasText: line.text });

    await expect(row).not.toHaveClass(/ring-signal/);
    await component
      .getByRole('checkbox', { name: `Select line ${line.index}` })
      .click({ force: true });
    await expect(row).toHaveClass(/ring-signal/);
  });
});

test('Write-as stays inside the viewport when the selection is at the bottom', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 360 });
  await mount(
    <div style={{ paddingTop: 300 }}>
      <SelectionToolbarStory isAdmin />
    </div>,
  );

  await selectUntilShown(page, 'transcript', 'cube control');
  await page.getByRole('button', { name: 'Always write as…' }).click();

  const box = (await page.getByRole('dialog', { name: 'Always write as…' }).boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(360);
  await expect(page.getByRole('button', { name: 'Save' })).toBeInViewport();
});

test('focus returns to the transcript after Escape when the selection has no focusable parent', async ({
  mount,
  page,
}) => {
  await mount(<SelectionToolbarStory isAdmin />);

  await selectUntilShown(page, 'transcript', 'cube control');
  await page.getByRole('button', { name: 'Always write as…' }).click();
  await page.keyboard.press('Escape');

  await expect(page.locator('#transcript')).toBeFocused();
});
