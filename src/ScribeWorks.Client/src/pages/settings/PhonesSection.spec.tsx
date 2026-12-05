import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { dropLive, goLive, pushLive } from '../../test-support/live';
import { PhonesSectionStory, type PhonesStoryWindow } from './PhonesSectionStory';

test('phones: heading, explanation and column headers', async ({ mount }) => {
  const component = await mount(<PhonesSectionStory />);

  await expect(component.getByRole('heading', { name: 'Phones signed in' })).toBeVisible();
  await expect(component).toContainText(
    'Phones that can upload to this server. Signing a phone out stops its uploads. Anything already on the server stays.',
  );
  await expect(component.getByRole('columnheader')).toHaveText([
    'Phone',
    'Sources',
    'Last used',
    'Recordings',
    'Actions',
  ]);
});

test('phones: lists signed-in phones', async ({ mount }) => {
  const component = await mount(<PhonesSectionStory />);

  const rows = component.getByTestId('phone');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Pixel 9');
  await expect(rows.nth(0)).toContainText('Signed in 5 Dec 2026, 08:02');
  await expect(rows.nth(0).getByRole('cell').nth(2)).toHaveText('5 Dec 2026, 08:31');
  await expect(rows.nth(1)).toContainText('Galaxy Tab');
  await expect(rows.nth(1).getByRole('cell').nth(2)).toHaveText('1 Dec 2026, 10:12');
});

test('phones: shows sources and recording counts', async ({ mount }) => {
  const component = await mount(<PhonesSectionStory />);

  const rows = component.getByTestId('phone');
  await expect(rows.nth(0).getByTestId('phone-sources')).toHaveText('Phone mic, Plaud');
  await expect(rows.nth(0).getByTestId('phone-recordings')).toHaveText('42');
  await expect(rows.nth(1).getByTestId('phone-sources')).toHaveText('—');
  await expect(rows.nth(1).getByTestId('phone-recordings')).toHaveText('0');
});

test('phones: sign out asks then removes', async ({ mount, page }) => {
  const component = await mount(<PhonesSectionStory />);
  const calls = () => page.evaluate(() => (window as unknown as PhonesStoryWindow).calls);

  await component.getByRole('button', { name: 'Sign out Galaxy Tab' }).click();
  await expect(component.getByRole('dialog')).toContainText('Sign out Galaxy Tab?');
  expect((await calls()).filter((c) => c.startsWith('DELETE'))).toEqual([]);

  await component.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click();

  await expect(component.getByTestId('phone')).toHaveCount(1);
  await expect(component.getByText('Galaxy Tab')).toHaveCount(0);
  expect((await calls()).filter((c) => c.startsWith('DELETE'))).toEqual([
    'DELETE /api/auth/device-sessions/a2c4e6f8-0b1d-4a3c-8e5f-7d9b1c3e5a70',
  ]);
});

// A phone that signs in after the page loaded: later reads of the list include it.
const signInIphone = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as PhonesStoryWindow).newPhones.push({
      id: 'c3d5e7f9-1a2b-4c3d-9e4f-8a0b2c4d6e81',
      deviceName: 'iPhone 16',
      signedInLabel: '5 Dec 2026, 11:40',
      lastUsedLabel: '5 Dec 2026, 11:40',
      current: false,
      sources: [],
      recordings: 0,
    }),
  );

test('PhonesSection_WhenDevicesChangedArrives_ShouldShowTheNewPhone', async ({ mount, page }) => {
  const component = await mount(<PhonesSectionStory />);
  await expect(component.getByTestId('phone')).toHaveCount(2);

  await signInIphone(page);
  await pushLive(page, { type: 'devicesChanged' });

  await expect(component.getByTestId('phone')).toHaveCount(3);
  await expect(component.getByTestId('phone').filter({ hasText: 'iPhone 16' })).toBeVisible();
});

test('PhonesSection_WhenConnectionComesBack_ShouldReRead', async ({ mount, page }) => {
  const component = await mount(<PhonesSectionStory />);
  await expect(component.getByTestId('phone')).toHaveCount(2);

  await dropLive(page);
  await signInIphone(page);
  await goLive(page);

  await expect(component.getByTestId('phone')).toHaveCount(3);
  await expect(component.getByTestId('phone').filter({ hasText: 'iPhone 16' })).toBeVisible();
});
