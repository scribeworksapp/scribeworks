import { expect, test } from '@playwright/experimental-ct-react';
import { aiGolden } from '../../../test-support/aiGolden';
import { AiCard } from './AiCard';
import { MadeByLine } from './MadeByLine';
import { RegenerateModelMenu } from './RegenerateModelMenu';

// Same viewport and scale as the mock-up shots. Baselines come from CI's playwright-report artifact.
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

const aiUrl = '**/api/recordings/*/ai';

for (const scheme of ['light', 'dark'] as const) {
  test(`w13-recording-ai (${scheme})`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.route(aiUrl, (r) => r.fulfill({ json: aiGolden('recording-ai') }));
    await mount(
      <div className="grid gap-4 p-6">
        <MadeByLine recordingId="r1" />
        <RegenerateModelMenu recordingId="r1" onRegenerate={() => undefined} />
        <AiCard recordingId="r1" />
      </div>,
    );
    await expect(page.getByTestId('ai-card')).toBeVisible();
    await expect(page.getByTestId('regenerate-menu')).toContainText('Pick another model…');
    await expect(page).toHaveScreenshot(`w13-recording-ai-${scheme}.png`, { fullPage: true });
  });
}
