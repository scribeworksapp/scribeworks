import { expect, test } from '@playwright/experimental-ct-react';
import { CleanupTranscript } from './CleanupTranscript';
import { loadCleanup } from './testLoad';

const ready = loadCleanup('cleanup-ready');
const keptRaw = loadCleanup('cleanup-kept-raw');

const mountIt = (
  mount: Parameters<Parameters<typeof test>[2]>[0]['mount'],
  cleanup = ready,
  playing = -1,
  onSeek: (ms: number) => void = () => undefined,
) =>
  mount(
    <CleanupTranscript
      cleanup={cleanup}
      view="clean"
      playing={playing}
      matches={[]}
      activeMatch={0}
      onSeek={onSeek}
    />,
  );

test("shows paragraphs with the first sentence's time", async ({ mount }) => {
  const component = await mountIt(mount);
  const paragraphs = component.getByTestId('cleanup-paragraph');
  await expect(paragraphs).toHaveCount(2);
  await expect(paragraphs.nth(0).getByRole('button', { name: '00:12' })).toBeVisible();
  await expect(paragraphs.nth(0).getByText('00:19')).toHaveCount(0);
  await expect(paragraphs.nth(1).getByRole('button', { name: '00:27' })).toBeVisible();
});

test('clicking a sentence seeks to its own time', async ({ mount }) => {
  const seeks: number[] = [];
  const component = await mountIt(mount, ready, -1, (ms) => seeks.push(ms));
  await component.getByText('Then we looked at the numbers again.').click();
  await component.getByTestId('cleanup-sentence').nth(1).click();
  expect(seeks).toEqual([27000, 19500]);
});

test('highlights the playing sentence', async ({ mount }) => {
  const component = await mountIt(mount, ready, 1);
  const sentences = component.getByTestId('cleanup-sentence');
  await expect(sentences.nth(1)).toHaveAttribute('aria-current', 'true');
  await expect(sentences.nth(0)).not.toHaveAttribute('aria-current', 'true');
});

test('a vocabulary fix shows heard-as on focus', async ({ mount, page }) => {
  const component = await mountIt(mount);
  const fix = component.getByTestId('cleanup-vocab-fix').first();
  await expect(fix).toHaveText('kubectl');
  await fix.focus();
  await expect(page.getByRole('tooltip')).toContainText('cube control');
  await expect(page.getByRole('tooltip')).toContainText('Your vocabulary');
});

test('a kept-raw segment shows raw text', async ({ mount }) => {
  const kept = keptRaw.segments!.find((s) => s.keptRaw)!;
  const component = await mountIt(mount, keptRaw);
  const sentence = component.locator('[data-kept-raw="true"]');
  await expect(sentence).toContainText(kept.text);
  await expect(sentence).toContainText('kept raw');
  await expect(sentence.getByTestId('cleanup-vocab-fix')).toHaveCount(0);
});

test('selecting text in a sentence does not seek, a plain click still does', async ({
  mount,
  page,
}) => {
  const seeks: number[] = [];
  const component = await mountIt(mount, ready, -1, (ms) => seeks.push(ms));
  const sentence = component.getByTestId('cleanup-sentence').nth(1);

  await sentence.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el.firstChild!);
    const sel = document.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
  });
  await sentence.dispatchEvent('click');
  expect(seeks).toEqual([]);

  await page.evaluate(() => document.getSelection()!.removeAllRanges());
  await sentence.click();
  expect(seeks).toEqual([19500]);
});

test('after a split the playing sentence is found through its line, not its index', async ({
  mount,
}) => {
  // Indexes start at 5, so a position is never its own index.
  const recordingSegments = ready.segments!.map((s) => ({
    index: s.index + 5,
    startMs: s.startMs,
    endMs: s.startMs + 1000,
    timeLabel: s.timeLabel,
    text: s.text,
    speakerId: null,
    languageTag: null,
  }));
  const cleanup = {
    ...ready,
    segments: ready.segments!.map((s) => ({ ...s, index: s.index + 5 })),
  };
  const component = await mount(
    <CleanupTranscript
      cleanup={cleanup}
      recordingSegments={recordingSegments}
      view="clean"
      playing={1}
      matches={[]}
      activeMatch={0}
      onSeek={() => undefined}
    />,
  );
  const sentences = component.getByTestId('cleanup-sentence');
  await expect(sentences.nth(1)).toHaveAttribute('aria-current', 'true');
  await expect(sentences.nth(0)).not.toHaveAttribute('aria-current', 'true');
});
