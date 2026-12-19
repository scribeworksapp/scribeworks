import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import type { VoiceProfilePage } from '../../../../api/voiceProfileTypes';
import {
  sharedEveryone,
  sharedNamed,
  sharedNeedsConsent,
  sharedOwn,
  sharedPaused,
} from '../../../../test-support/sharedVoiceFixtures';
import { ProfileStatus } from '../ProfileStatus';

const golden = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(
        `../../../../../../contracts/voice-profiles/voice-profile-page-${name}.json`,
        import.meta.url,
      ),
      'utf8',
    ),
  ) as VoiceProfilePage;

const ready = golden('ready');
const withShared = (shared: VoiceProfilePage['shared']): VoiceProfilePage => ({ ...ready, shared });
const noop = () => undefined;
const handlers = {
  onCreate: noop,
  onTest: noop,
  onRemake: noop,
  onReconsent: noop,
  onDelete: noop,
};
const ownOnlyRoute = '**/api/voice-profile/own-only';
const dialog = (page: Page) => page.getByTestId('go-back-dialog');
const radio = (page: Page, name: string | RegExp) => page.getByRole('radio', { name });
const ownRadio = (page: Page) => radio(page, /^My recordings only/);
const everyoneRadio = (page: Page) => radio(page, /^Everyone's recordings on this server/);

test('Choice_WhenOwn_ShouldPickMyRecordingsOnlyWithTheServersLines', async ({ mount, page }) => {
  await mount(<ProfileStatus page={withShared(sharedOwn)} onPage={noop} {...handlers} />);

  await expect(page.getByRole('group', { name: "Where you're named" })).toBeVisible();
  await expect(ownRadio(page)).toBeChecked();
  await expect(everyoneRadio(page)).not.toBeChecked();
  await expect(page.getByText(sharedOwn.ownLabel, { exact: true })).toBeVisible();
  await expect(page.getByText(sharedOwn.everyoneLabel, { exact: true })).toBeVisible();
  await expect(page.getByText('Used for', { exact: true })).toHaveCount(0);
  await expect(page.getByTestId('shared-named')).toHaveCount(0);
  await expect(page.getByTestId('shared-notice')).toHaveCount(0);
});

test('Choice_WhenSharedIsNull_ShouldKeepTheUsedForRow', async ({ mount, page }) => {
  await mount(<ProfileStatus page={withShared(null)} onPage={noop} {...handlers} />);

  await expect(page.getByText('Labelling you as You in your own recordings')).toBeVisible();
  await expect(page.getByTestId('where-named')).toHaveCount(0);
  await expect(page.getByRole('radio')).toHaveCount(0);
});

test('Choice_WhenEveryone_ShouldPickItAndLinkTheRecordings', async ({ mount, page }) => {
  await mount(<ProfileStatus page={withShared(sharedEveryone)} onPage={noop} {...handlers} />);

  await expect(everyoneRadio(page)).toBeChecked();
  const named = page.getByTestId('shared-named');
  await expect(named).toContainText(sharedNamed.label);
  await expect(named).toContainText(sharedNamed.detailLabel);
  await expect(named.getByRole('link')).toHaveCount(sharedNamed.recordings.length);
  for (const recording of sharedNamed.recordings) {
    await expect(named.getByRole('link', { name: recording.title, exact: true })).toHaveAttribute(
      'href',
      `/recordings/${recording.id}`,
    );
  }
  await expect(named).toContainText(
    'Product rollout: pilot moves to Monday, Design review and Q1 planning.',
  );
});

test('Choice_WhenNamedHasNoRecordingsToOpen_ShouldShowOnlyTheCount', async ({ mount, page }) => {
  const named = {
    ...sharedNamed,
    detailLabel: 'Made by 2 people since 21 Dec 2026.',
    recordings: [],
  };
  await mount(
    <ProfileStatus page={withShared({ ...sharedEveryone, named })} onPage={noop} {...handlers} />,
  );

  const block = page.getByTestId('shared-named');
  await expect(block).toContainText(named.label);
  await expect(block).toContainText(named.detailLabel);
  await expect(block.getByRole('link')).toHaveCount(0);
});

test('Choice_WhenOwnButNamed_ShouldStillShowWhereTheyWereNamed', async ({ mount, page }) => {
  await mount(
    <ProfileStatus
      page={withShared({ ...sharedOwn, named: sharedNamed })}
      onPage={noop}
      {...handlers}
    />,
  );

  await expect(ownRadio(page)).toBeChecked();
  await expect(page.getByTestId('shared-named')).toContainText(sharedNamed.label);
});

test('Choice_WhenPaused_ShouldShowTheNoticeAboveAndKeepEveryonePicked', async ({ mount, page }) => {
  await mount(<ProfileStatus page={withShared(sharedPaused)} onPage={noop} {...handlers} />);

  const notice = page.getByTestId('shared-notice');
  await expect(notice).toHaveText(sharedPaused.noticeLabel ?? '');
  await expect(everyoneRadio(page)).toBeChecked();
  const noticeBox = await notice.boundingBox();
  const choiceBox = await page.getByTestId('where-named').boundingBox();
  expect(noticeBox!.y + noticeBox!.height).toBeLessThanOrEqual(choiceBox!.y);
});

test('Choice_WhenNeedsConsent_ShouldShowTheNoticeAndMyRecordingsOnly', async ({ mount, page }) => {
  await mount(<ProfileStatus page={withShared(sharedNeedsConsent)} onPage={noop} {...handlers} />);

  await expect(page.getByTestId('shared-notice')).toHaveText(sharedNeedsConsent.noticeLabel ?? '');
  await expect(ownRadio(page)).toBeChecked();
});

test('Choice_WhenThePageIsNotReady_ShouldNotShowTheChoice', async ({ mount, page }) => {
  const remake = { ...golden('needs-remake'), shared: sharedEveryone };
  await mount(<ProfileStatus page={remake} onPage={noop} {...handlers} />);

  await expect(page.getByTestId('where-named')).toHaveCount(0);
  await expect(page.getByTestId('shared-named')).toHaveCount(0);
});

test('Pick_WhenEveryonesRecordings_ShouldNotMoveTheChoiceOrSendAnything', async ({
  mount,
  page,
}) => {
  const requests: string[] = [];
  await page.route('**/api/**', (route) => {
    requests.push(route.request().url());
    return route.fulfill({ json: {} });
  });
  await mount(<ProfileStatus page={withShared(sharedOwn)} onPage={noop} {...handlers} />);

  await everyoneRadio(page).click();

  await expect(ownRadio(page)).toBeChecked();
  await expect(everyoneRadio(page)).not.toBeChecked();
  expect(requests).toEqual([]);
});

test('Pick_WhenMyRecordingsOnlyInNeedsConsent_ShouldDoNothing', async ({ mount, page }) => {
  await mount(<ProfileStatus page={withShared(sharedNeedsConsent)} onPage={noop} {...handlers} />);

  await ownRadio(page).click();

  await expect(page.getByRole('alertdialog')).toHaveCount(0);
});

test('GoBack_WhenNamed_ShouldOfferTheTickOffAndSendRemoveNamesFalseWithoutIt', async ({
  mount,
  page,
}) => {
  const bodies: unknown[] = [];
  await page.route(ownOnlyRoute, (route) => {
    bodies.push(route.request().postDataJSON());
    return route.fulfill({ json: withShared(sharedOwn) });
  });
  const pages: VoiceProfilePage[] = [];
  await mount(
    <ProfileStatus
      page={withShared(sharedEveryone)}
      onPage={(next) => pages.push(next)}
      {...handlers}
    />,
  );

  await ownRadio(page).click();

  await expect(page.getByRole('alertdialog')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Go back to your recordings only?' }),
  ).toBeVisible();
  const tick = page.getByRole('checkbox', { name: new RegExp(sharedNamed.removeLabel) });
  await expect(tick).not.toBeChecked();
  await dialog(page).getByRole('button', { name: 'My recordings only', exact: true }).click();

  await expect.poll(() => pages.length).toBe(1);
  expect(bodies).toEqual([{ removeNames: false }]);
  expect(pages[0].shared?.state).toBe('own');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
});

test('GoBack_WhenTheTickIsOn_ShouldSendRemoveNamesTrue', async ({ mount, page }) => {
  const bodies: unknown[] = [];
  await page.route(ownOnlyRoute, (route) => {
    bodies.push(route.request().postDataJSON());
    return route.fulfill({ json: withShared(sharedOwn) });
  });
  await mount(<ProfileStatus page={withShared(sharedEveryone)} onPage={noop} {...handlers} />);

  await ownRadio(page).click();
  await page.getByRole('checkbox', { name: new RegExp(sharedNamed.removeLabel) }).check();
  await dialog(page).getByRole('button', { name: 'My recordings only', exact: true }).click();

  await expect.poll(() => bodies.length).toBe(1);
  expect(bodies).toEqual([{ removeNames: true }]);
});

test('GoBack_WhenNobodyNamedThem_ShouldHaveNoTickAndSendFalse', async ({ mount, page }) => {
  const bodies: unknown[] = [];
  await page.route(ownOnlyRoute, (route) => {
    bodies.push(route.request().postDataJSON());
    return route.fulfill({ json: withShared(sharedOwn) });
  });
  await mount(<ProfileStatus page={withShared(sharedPaused)} onPage={noop} {...handlers} />);

  await ownRadio(page).click();

  await expect(page.getByRole('alertdialog')).toBeVisible();
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await dialog(page).getByRole('button', { name: 'My recordings only', exact: true }).click();
  await expect.poll(() => bodies.length).toBe(1);
  expect(bodies).toEqual([{ removeNames: false }]);
});

test('GoBack_WhenCancelled_ShouldLeaveTheChoiceSendNothingAndReturnFocus', async ({
  mount,
  page,
}) => {
  const requests: string[] = [];
  await page.route('**/api/**', (route) => {
    requests.push(route.request().url());
    return route.fulfill({ json: {} });
  });
  const pages: VoiceProfilePage[] = [];
  await mount(
    <ProfileStatus
      page={withShared(sharedEveryone)}
      onPage={(next) => pages.push(next)}
      {...handlers}
    />,
  );

  await ownRadio(page).click();
  await dialog(page).getByRole('button', { name: 'Cancel', exact: true }).click();

  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(everyoneRadio(page)).toBeChecked();
  await expect(ownRadio(page)).not.toBeChecked();
  await expect(ownRadio(page)).toBeFocused();
  expect(requests).toEqual([]);
  expect(pages).toEqual([]);
});

test('GoBack_WhenEscapeIsPressed_ShouldCloseAndLeaveTheChoice', async ({ mount, page }) => {
  await mount(<ProfileStatus page={withShared(sharedEveryone)} onPage={noop} {...handlers} />);

  await everyoneRadio(page).focus();
  await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await page.keyboard.press('Escape');

  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(everyoneRadio(page)).toBeChecked();
});

test('GoBack_WhenTheServerFails_ShouldShowTheErrorAndStayOpen', async ({ mount, page }) => {
  await page.route(ownOnlyRoute, (route) =>
    route.fulfill({ status: 500, json: { error: 'server_error' } }),
  );
  const pages: VoiceProfilePage[] = [];
  await mount(
    <ProfileStatus
      page={withShared(sharedEveryone)}
      onPage={(next) => pages.push(next)}
      {...handlers}
    />,
  );

  await ownRadio(page).click();
  const confirm = dialog(page).getByRole('button', { name: 'My recordings only', exact: true });
  await confirm.click();

  await expect(page.getByRole('alert')).toHaveText(
    "Couldn't go back to your recordings only. Try again.",
  );
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await expect(confirm).toBeEnabled();
  await expect(everyoneRadio(page)).toBeChecked();
  expect(pages).toEqual([]);
});

test('GoBack_WhenVoiceProfilesAreOff_ShouldSaySoAndStayOpen', async ({ mount, page }) => {
  await page.route(ownOnlyRoute, (route) =>
    route.fulfill({ status: 409, json: { error: 'voice_profiles_off' } }),
  );
  await mount(<ProfileStatus page={withShared(sharedEveryone)} onPage={noop} {...handlers} />);

  await ownRadio(page).click();
  await dialog(page).getByRole('button', { name: 'My recordings only', exact: true }).click();

  await expect(page.getByRole('alert')).toHaveText(
    'Voice profiles were turned off on this server.',
  );
  await expect(page.getByRole('alertdialog')).toBeVisible();
});
