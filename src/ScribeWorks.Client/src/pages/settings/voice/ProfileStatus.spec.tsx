import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { VoiceProfilePage } from '../../../api/voiceProfileTypes';
import { ProfileStatus } from './ProfileStatus';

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

const noop = () => undefined;
const handlers = {
  onPage: noop,
  onCreate: noop,
  onTest: noop,
  onRemake: noop,
  onReconsent: noop,
  onDelete: noop,
};

test('Status_WhenNone_ShouldShowThreePointsCreateAndRetentionLinks', async ({ mount, page }) => {
  const none = golden('none');
  await mount(<ProfileStatus page={none} {...handlers} />);

  await expect(
    page.getByRole('heading', { name: 'Your voice profile', exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId('state-pill')).toHaveText('Not set up');
  await expect(page.getByText('Read three short passages', { exact: true })).toBeVisible();
  await expect(page.getByText('A voice print, not a recording', { exact: true })).toBeVisible();
  await expect(page.getByText('Only you, only your recordings', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Create my voice profile', exact: true }),
  ).toBeVisible();
  const links = page.getByTestId('retention-links');
  await expect(links).toContainText(none.retentionLabel);
  await expect(
    links.getByRole('link', { name: 'Voice profiles and the law', exact: true }),
  ).toHaveAttribute('href', none.consent.lawUrl);
  await expect(
    links.getByRole('link', { name: "This server's retention policy", exact: true }),
  ).toHaveAttribute('href', none.consent.policyUrl ?? '');
});

test('Status_WhenReady_ShouldShowMadeHowConsentAndEveryPlace', async ({ mount, page }) => {
  const ready = golden('ready');
  await mount(<ProfileStatus page={ready} {...handlers} />);

  await expect(page.getByTestId('state-pill')).toHaveText('On');
  await expect(page.getByText(ready.profile?.madeLabel ?? '', { exact: true })).toBeVisible();
  await expect(page.getByText(ready.profile?.howLabel ?? '', { exact: true })).toBeVisible();
  await expect(
    page.getByText('Labelling you as You in your own recordings', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(ready.profile?.consentLabel ?? '', { exact: true })).toBeVisible();
  await expect(page.getByText(ready.profile?.expiresLabel ?? '', { exact: true })).toBeVisible();
  await expect(page.getByText('Voice profiles and the law')).toHaveCount(1);
  await expect(
    page.getByRole('link', { name: 'Voice profiles and the law', exact: true }),
  ).toHaveAttribute('href', ready.consent.lawUrl);
  await expect(page.getByTestId('retention-links')).toHaveCount(0);
  const places = page.getByTestId('voice-place');
  await expect(places).toHaveCount(4);
  await expect(places.nth(0)).toContainText('This server');
  await expect(places.nth(0)).toContainText('scribe.example.com');
  await expect(places.nth(0)).toContainText('Has it');
  await expect(places.nth(1)).toContainText('Pixel 9');
  await expect(places.nth(1)).toContainText('Has it');
  await expect(places.nth(1)).toContainText('Synced 2 min ago');
  await expect(places.nth(2)).toContainText('Galaxy Tab');
  await expect(places.nth(2)).toContainText('Gets it at next sync');
  await expect(places.nth(3)).toContainText('iPhone 15');
  await expect(places.nth(3)).toContainText('Removes it at next sync');
  await expect(
    page.getByText(
      'A phone drops its copy when it signs out, after 30 days without a sync, or when the app is reinstalled.',
    ),
  ).toBeVisible();
});

test('Status_WhenReady_ConsentRecordLink_ShouldPointAtTheDownload', async ({ mount, page }) => {
  await mount(<ProfileStatus page={golden('ready')} {...handlers} />);

  const link = page.getByRole('link', { name: 'Download your consent record', exact: true });
  await expect(link).toHaveAttribute('href', '/api/voice-profile/consent-record');
  await expect(link).toHaveAttribute('download', '');
});

test('Status_WhenOff_ShouldShowOffLabelAndNoCreate', async ({ mount, page }) => {
  const off = golden('off');
  await mount(<ProfileStatus page={off} {...handlers} />);

  await expect(page.getByTestId('state-pill')).toHaveText('Off on this server');
  const notice = page.getByTestId('voice-notice');
  await expect(notice).toContainText(off.offLabel ?? '');
  await expect(notice).not.toContainText('Your voice profile was deleted');
  await expect(page.getByRole('button')).toHaveCount(0);
  await expect(page.getByTestId('retention-links')).toHaveCount(0);
});

test('Status_WhenOffAfterSwitchOff_ShouldShowDeletedLabel', async ({ mount, page }) => {
  const off = {
    ...golden('off'),
    deletedLabel:
      "Your server's admin turned voice profiles off on 8 Dec 2026, which deleted every voice print.",
  };
  await mount(<ProfileStatus page={off} {...handlers} />);

  const notice = page.getByTestId('voice-notice');
  await expect(notice).toContainText('Your voice profile was deleted');
  await expect(notice).toContainText(off.deletedLabel);
  await expect(page.getByRole('button')).toHaveCount(0);
});

test('Status_WhenNeedsRemake_ShouldOfferMakeItAgain', async ({ mount, page }) => {
  const remake = golden('needs-remake');
  await mount(<ProfileStatus page={remake} {...handlers} />);

  await expect(page.getByTestId('state-pill')).toHaveText('Make it again');
  const notice = page.getByTestId('voice-notice');
  await expect(notice).toContainText('Make your profile again');
  await expect(notice).toContainText(remake.remakeLabel ?? '');
  await expect(notice.getByRole('button', { name: 'Make it again', exact: true })).toBeVisible();
  await expect(page.getByTestId('retention-links')).toBeVisible();
});

test('Status_WhenNeedsConsent_ShouldOfferReviewAndSignAgain', async ({ mount, page }) => {
  const consent = golden('needs-consent');
  await mount(<ProfileStatus page={consent} {...handlers} />);

  await expect(page.getByTestId('state-pill')).toHaveText('Sign again');
  const notice = page.getByTestId('voice-notice');
  await expect(notice).toContainText(consent.reconsentLabel ?? '');
  await expect(notice).not.toContainText('Consent needed again');
  await expect(
    notice.getByRole('button', { name: 'Review and sign again', exact: true }),
  ).toBeVisible();
  const places = page.getByTestId('voice-place');
  await expect(places).toHaveCount(2);
  await expect(places.nth(0)).toContainText('This server');
  await expect(places.nth(0)).toContainText('Has it');
  await expect(places.nth(0)).toContainText('not used until you sign');
  await expect(places.nth(1)).toContainText('Pixel 9');
  await expect(places.nth(1)).toContainText('Removes it at next sync');
  await expect(places.nth(1)).toContainText('Synced 2 days ago');
});

test('Status_WhenNeedsRemakeS8_ShouldShowPlaces', async ({ mount, page }) => {
  const remake = {
    ...golden('needs-remake'),
    remakeLabel: "The server can't read your voice profile any more, so make it again.",
    places: golden('needs-remake').places.filter((place) => place.kind === 'phone'),
  };
  await mount(<ProfileStatus page={remake} {...handlers} />);

  const places = page.getByTestId('voice-place');
  await expect(places).toHaveCount(1);
  await expect(places.nth(0)).toContainText('Pixel 9');
  await expect(places.nth(0)).toContainText('Removes it at next sync');
  await expect(places.nth(0)).toContainText('Synced 1 h ago');
});

test('Status_Buttons_ShouldCallTheirProps', async ({ mount, page }) => {
  const calls: string[] = [];
  const record = (name: string) => () => {
    calls.push(name);
  };
  const props = {
    onPage: record('page'),
    onCreate: record('create'),
    onTest: record('test'),
    onRemake: record('remake'),
    onReconsent: record('reconsent'),
    onDelete: record('delete'),
  };
  const click = async (name: string) => {
    await page.getByRole('button', { name, exact: true }).click();
  };

  const none = await mount(<ProfileStatus page={golden('none')} {...props} />);
  await click('Create my voice profile');
  await none.unmount();

  const ready = await mount(<ProfileStatus page={golden('ready')} {...props} />);
  await click('Test it');
  await click('Make it again');
  await click('Delete my voice profile');
  await ready.unmount();

  const consent = await mount(<ProfileStatus page={golden('needs-consent')} {...props} />);
  await click('Review and sign again');
  await consent.unmount();

  expect(calls).toEqual(['create', 'test', 'remake', 'delete', 'reconsent']);
});

test('Status_WhenPolicyUrlNull_ShouldLeaveThePolicyLinkOut', async ({ mount, page }) => {
  const none = golden('none');
  await mount(
    <ProfileStatus
      page={{ ...none, consent: { ...none.consent, policyUrl: null } }}
      {...handlers}
    />,
  );

  const links = page.getByTestId('retention-links');
  await expect(
    links.getByRole('link', { name: 'Voice profiles and the law', exact: true }),
  ).toBeVisible();
  await expect(links.getByRole('link')).toHaveCount(1);
});
