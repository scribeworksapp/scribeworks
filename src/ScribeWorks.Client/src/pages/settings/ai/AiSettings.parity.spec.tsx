import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import type {
  AiSettingsView,
  DiscoveryView,
  PickerView,
  SampleRecordingView,
} from '../../../api/aiTypes';
import { aiGolden } from '../../../test-support/aiGolden';
import { AddProviderDialog } from './AddProviderDialog';
import { AiSettingsSection } from './AiSettingsSection';
import { ModelPicker } from './ModelPicker';

// Same viewport and scale as the mock-up shots, so the baselines pair with design/scr-6-llm/png.
// Baselines come from CI's playwright-report artifact, never from a laptop (the fonts differ).
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

const settings = async (page: Page, golden: string) => {
  await page.route('**/api/settings/ai', (r) =>
    r.fulfill({ json: aiGolden<AiSettingsView>(golden) }),
  );
  await page.route('**/api/settings/ai/models*', (r) =>
    r.fulfill({ json: aiGolden<PickerView>('picker') }),
  );
};

test('PrivacyNote_ShouldListEachActiveTaskWithItsModelProviderAndPill', async ({ mount, page }) => {
  await settings(page, 'settings-admin');
  await mount(<AiSettingsSection />);
  const note = page.getByTestId('ai-privacy-note');
  await expect(note).toContainText('Summary › Claude Haiku 5.5 on OpenRouter');
  await expect(note).toContainText('Clean-up › qwen3:14b on Office GPU');
  await expect(page.getByTestId('ai-privacy-tasks').getByText('Local')).toBeVisible();
  await expect(page.getByTestId('ai-privacy-tasks').getByText('Cloud')).toBeVisible();
});

test('Providers_ShouldSayHowManySpeechModelsEachOffers', async ({ mount, page }) => {
  await speechSettings(page);
  await mount(<AiSettingsSection />);
  const rows = page.getByTestId('ai-providers').locator('tbody tr');
  await expect(
    page.getByTestId('ai-providers').getByRole('columnheader', { name: 'Speech' }),
  ).toBeVisible();
  await expect(rows.nth(1)).toContainText('2 speech models');
  await expect(rows.nth(3)).toContainText('1 speech model');
  await expect(rows.nth(2)).toContainText('None');
  await expect(rows.nth(0)).toContainText('None');
  await expect(page.getByRole('link', { name: 'Settings › Transcription' })).toHaveAttribute(
    'href',
    '/settings/transcription',
  );
});

test('Providers_At360_ShouldScrollInsideTheirOwnBox', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await speechSettings(page);
  await mount(<AiSettingsSection />);
  const box = page.getByTestId('ai-providers').locator('xpath=..');
  await expect(box).toBeVisible();
  const [right, scroll, client] = await box.evaluate((e) => [
    e.getBoundingClientRect().right,
    e.scrollWidth,
    e.clientWidth,
  ]);
  expect(right).toBeLessThanOrEqual(360);
  expect(scroll).toBeGreaterThan(client!);
});

// The admin view with a speech label on each provider, as W6 shows them.
const speechSettings = async (page: Page) => {
  const golden = aiGolden<AiSettingsView>('settings-admin');
  const labels = ['None', '2 speech models', 'None', '1 speech model'];
  await page.route('**/api/settings/ai', (r) =>
    r.fulfill({
      json: {
        ...golden,
        providers: golden.providers.map((p, i) => ({ ...p, speechLabel: labels[i] ?? 'None' })),
      },
    }),
  );
  await page.route('**/api/settings/ai/models*', (r) =>
    r.fulfill({ json: aiGolden<PickerView>('picker') }),
  );
};

for (const scheme of ['light', 'dark'] as const) {
  test(`w6-settings-ai-speech (${scheme})`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await speechSettings(page);
    const component = await mount(<AiSettingsSection />);
    await expect(component).toContainText('2 speech models');
    await expect(page).toHaveScreenshot(`w6-settings-ai-speech-${scheme}.png`, { fullPage: true });
  });
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`design parity: W6–W10 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    for (const [name, golden, wait] of [
      ['w6-settings-ai-admin', 'settings-admin', 'Add provider'],
      ['w12-settings-ai-member', 'settings-member', 'Only an admin can change these.'],
    ] as const) {
      test(`${name} (${scheme})`, async ({ mount, page }) => {
        await settings(page, golden);
        const component = await mount(<AiSettingsSection />);
        await expect(component).toContainText(wait);
        await expect(page).toHaveScreenshot(`${name}-${scheme}.png`, { fullPage: true });
      });
    }

    for (const [name, tile] of [
      ['w7-add-local', 'local'],
      ['w8-add-openrouter', 'openrouter'],
      ['w9-add-custom', 'custom'],
    ] as const) {
      test(`${name} (${scheme})`, async ({ mount, page }) => {
        await page.route('**/api/settings/ai/discover', (r) =>
          r.fulfill({ json: aiGolden<DiscoveryView>('discovery-ollama') }),
        );
        await page.route('**/api/settings/ai', (r) =>
          r.fulfill({ json: aiGolden('settings-admin') }),
        );
        await mount(<AddProviderDialog onSaved={() => undefined} onClose={() => undefined} />);
        await page.getByTestId(`tile-${tile}`).click();
        if (tile === 'local') {
          await page.getByLabel('Address').fill('http://10.0.4.12:11434');
          await page.getByRole('button', { name: 'Find models' }).click();
          await expect(page.getByTestId('found-models')).toBeVisible();
        }
        await expect(page).toHaveScreenshot(`${name}-${scheme}.png`, { fullPage: true });
      });
    }

    test(`w10-model-picker-with-test (${scheme})`, async ({ mount, page }) => {
      await page.route('**/api/settings/ai/models?*', (r) =>
        r.fulfill({ json: aiGolden('picker') }),
      );
      await page.route('**/api/settings/ai/samples', (r) =>
        r.fulfill({ json: aiGolden<SampleRecordingView[]>('samples') }),
      );
      await page.route('**/api/settings/ai/models/test', (r) =>
        r.fulfill({ json: aiGolden('test-result') }),
      );
      const ref = aiGolden<PickerView>('picker').groups[0].rows[0].ref;
      await mount(
        <ModelPicker
          task="summary"
          mode="task"
          onPick={() => undefined}
          onClose={() => undefined}
        />,
      );
      await page.getByTestId(`picker-row-${ref.providerId}:${ref.modelId}`).click();
      await page.getByTestId('picker-run-test').click();
      await expect(page.getByTestId('picker-test-result')).toBeVisible();
      await expect(page).toHaveScreenshot(`w10-model-picker-${scheme}.png`, { fullPage: true });
    });
  });
}
