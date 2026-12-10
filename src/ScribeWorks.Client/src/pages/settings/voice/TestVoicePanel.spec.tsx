import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import type { TestResult } from '../../../api/voiceProfileTypes';
import { ReadStory } from './read/ReadStory';

const base = JSON.parse(
  readFileSync(
    new URL('../../../../../contracts/voice-profiles/test-result.json', import.meta.url),
    'utf8',
  ),
) as TestResult;

const alert = (page: Page) => page.getByRole('alert');

test.beforeEach(async ({ page }) => {
  await page.clock.install();
});

const strengths = [
  {
    result: { strength: 'strong', label: 'Strong match' },
    pill: 'Strong',
    heading: 'That sounds like you',
    line: 'You should be labelled reliably.',
  },
  {
    result: { strength: 'ok', label: 'Okay match' },
    pill: 'OK',
    heading: 'Probably you',
    line: "If you're missed in recordings, make it again somewhere quieter.",
  },
  {
    result: { strength: 'weak', label: 'Weak match' },
    pill: 'Weak',
    heading: "Doesn't sound much like your profile",
    line: 'Try again closer to the microphone, or make it again.',
  },
] as const;

test('Test_ForEachStrength_ShouldShowItsLabelHeadingAndLine', async ({ mount, page }) => {
  expect(base.strength).toBe('strong');
  for (const row of strengths) {
    let body = '';
    await page.route('**/api/voice-profile/test', async (route) => {
      body = route.request().postDataBuffer()?.toString() ?? '';
      await route.fulfill({ json: row.result });
    });
    const component = await mount(<ReadStory panel="test" />);

    await expect(page.getByText('Listening', { exact: true })).toBeVisible();
    await page.clock.runFor(8_000);

    const pill = page.getByRole('img', { name: row.result.label, exact: true });
    await expect(pill).toHaveText(row.pill);
    await expect(page.getByText(row.heading, { exact: true })).toBeVisible();
    await expect(page.getByText(row.line, { exact: true })).toBeVisible();
    expect(body).toBe('take-1');
    await expect(component.getByText(/\d\.\d|%/)).toHaveCount(0);

    await component.unmount();
    await page.unroute('**/api/voice-profile/test');
  }
});

test('Test_WhenNoProfile_ShouldSaySo', async ({ mount, page }) => {
  await page.route('**/api/voice-profile/test', (route) =>
    route.fulfill({ status: 404, json: { error: 'no_profile' } }),
  );
  await mount(<ReadStory panel="test" />);
  await expect(page.getByText('Listening', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Stop', exact: true }).click();

  await expect(alert(page)).toHaveText("You don't have a voice profile yet.");
});

test('Test_WhenTheNetworkFails_ShouldSaySo', async ({ mount, page }) => {
  await page.route('**/api/voice-profile/test', (route) => route.abort());
  await mount(<ReadStory panel="test" />);
  await expect(page.getByText('Listening', { exact: true })).toBeVisible();
  await page.clock.runFor(8_000);

  await expect(alert(page)).toHaveText("Couldn't test it. Check your connection.");
});

test('Test_WhenMicDenied_ShouldSayHowToAllowIt', async ({ mount, page }) => {
  await mount(<ReadStory panel="test" mic="denied" />);

  await expect(alert(page)).toContainText("Allow it in your browser's site settings");
  await expect(page.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
});
