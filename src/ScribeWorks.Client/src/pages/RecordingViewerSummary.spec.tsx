import { expect, test } from '@playwright/experimental-ct-react';
import { readFileSync } from 'node:fs';
import type { RecordingPage } from '../api/recordingsTypes';
import { RecordingPageStory } from './RecordingPageStory';
import { summaryTestIds } from './recording/summary/testIds';

const read = (path: string) =>
  JSON.parse(readFileSync(new URL(`../../../contracts/${path}`, import.meta.url), 'utf8'));

const viewerGolden = read('recordings/recording-page-viewer.json') as RecordingPage;
const ownerGolden = read('recordings/recording-page.json') as RecordingPage;
const id = viewerGolden.id;
const route = { hooksConfig: { route: `/recordings/${id}` } };

async function serve(
  page: import('playwright').Page,
  recording: RecordingPage,
  summary?: Partial<RecordingPage['summary']>,
) {
  await page.route(`**/api/recordings/${id}`, (r) =>
    r.fulfill({ json: { ...recording, id, summary: { ...recording.summary, ...summary } } }),
  );
}

test('RecordingPage_WhenViewerOfReadySummary_ShouldShowTheReadOnlyCard', async ({
  mount,
  page,
}) => {
  await serve(page, viewerGolden);
  const component = await mount(<RecordingPageStory />, route);

  const card = component.getByTestId(summaryTestIds.card);
  await expect(card).toBeVisible();
  await expect(card.getByText('Read only')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Copy' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await expect(card.getByRole('button', { name: /Regenerate/ })).toHaveCount(0);
  await expect(card.getByRole('button', { name: 'History' })).toHaveCount(0);
  await expect(card.getByTestId(summaryTestIds.templatePicker)).toHaveCount(0);
});

test('RecordingPage_WhenViewerOfRunningSummary_ShouldShowTheCardWithoutActions', async ({
  mount,
  page,
}) => {
  await serve(page, viewerGolden, {
    state: 'summarising',
    stateLabel: 'Summarising',
    pollAfterMs: null,
    sections: [],
    overview: null,
    markdown: null,
    copyText: null,
    madeLabel: null,
  });
  const component = await mount(<RecordingPageStory />, route);

  const card = component.getByTestId(summaryTestIds.card);
  await expect(card).toBeVisible();
  await expect(card.getByText('Summarising')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Edit' })).toHaveCount(0);
});

for (const state of ['none', 'failed', 'notSetUp', 'tooShort'] as const) {
  test(`RecordingPage_WhenViewerAndSummaryIs_${state}_ShouldShowNoCard`, async ({
    mount,
    page,
  }) => {
    await serve(page, viewerGolden, {
      state,
      sections: [],
      overview: null,
      markdown: null,
      copyText: null,
    });
    const component = await mount(<RecordingPageStory />, route);

    await expect(component.getByRole('heading', { name: viewerGolden.title })).toBeVisible();
    await expect(component.getByTestId(summaryTestIds.card)).toHaveCount(0);
  });
}

test('RecordingPage_WhenViewerOfReadySummary_ShouldKeepTheSummaryOutOfTheSidePanel', async ({
  mount,
  page,
}) => {
  await serve(page, viewerGolden);
  const component = await mount(<RecordingPageStory />, route);

  await expect(component.getByTestId(summaryTestIds.card)).toBeVisible();
  await expect(component.getByLabel('Details')).not.toContainText('Summary');
  await expect(component.getByTestId(summaryTestIds.details)).toHaveCount(0);
});

test('RecordingPage_WhenOwnerOfReadySummary_ShouldShowTheFullCard', async ({ mount, page }) => {
  await serve(page, ownerGolden, read('summaries/summary-card-ready.json'));
  const component = await mount(<RecordingPageStory />, route);

  const card = component.getByTestId(summaryTestIds.card);
  await expect(card.getByText('Read only')).toHaveCount(0);
  await expect(card.getByRole('button', { name: 'Copy' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Edit' })).toBeVisible();
  await expect(card.getByTestId(summaryTestIds.templatePicker)).toBeVisible();
});
