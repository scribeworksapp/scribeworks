import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import { VoiceStory, type VoiceGolden } from './VoiceStory';

const readGolden = (name: VoiceGolden) =>
  JSON.parse(
    readFileSync(
      new URL(
        `../../../../../contracts/voice-profiles/voice-profile-page-${name}.json`,
        import.meta.url,
      ),
      'utf8',
    ),
  ) as { state: string };

const goldens: VoiceGolden[] = ['off', 'none', 'ready', 'needs-remake', 'needs-consent'];

for (const name of goldens) {
  test(`Section_ForEachState_ShouldMountProfileStatusWithThatState (${name})`, async ({
    mount,
    page,
  }) => {
    await mount(<VoiceStory golden={name} />);

    const section = page.getByTestId('voice-profile-section');
    await expect(section).toHaveAttribute('data-state', readGolden(name).state);
    await expect(section.getByTestId('profile-status')).toBeAttached();
  });
}

test('Section_WhenLoadFails_ShouldShowErrorAndTryAgain', async ({ mount, page }) => {
  await page.route('**/api/voice-profile', (route) =>
    route.fulfill({ status: 500, json: { error: 'server_error' } }),
  );
  await mount(<VoiceStory />);

  await expect(page.getByRole('alert')).toHaveText("Couldn't load your voice profile.");
  await expect(page.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
  await expect(page.getByTestId('voice-profile-section')).toHaveCount(0);
});

test('Section_TryAgain_ShouldReload', async ({ mount, page }) => {
  let calls = 0;
  await page.route('**/api/voice-profile', (route) => {
    calls += 1;
    return calls === 1
      ? route.fulfill({ status: 500, json: { error: 'server_error' } })
      : route.fulfill({ json: readGolden('none') });
  });
  await mount(<VoiceStory />);

  await page.getByRole('button', { name: 'Try again', exact: true }).click();

  await expect(page.getByTestId('voice-profile-section')).toHaveAttribute('data-state', 'none');
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(calls).toBe(2);
});
