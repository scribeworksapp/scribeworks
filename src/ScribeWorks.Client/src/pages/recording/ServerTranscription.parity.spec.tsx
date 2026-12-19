import { expect, test } from '@playwright/experimental-ct-react';
import { RecordingPageStory } from '../RecordingPageStory';
import { routeFor, serveRecording, serverGolden } from './serverTranscriptionTestSupport';

// The width of the recording page, at the mock-up's scale. Baselines come from CI's Playwright image.
test.use({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 2 });

const shots = [
  { name: 'w9-recording-the-server-transcribed', state: 'done', ready: 'Transcript' },
  { name: 'w10-transcribing', state: 'running', ready: 'Run on the server' },
  { name: 'w11-waiting-its-turn', state: 'queued', ready: 'Run on the server' },
  { name: 'w12-failed', state: 'failed', ready: 'Run on the server' },
] as const;

for (const scheme of ['light', 'dark'] as const) {
  for (const shot of shots) {
    test(`${shot.name} (${scheme})`, async ({ mount, page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      const golden = serverGolden(shot.state);
      await serveRecording(page, golden.id, golden);
      const component = await mount(<RecordingPageStory />, routeFor(golden));
      await expect(component.getByRole('region', { name: shot.ready })).toBeVisible();
      await expect(component.getByRole('heading', { name: golden.title })).toBeVisible();
      await expect(component).toHaveScreenshot(`${shot.name}-${scheme}.png`);
    });
  }
}
