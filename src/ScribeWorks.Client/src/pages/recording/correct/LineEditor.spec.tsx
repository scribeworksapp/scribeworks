import { expect, test } from '@playwright/experimental-ct-react';
import { readFileSync } from 'node:fs';
import type { Page } from 'playwright';
import type { CorrectionResultView } from '../../../api/correctionsTypes';
import type { RecordingPage } from '../../../api/recordingsTypes';
import { LineEditorStory } from './LineEditorStory';

const read = (path: string) =>
  JSON.parse(readFileSync(new URL(`../../../../../contracts/${path}`, import.meta.url), 'utf8'));

const golden = read('corrections/correction-result.json') as CorrectionResultView;
const lineChanged = read('corrections/line-changed.json') as { error: string; currentText: string };
const RECORDING = 'rec-1';
const TEXT = 'I ran cube control rollout restart last night and the pods came back.';
const recording = {
  id: RECORDING,
  segments: [
    {
      index: 3,
      startMs: 1000,
      endMs: 4000,
      timeLabel: '00:01',
      text: TEXT,
      speakerId: null,
      languageTag: null,
    },
  ],
} as unknown as RecordingPage;

const props = { recording, index: 3, view: 'clean' as const, text: TEXT, start: 6, end: 18 };
const url = `**/api/recordings/${RECORDING}/segments/3/correction`;

// Collects the bodies the editor posts, answering each with `answer`.
async function serve(
  page: Page,
  answer: (n: number) => { status: number; json: unknown } | 'abort',
) {
  const bodies: { view: string; text: string; expectedText: string }[] = [];
  await page.route(url, (route) => {
    bodies.push(route.request().postDataJSON());
    const reply = answer(bodies.length);
    if (reply === 'abort') return route.abort();
    return route.fulfill(reply);
  });
  return bodies;
}

test('LineEditor_OpensWithSelectionKept', async ({ mount, page }) => {
  const component = await mount(<LineEditorStory {...props} />);
  const box = component.getByRole('textbox', { name: 'Correct this line' });
  await expect(box).toBeFocused();
  await expect(component.getByTestId('plain-line')).toHaveCount(0);
  const selected = await box.evaluate((el: HTMLTextAreaElement) =>
    el.value.slice(el.selectionStart, el.selectionEnd),
  );
  expect(selected).toBe('cube control');
  await page.keyboard.type('kubectl');
  await expect(box).toHaveValue(TEXT.replace('cube control', 'kubectl'));
});

test('LineEditor_Enter_Saves_Escape_Cancels', async ({ mount, page }) => {
  const bodies = await serve(page, () => ({ status: 200, json: golden }));
  const component = await mount(<LineEditorStory {...props} />);
  await expect(component.getByRole('textbox')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(() => bodies.length).toBe(1);

  await component.unmount();
  const second = await mount(<LineEditorStory {...props} />);
  await expect(second.getByRole('textbox')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(second.getByTestId('plain-line')).toBeVisible();
  expect(bodies.length).toBe(1);
});

test('LineEditor_WhenLineChanged_ShowsCurrentTextAndSaveMine', async ({ mount, page }) => {
  const bodies = await serve(page, (n) =>
    n === 1 ? { status: 409, json: lineChanged } : { status: 200, json: golden },
  );
  const component = await mount(<LineEditorStory {...props} />);
  await expect(component.getByRole('textbox')).toBeFocused();
  await page.keyboard.type('kubectl');
  await page.keyboard.press('Enter');
  await expect(component.getByRole('alert')).toContainText(
    `This line changed while you were editing. It now says: “${lineChanged.currentText}”`,
  );
  await component.getByRole('button', { name: /Save mine/ }).click();
  await expect.poll(() => bodies.length).toBe(2);
  expect(bodies[1].expectedText).toBe(lineChanged.currentText);
  expect(bodies[1].text).toBe(TEXT.replace('cube control', 'kubectl'));
  await expect(component.getByTestId('plain-line')).toBeVisible();
});

test('LineEditor_WhenSaveFails_KeepsTextAndOffersTryAgain', async ({ mount, page }) => {
  const bodies = await serve(page, (n) => (n === 1 ? 'abort' : { status: 200, json: golden }));
  const component = await mount(<LineEditorStory {...props} />);
  await expect(component.getByRole('textbox')).toBeFocused();
  await page.keyboard.type('kubectl');
  await page.keyboard.press('Enter');
  await expect(component.getByText("Couldn't save. Your text is still here.")).toBeVisible();
  await expect(component.getByRole('textbox')).toHaveValue(TEXT.replace('cube control', 'kubectl'));
  await component.getByRole('button', { name: /Try again/ }).click();
  await expect.poll(() => bodies.length).toBe(2);
});

test('LineEditor_EmptyBox_OffersRemoveLine', async ({ mount, page }) => {
  const bodies = await serve(page, () => ({ status: 200, json: golden }));
  const component = await mount(<LineEditorStory {...props} start={0} end={TEXT.length} />);
  await expect(component.getByRole('textbox')).toBeFocused();
  await page.keyboard.press('Delete');
  await expect(component.getByText('Saving removes this line')).toBeVisible();
  await expect(component.getByRole('textbox')).toHaveAttribute(
    'placeholder',
    'Nothing was said here',
  );
  await component.getByRole('button', { name: /Remove line/ }).click();
  await expect.poll(() => bodies.length).toBe(1);
  expect(bodies[0].text).toBe('');
  await expect.poll(() => page.evaluate(() => window.lineRemoved)).toEqual([true]);
});

test('LineEditor_OnSuccess_ReplacesPageAndEmitsSaved', async ({ mount, page }) => {
  await serve(page, () => ({ status: 200, json: golden }));
  const component = await mount(<LineEditorStory {...props} />);
  await expect(component.getByRole('textbox')).toBeFocused();
  await page.keyboard.type('kubectl');
  await component.getByRole('button', { name: /^Save/ }).click();
  await expect(component.getByTestId('plain-line')).toBeVisible();
  const events = await page.evaluate(() => window.lineEvents);
  expect(events).toEqual([`page:${golden.page.id}`, `saved:${golden.correctionId}`]);
  expect(await page.evaluate(() => window.lineRemoved)).toEqual([false]);
});

test('LineEditor_InRaw_SendsRawView', async ({ mount, page }) => {
  const bodies = await serve(page, () => ({ status: 200, json: golden }));
  const component = await mount(<LineEditorStory {...props} view="raw" />);
  await expect(component.getByRole('textbox')).toBeFocused();
  await page.keyboard.type('kubectl');
  await page.keyboard.press('Enter');
  await expect.poll(() => bodies.length).toBe(1);
  expect(bodies[0].view).toBe('raw');
  expect(bodies[0].expectedText).toBe(TEXT);
});

test('LineEditor_PlayLine_PlaysJustThisLine', async ({ mount, page }) => {
  const component = await mount(<LineEditorStory {...props} />);
  await component.getByRole('button', { name: 'Play line' }).click();
  expect(await page.evaluate(() => window.lineEvents)).toEqual(['play:1000-4000']);
});

test('LineEditor_InRaw_ClicksDoNotReachTheLine', async ({ mount, page }) => {
  await serve(page, () => ({ status: 200, json: golden }));
  const component = await mount(<LineEditorStory {...props} view="raw" clickable />);
  await expect(component.getByRole('textbox')).toBeFocused();
  await component.getByRole('textbox').click();
  await component.getByRole('button', { name: 'Play line' }).click();
  await component.getByRole('button', { name: /^Save/ }).click();
  await expect(component.getByTestId('plain-line')).toBeVisible();
  const events = await page.evaluate(() => window.lineEvents);
  expect(events).not.toContain('row-click');
});

test('LineEditor_NoLettersOrDigits_OffersRemoveLine', async ({ mount, page }) => {
  const bodies = await serve(page, () => ({ status: 200, json: golden }));
  const component = await mount(<LineEditorStory {...props} start={0} end={TEXT.length} />);
  await expect(component.getByRole('textbox')).toBeFocused();
  await page.keyboard.type('…');
  await expect(component.getByText('Saving removes this line')).toBeVisible();
  await component.getByRole('button', { name: /Remove line/ }).click();
  await expect.poll(() => bodies.length).toBe(1);
  expect(bodies[0].text).toBe('…');
});

test('LineEditor_EnterDuringComposition_DoesNotSave', async ({ mount, page }) => {
  const bodies = await serve(page, () => ({ status: 200, json: golden }));
  const component = await mount(<LineEditorStory {...props} />);
  const box = component.getByRole('textbox');
  await expect(box).toBeFocused();
  await box.dispatchEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true });
  await box.dispatchEvent('keydown', { key: 'Enter', keyCode: 229, bubbles: true });
  await expect(box).toBeVisible();
  await expect(component.getByText('Saving…')).toHaveCount(0);
  expect(bodies.length).toBe(0);
});

test('LineEditor_UnchangedSave_ClosesWithoutSaved', async ({ mount, page }) => {
  await serve(page, () => ({
    status: 200,
    json: { ...golden, correctionId: '00000000-0000-0000-0000-000000000000' },
  }));
  const component = await mount(<LineEditorStory {...props} />);
  await expect(component.getByRole('textbox')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(component.getByTestId('plain-line')).toBeVisible();
  expect(await page.evaluate(() => window.lineEvents ?? [])).toEqual([]);
});

test('LineEditor_WhenLineRemovedMeanwhile_SaysSoAndOffersOnlyCancel', async ({ mount, page }) => {
  await serve(page, () => ({ status: 409, json: { error: 'line_changed', currentText: '' } }));
  const component = await mount(<LineEditorStory {...props} view="raw" />);
  await expect(component.getByRole('textbox')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(component.getByRole('alert')).toContainText(
    'This line was removed while you were editing.',
  );
  await expect(component.getByRole('button', { name: /Save|Remove line|Try again/ })).toHaveCount(
    0,
  );
});

test('LineEditor_PlayLine_KeepsFocusInTheBox', async ({ mount }) => {
  const component = await mount(<LineEditorStory {...props} />);
  await expect(component.getByRole('textbox')).toBeFocused();
  await component.getByRole('button', { name: 'Play line' }).click();
  await expect(component.getByRole('textbox')).toBeFocused();
});

test('LineEditor_EscapeDuringSaving_StillReplacesPageAndEmitsSaved', async ({ mount, page }) => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(url, async (route) => {
    await gate;
    await route.fulfill({ status: 200, json: golden });
  });
  const component = await mount(<LineEditorStory {...props} />);
  await expect(component.getByRole('textbox')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(component.getByText('Saving…')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(component.getByTestId('plain-line')).toBeVisible();
  release();
  await expect
    .poll(() => page.evaluate(() => window.lineEvents))
    .toEqual([`page:${golden.page.id}`, `saved:${golden.correctionId}`]);
});
