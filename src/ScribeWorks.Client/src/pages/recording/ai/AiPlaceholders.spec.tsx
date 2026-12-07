import { expect, test } from '@playwright/experimental-ct-react';
import type { RecordingPage } from '../../../api/recordingsTypes';
import type { RecordingAiView } from '../../../api/aiTypes';
import type { SummaryCard } from '../../../api/summaryTypes';
import { aiGolden } from '../../../test-support/aiGolden';
import { ShellStory } from '../../../ShellStory';
import { SummaryCardStory } from '../summary/SummaryCardStory';
import { readFileSync } from 'node:fs';
import { ToastProvider } from '../../../components/Toast';
import { DetailsPanel } from '../DetailsPanel';
import { AiCard } from './AiCard';
import { MadeByLine } from './MadeByLine';
import { RegenerateModelMenu } from './RegenerateModelMenu';

const golden = <T,>(path: string) =>
  JSON.parse(
    readFileSync(new URL(`../../../../../contracts/${path}.json`, import.meta.url), 'utf8'),
  ) as T;
const recordingAi = aiGolden<RecordingAiView>('recording-ai');
const aiUrl = '**/api/recordings/*/ai';

test('ai card placeholder: renders its root test id', async ({ mount, page }) => {
  await page.route(aiUrl, (route) => route.fulfill({ json: recordingAi }));
  await mount(<AiCard recordingId="r1" />);
  await expect(page.getByTestId('ai-card')).toBeVisible();
});

test('ai card: the details panel mounts it for the owner only', async ({ mount, page }) => {
  await page.route(aiUrl, (route) => route.fulfill({ json: recordingAi }));
  const owner = golden<RecordingPage>('recordings/recording-page');
  const component = await mount(
    <ToastProvider>
      <DetailsPanel recording={owner} summary={null} />
    </ToastProvider>,
  );
  await expect(page.getByTestId('ai-card')).toBeAttached();
  const viewer = golden<RecordingPage>('recordings/recording-page-viewer');
  await component.update(
    <ToastProvider>
      <DetailsPanel recording={viewer} summary={null} />
    </ToastProvider>,
  );
  await expect(page.getByTestId('ai-card')).toHaveCount(0);
});

test('made by placeholder: renders its root test id', async ({ mount, page }) => {
  await page.route(aiUrl, (route) => route.fulfill({ json: recordingAi }));
  await mount(<MadeByLine recordingId="r1" />);
  await expect(page.getByTestId('made-by')).toBeAttached();
});

test('made by: the summary card mounts it on a ready summary', async ({ mount, page }) => {
  await page.route(aiUrl, (route) => route.fulfill({ json: recordingAi }));
  const ready = golden<SummaryCard>('summaries/summary-card-ready');
  await mount(<SummaryCardStory initial={ready} recordingId="r1" onSeek={() => undefined} />);
  await expect(page.getByTestId('made-by')).toBeAttached();
});

test('regenerate menu placeholder: lists the options and calls onRegenerate', async ({
  mount,
  page,
}) => {
  await page.route(aiUrl, (route) => route.fulfill({ json: recordingAi }));
  const chosen: unknown[] = [];
  await mount(
    <RegenerateModelMenu recordingId="r1" onRegenerate={(model) => chosen.push(model)} />,
  );
  await expect(page.getByTestId('regenerate-menu')).toBeAttached();
  const option = recordingAi.regenerate.options[0];
  await page
    .getByTestId(`regenerate-option-${option.model.providerId}:${option.model.modelId}`)
    .click();
  expect(chosen).toEqual([option.model]);
});

test('ai alerts: the shell mounts the banner for an admin', async ({ mount, page }) => {
  await page.route('**/api/me', (route) =>
    route.fulfill({
      json: {
        signedIn: true,
        name: 'Joel',
        email: 'joel@example.com',
        photoUrl: null,
        state: 'approved',
        isAdmin: true,
      },
    }),
  );
  await mount(<ShellStory />);
  await expect(page.getByTestId('ai-alerts')).toBeAttached();
});
