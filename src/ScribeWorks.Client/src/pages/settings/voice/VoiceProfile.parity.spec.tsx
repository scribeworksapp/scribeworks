import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { VoiceStory, type VoiceGolden } from './VoiceStory';

const golden = <T,>(name: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../../../../../contracts/voice-profiles/${name}.json`, import.meta.url),
      'utf8',
    ),
  ) as T;

const accepted = golden<object>('chunk-result-accepted');
const consentResponse = golden<object>('consent-response');

// Same viewport and scale as the mock-up shots, so the baselines pair with design/scr-14-voice-profile/png.
// Baselines come from CI's playwright-report artifact, never from a laptop (the fonts differ).
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

// The browser's microphone and recorder, swapped for fakes once the page is up.
async function fakeMic(page: Page) {
  await page.evaluate(() => {
    const win = window as unknown as Record<string, unknown>;
    // A fixed run of loud and quiet levels, so the waveform is the same on every run.
    let reads = 0;
    win.AudioContext = class {
      createAnalyser = () => ({
        fftSize: 0,
        getByteTimeDomainData: (samples: Uint8Array) => {
          reads += 1;
          samples.fill(
            128 + Math.round(Math.abs(Math.sin(reads * 0.35) * Math.cos(reads * 0.1)) * 120),
          );
        },
      });
      createMediaStreamSource = () => ({ connect: () => undefined });
      close = async () => undefined;
    };
    win.MediaRecorder = class {
      static isTypeSupported = () => true;
      state = 'inactive';
      mimeType = 'audio/webm';
      ondataavailable: ((event: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        this.ondataavailable?.({ data: new Blob(['take'], { type: this.mimeType }) });
        this.onstop?.();
      }
    };
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: async () => ({
          getTracks: () => [{ stop: () => undefined, getSettings: () => ({ deviceId: 'mic-1' }) }],
        }),
        enumerateDevices: async () => [
          { kind: 'audioinput', deviceId: 'mic-1', label: 'MacBook Pro Microphone' },
        ],
      },
    });
  });
}

// Serves the network itself (a stubbed fetch would answer the consent and chunk calls too).
const serve = async (page: Page) => {
  await page.route(/\/api\/voice-profile$/, (route) =>
    route.fulfill({ json: golden('voice-profile-page-none') }),
  );
  await page.route('**/api/voice-profile/consent', (route) =>
    route.fulfill({ json: consentResponse }),
  );
  await page.route(/\/api\/voice-profile\/chunks/, (route) => {
    const step = Number(new URL(route.request().url()).searchParams.get('step'));
    return route.fulfill({ json: { ...accepted, step } });
  });
};

// The settings content column is about 970 px wide beside the nav in the mock-ups.
const narrow = (page: Page) =>
  page.addStyleTag({ content: "[data-testid='voice-profile-section'] { width: 968px; }" });

async function openConsent(page: Page) {
  await page.getByRole('button', { name: 'Create my voice profile', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

test('Places_Pill_ShouldBeGreenOnlyForHasIt', async ({ mount, page }) => {
  await mount(<VoiceStory golden="ready" />);

  await expect(page.getByText('Has it', { exact: true }).first()).toHaveClass(/bg-ok-soft/);
  const removes = page.getByText('Removes it at next sync', { exact: true });
  await expect(removes).toHaveClass(/bg-wait-soft/);
  await expect(removes).not.toHaveClass(/bg-ok-soft/);
});

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`design parity: W1, W2, W3, W5, W6 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    const mountSection = async (
      mount: (c: React.JSX.Element) => Promise<unknown>,
      golden: VoiceGolden,
    ) => mount(<VoiceStory golden={golden} />);

    test(`scr14-w1-not-made (${scheme})`, async ({ mount, page }) => {
      await mountSection(mount, 'none');
      const section = page.getByTestId('voice-profile-section');
      await narrow(page);
      await expect(section).toContainText('Create my voice profile');
      await expect(section).toHaveScreenshot(`scr14-w1-not-made-${scheme}.png`);
    });

    test(`scr14-w2-consent (${scheme})`, async ({ mount, page }) => {
      await mountSection(mount, 'none');
      await openConsent(page);
      await page.getByRole('checkbox').check();
      await page.getByRole('textbox').fill('Lena Fischer');
      await expect(page.getByRole('dialog')).toHaveScreenshot(`scr14-w2-consent-${scheme}.png`);
    });

    test(`scr14-w3-read-step-2 (${scheme})`, async ({ mount, page }) => {
      await page.clock.install({ time: 0 });
      await serve(page);
      await mount(<VoiceStory />);
      // From here time moves only with runFor, so the waveform always has the same bars.
      await page.clock.pauseAt(60_000);
      await fakeMic(page);
      await openConsent(page);
      await page.getByRole('checkbox').check();
      await page.getByRole('textbox').fill('Lena Fischer');
      await page.getByRole('button', { name: 'Sign and create my profile', exact: true }).click();
      await expect(page.getByText('Listening', { exact: true })).toBeVisible();
      await page.clock.runFor(12_000);
      await expect(page.getByText('Part 1 kept · 9 s')).toBeVisible();
      await expect(page.getByText('Listening', { exact: true })).toBeVisible();
      await expect(page.getByLabel('Microphone', { exact: true })).toHaveValue('mic-1');
      await page.clock.runFor(10_000);
      await narrow(page);
      await expect(page.getByTestId('voice-profile-section')).toHaveScreenshot(
        `scr14-w3-read-step-2-${scheme}.png`,
      );
    });

    test(`scr14-w5-made (${scheme})`, async ({ mount, page }) => {
      await mountSection(mount, 'ready');
      const section = page.getByTestId('voice-profile-section');
      await narrow(page);
      await expect(section).toContainText('Delete my voice profile');
      await expect(section).toHaveScreenshot(`scr14-w5-made-${scheme}.png`);
    });

    test(`scr14-w6-delete (${scheme})`, async ({ mount, page }) => {
      await mountSection(mount, 'ready');
      await page.getByRole('button', { name: 'Delete my voice profile', exact: true }).click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await expect(page.getByRole('alertdialog')).toHaveScreenshot(`scr14-w6-delete-${scheme}.png`);
    });
  });
}
