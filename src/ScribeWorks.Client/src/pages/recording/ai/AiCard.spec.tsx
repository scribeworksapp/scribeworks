import { expect, test } from '@playwright/experimental-ct-react';
import type { RecordingAiView } from '../../../api/aiTypes';
import { aiGolden } from '../../../test-support/aiGolden';
import { AiCard } from './AiCard';

const aiUrl = '**/api/recordings/*/ai';

test('ShouldShowEachTaskWithTokensAndCost', async ({ mount, page }) => {
  const view = aiGolden<RecordingAiView>('recording-ai');
  await page.route(aiUrl, (route) => route.fulfill({ json: view }));
  await mount(<AiCard recordingId="r1" />);
  const summary = page.getByTestId('ai-card-task-summary');
  await expect(summary).toContainText('Claude Haiku 5.5');
  await expect(summary).toContainText('OpenRouter');
  await expect(summary).toContainText('Cloud');
  await expect(summary).toContainText('14,210 in · 812 out · $0.018');
  await expect(page.getByTestId('ai-card')).toContainText('Total$0.018');
  await expect(page.getByTestId('ai-card')).toContainText(view.footnote);
});

test('Local_ShouldSayFree', async ({ mount, page }) => {
  await page.route(aiUrl, (route) => route.fulfill({ json: aiGolden('recording-ai') }));
  await mount(<AiCard recordingId="r1" />);
  const cleanup = page.getByTestId('ai-card-task-cleanup');
  await expect(cleanup).toContainText('Local');
  await expect(cleanup).toContainText('13,402 out · free');
});

test('Fallback_ShouldShowS16', async ({ mount, page }) => {
  const view = aiGolden<RecordingAiView>('recording-ai-fallback-split');
  await page.route(aiUrl, (route) => route.fulfill({ json: view }));
  await mount(<AiCard recordingId="r1" />);
  await expect(page.getByTestId('ai-card-task-summary')).toContainText(
    'Made by the fallback: Claude Haiku 5.5 timed out twice at 15:44',
  );
});

test('Split_ShouldShowS15', async ({ mount, page }) => {
  const view = aiGolden<RecordingAiView>('recording-ai-fallback-split');
  await page.route(aiUrl, (route) => route.fulfill({ json: view }));
  await mount(<AiCard recordingId="r1" />);
  await expect(page.getByTestId('ai-card-task-summary')).toContainText('Split into 3 parts');
  await expect(page.getByTestId('ai-card-task-cleanup')).not.toContainText('Split into');
});

test('Waiting_ShouldNameTheProvider', async ({ mount, page }) => {
  const view = aiGolden<RecordingAiView>('recording-ai-waiting');
  await page.route(aiUrl, (route) => route.fulfill({ json: view }));
  await mount(<AiCard recordingId="r1" />);
  await expect(page.getByTestId('ai-card-task-cleanup')).toContainText('Waiting for Office GPU');
});

test('NotOwner_ShouldRenderNothing', async ({ mount, page }) => {
  await page.route(aiUrl, (route) => route.fulfill({ status: 404, json: { error: 'Not found' } }));
  await mount(<AiCard recordingId="r1" />);
  await page.waitForResponse(aiUrl);
  await expect(page.getByTestId('ai-card')).toHaveCount(0);
});
