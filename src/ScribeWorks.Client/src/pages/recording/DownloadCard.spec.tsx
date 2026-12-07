import { expect, test } from '@playwright/experimental-ct-react';
import { readFileSync } from 'node:fs';
import type { CleanupView } from '../../api/cleanupTypes';
import type { SummaryCard } from '../../api/summaryTypes';
import { DownloadCard } from './DownloadMenu';

const load = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`../../../../contracts/summaries/${name}.json`, import.meta.url), 'utf8'),
  ) as SummaryCard;

const cleanup = JSON.parse(
  readFileSync(new URL('../../../../contracts/cleanup/cleanup-none.json', import.meta.url), 'utf8'),
) as CleanupView;

function card(summary: SummaryCard | null, canDownloadAudio = true, onDownload?: () => void) {
  return (
    <DownloadCard
      id="rec-1"
      cleanup={cleanup}
      hasAudio
      canDownloadAudio={canDownloadAudio}
      withSpeakerNames={false}
      summary={summary}
      onDownload={onDownload}
    />
  );
}

test('DownloadCard_WhenSummaryReady_ShouldOfferMdTxtAndBoth', async ({ mount }) => {
  const component = await mount(card(load('summary-card-ready')));

  const links = component.getByRole('link');
  await expect(links.filter({ hasText: /^\.md$/ }).first()).toHaveAttribute(
    'href',
    '/api/recordings/rec-1/summary/download?format=md',
  );
  await expect(component.getByRole('link', { name: '.txt' }).last()).toHaveAttribute(
    'href',
    '/api/recordings/rec-1/summary/download?format=txt',
  );
  await expect(component).toContainText('Summary');
  await expect(component).toContainText('summary, then transcript');
  await expect(component.locator('a[href$="format=both"]')).toHaveText('.md');
});

test('DownloadCard_WhenNoSummaryOrViewer_ShouldOfferNoSummaryRows', async ({ mount }) => {
  const viewer = await mount(card(null, false));
  await expect(viewer.locator('a[href*="/summary/download"]')).toHaveCount(0);
  await expect(viewer).toContainText('Only the owner');
  await viewer.unmount();
  const running = await mount(card(load('summary-card-running')));
  await expect(running.locator('a[href*="/summary/download"]')).toHaveCount(0);
  await expect(running).toContainText('Raw');
});

test('DownloadCard_WhenLinkClicked_ShouldTellThePage', async ({ mount }) => {
  let told = 0;
  const component = await mount(
    card(load('summary-card-ready'), true, () => {
      told += 1;
    }),
  );
  // The click starts a download the test does not follow; the handler is what re-reads the page for a 404.
  await component.locator('a[href$="format=md"]').evaluate((a) => {
    a.addEventListener('click', (e) => e.preventDefault());
    (a as HTMLAnchorElement).click();
  });
  expect(told).toBe(1);
});

test('DownloadCard_WhenSpeakerNames_ShouldPutTheNoteUnderTranscriptNotBoth', async ({ mount }) => {
  const component = await mount(
    <DownloadCard
      id="rec-1"
      cleanup={cleanup}
      hasAudio
      canDownloadAudio
      withSpeakerNames
      summary={load('summary-card-ready')}
    />,
  );
  const text = (await component.innerText()).replace(/\s+/g, ' ');
  expect(text.indexOf('with speaker names')).toBeLessThan(text.indexOf('Summary'));
  expect(text.indexOf('with speaker names')).toBeGreaterThan(text.indexOf('Raw'));
});
