import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { VoiceProfilePage } from '../../../api/voiceProfileTypes';
import { sharedEveryone, sharedOwn } from '../../../test-support/sharedVoiceFixtures';
import { DeleteProfileDialog } from './DeleteProfileDialog';

const golden = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(
        `../../../../../contracts/voice-profiles/voice-profile-page-${name}.json`,
        import.meta.url,
      ),
      'utf8',
    ),
  ) as VoiceProfilePage;

const ready = golden('ready');
const none = golden('none');
const noop = () => undefined;
const confirmButton = (page: import('playwright').Page) =>
  page.getByRole('button', { name: 'Delete my voice profile', exact: true });

test('Delete_Confirm_ShouldDeleteAndHandBackThePage', async ({ mount, page }) => {
  let deletes = 0;
  await page.route('**/api/voice-profile', (route) => {
    deletes += route.request().method() === 'DELETE' ? 1 : 0;
    return route.fulfill({ json: none });
  });
  const done: VoiceProfilePage[] = [];
  await mount(
    <DeleteProfileDialog
      page={ready}
      onDone={(next) => {
        done.push(next);
      }}
      onClose={noop}
    />,
  );

  await expect(page.getByRole('alertdialog')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Delete your voice profile?' })).toBeVisible();
  await confirmButton(page).click();

  await expect.poll(() => done.length).toBe(1);
  expect(done[0].state).toBe('none');
  expect(deletes).toBe(1);
});

test('Delete_ShouldCountOnlyPhonesThatHoldACopy', async ({ mount, page }) => {
  // The golden has Pixel 9 (has it), Galaxy Tab (gets it at next sync, holds none) and iPhone 15 (removes it at next
  // sync, holds an older copy): two phones hold a copy.
  await mount(<DeleteProfileDialog page={ready} onDone={noop} onClose={noop} />);

  const dialog = page.getByTestId('delete-profile-dialog');
  await expect(dialog).toContainText(
    'Deletes it from the server now and from your 2 phones at their next sync.',
  );
});

test('Delete_WhenNoPhoneHoldsACopy_ShouldSayOnlyFromTheServer', async ({ mount, page }) => {
  const serverOnly = {
    ...ready,
    places: ready.places.map((place) => ({ ...place, holdsCopy: place.kind === 'server' })),
  };
  await mount(<DeleteProfileDialog page={serverOnly} onDone={noop} onClose={noop} />);

  const dialog = page.getByTestId('delete-profile-dialog');
  await expect(dialog).toContainText('Deletes it from the server now.');
  await expect(dialog).not.toContainText('phone');
});

test('Delete_WhenItFails_ShouldShowTheErrorAndStayOpen', async ({ mount, page }) => {
  await page.route('**/api/voice-profile', (route) =>
    route.fulfill({ status: 500, json: { error: 'server_error' } }),
  );
  const done: VoiceProfilePage[] = [];
  await mount(
    <DeleteProfileDialog
      page={ready}
      onDone={(next) => {
        done.push(next);
      }}
      onClose={noop}
    />,
  );

  await confirmButton(page).click();

  await expect(page.getByRole('alert')).toHaveText(
    "Couldn't delete your voice profile. Try again.",
  );
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await expect(confirmButton(page)).toBeEnabled();
  expect(done).toHaveLength(0);
});

test('Delete_WhenSwitchedOff_ShouldSayVoiceProfilesAreOff', async ({ mount, page }) => {
  await page.route('**/api/voice-profile', (route) =>
    route.fulfill({ status: 409, json: { error: 'voice_profiles_off' } }),
  );
  await mount(<DeleteProfileDialog page={ready} onDone={noop} onClose={noop} />);

  await confirmButton(page).click();

  await expect(page.getByRole('alert')).toHaveText(
    'Voice profiles were turned off on this server.',
  );
  await expect(page.getByRole('alertdialog')).toBeVisible();
});

test('Delete_Cancel_ShouldCloseWithoutCalling', async ({ mount, page }) => {
  let requests = 0;
  await page.route('**/api/voice-profile', (route) => {
    requests += 1;
    return route.fulfill({ json: none });
  });
  let closed = 0;
  await mount(
    <DeleteProfileDialog
      page={ready}
      onDone={noop}
      onClose={() => {
        closed += 1;
      }}
    />,
  );

  await page.getByRole('button', { name: 'Cancel', exact: true }).click();

  await expect.poll(() => closed).toBe(1);
  expect(requests).toBe(0);
});

test('Delete_WhenNamed_ShouldOfferTheTickOffAndSendRemoveNamesOnlyWhenTicked', async ({
  mount,
  page,
}) => {
  const urls: string[] = [];
  await page.route('**/api/voice-profile**', (route) => {
    urls.push(route.request().url());
    return route.fulfill({ json: none });
  });
  const named = { ...ready, shared: sharedEveryone };
  await mount(<DeleteProfileDialog page={named} onDone={noop} onClose={noop} />);

  const tick = page.getByRole('checkbox', { name: /Also take my name off the 14 recordings/ });
  await expect(tick).not.toBeChecked();
  await tick.check();
  await confirmButton(page).click();

  await expect.poll(() => urls.length).toBe(1);
  expect(new URL(urls[0]).search).toBe('?removeNames=true');
});

test('Delete_WhenNamedButNotTicked_ShouldSendNoRemoveNames', async ({ mount, page }) => {
  const urls: string[] = [];
  await page.route('**/api/voice-profile**', (route) => {
    urls.push(route.request().url());
    return route.fulfill({ json: none });
  });
  await mount(
    <DeleteProfileDialog
      page={{ ...ready, shared: sharedEveryone }}
      onDone={noop}
      onClose={noop}
    />,
  );

  await confirmButton(page).click();

  await expect.poll(() => urls.length).toBe(1);
  expect(new URL(urls[0]).search).toBe('');
});

test('Delete_WhenNobodyNamedThem_ShouldNotOfferTheTick', async ({ mount, page }) => {
  await mount(
    <DeleteProfileDialog page={{ ...ready, shared: sharedOwn }} onDone={noop} onClose={noop} />,
  );

  await expect(page.getByRole('alertdialog')).toBeVisible();
  await expect(page.getByRole('checkbox')).toHaveCount(0);
});
