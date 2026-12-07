import { expect, test } from '@playwright/experimental-ct-react';
import type { RecordingAiView } from '../../../api/aiTypes';
import { aiGolden } from '../../../test-support/aiGolden';
import { MadeByLine } from './MadeByLine';

const aiUrl = '**/api/recordings/*/ai';

test('ShouldNameModelAndWhere', async ({ mount, page }) => {
  await page.route(aiUrl, (route) => route.fulfill({ json: aiGolden('recording-ai') }));
  await mount(<MadeByLine recordingId="r1" />);
  const line = page.getByTestId('made-by');
  await expect(line).toContainText('Made by Claude Haiku 5.5 · OpenRouter');
  await expect(line).toContainText('Cloud');
});

test('Fallback_ShouldUseTheFallbackWording', async ({ mount, page }) => {
  const view = aiGolden<RecordingAiView>('recording-ai-fallback-split');
  await page.route(aiUrl, (route) => route.fulfill({ json: view }));
  await mount(<MadeByLine recordingId="r1" />);
  await expect(page.getByTestId('made-by')).toContainText(
    'Made by the fallback Gemini 3.1 Flash Lite · OpenRouter',
  );
});
