import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { VoiceConsent, VoiceProfilePage } from '../../../api/voiceProfileTypes';
import { sharedConsent, sharedOwn } from '../../../test-support/sharedVoiceFixtures';
import { SharedConsentDialog } from './SharedConsentDialog';
import { SharedConsentStory } from './SharedConsentStory';

const golden = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../../../../../contracts/voice-profiles/${name}.json`, import.meta.url),
      'utf8',
    ),
  );

const readyPage = golden('voice-profile-page-ready') as VoiceProfilePage;
const consent = golden('voice-profile-page-none').consent as VoiceConsent;
const URL_PATTERN = '**/api/voice-profile/shared-consent';
const NAME = 'Lena Fischer';

const mountDialog = (
  mount: (c: React.JSX.Element) => Promise<unknown>,
  onSigned: (page: VoiceProfilePage) => void = () => {},
  onClose: () => void = () => {},
) => mount(<SharedConsentDialog shared={sharedOwn} onSigned={onSigned} onClose={onClose} />);

const signButton = (page: import('playwright').Page) =>
  page.getByRole('button', { name: sharedConsent.agreeLabel, exact: true });
const agreeTick = (page: import('playwright').Page) =>
  page.getByRole('checkbox', { name: sharedConsent.tickLabel, exact: true });
const residenceTick = (page: import('playwright').Page) =>
  page.getByRole('checkbox', { name: sharedConsent.residenceLabel, exact: true });
const nameField = (page: import('playwright').Page) =>
  page.getByLabel(sharedConsent.signLabel, { exact: true });

test('SharedConsent_ShouldShowTheServersWordsInOrder', async ({ mount, page }) => {
  await mountDialog(mount);

  await expect(page.getByRole('dialog', { name: sharedConsent.title })).toBeVisible();
  const text = await page.getByTestId('shared-consent-dialog').innerText();
  const words = [
    sharedConsent.intro.split(',')[0],
    ...sharedConsent.paragraphs.map((p) => p.slice(0, 20)),
  ];
  const at = words.map((w) => text.replace(/\s+/g, ' ').indexOf(w.replace(/\s+/g, ' ')));
  expect(at.every((i) => i >= 0)).toBe(true);
  expect(at).toEqual([...at].sort((a, b) => a - b));
  await expect(page.getByText(sharedConsent.residenceHelp, { exact: true })).toHaveCount(0);
  const law = page.getByRole('link', { name: 'Voice profiles and the law', exact: true });
  await expect(law).toHaveAttribute('href', sharedConsent.lawUrl);
  await expect(
    page.getByRole('link', { name: "This server's retention policy", exact: true }),
  ).toHaveAttribute('href', sharedConsent.policyUrl!);
  await expect(page.getByRole('radio')).toHaveCount(0);
});

test('SharedConsent_Sign_ShouldWakeOnlyWithBothTicksAndAName', async ({ mount, page }) => {
  await mountDialog(mount);

  await expect(signButton(page)).toBeDisabled();
  await agreeTick(page).check();
  await nameField(page).fill(NAME);
  await expect(signButton(page)).toBeDisabled();
  await agreeTick(page).uncheck();
  await residenceTick(page).check();
  await expect(signButton(page)).toBeDisabled();
  await agreeTick(page).check();
  await expect(signButton(page)).toBeEnabled();
  await nameField(page).fill('   ');
  await expect(signButton(page)).toBeDisabled();
});

test('SharedConsent_Sign_ShouldPostTheSignatureAndGiveTheNewPage', async ({ mount, page }) => {
  let body: unknown;
  await page.route(URL_PATTERN, (route) => {
    body = route.request().postDataJSON();
    return route.fulfill({ json: readyPage });
  });
  const signed: VoiceProfilePage[] = [];
  await mountDialog(mount, (p) => signed.push(p));

  await agreeTick(page).check();
  await residenceTick(page).check();
  await nameField(page).fill(`  ${NAME}  `);
  await signButton(page).click();

  await expect
    .poll(() => body)
    .toEqual({
      version: sharedConsent.version,
      agreed: true,
      livesOutside: true,
      signedName: NAME,
      locale: await page.evaluate(() => navigator.language),
      client: 'web',
    });
  await expect.poll(() => signed).toEqual([readyPage]);
});

const failures: [string, number, object, string][] = [
  [
    'SharedConsent_WhenOutdated_ShouldAskToReopen',
    400,
    { error: 'consent_outdated' },
    'The consent text has just changed. Close this and open it again to read the new text.',
  ],
  [
    'SharedConsent_WhenSharedMatchingOff_ShouldSaySo',
    409,
    { error: 'shared_matching_off' },
    'Your admin has turned shared matching off, so you can’t sign for it now.',
  ],
  [
    'SharedConsent_WhenNoProfile_ShouldSaySo',
    409,
    { error: 'no_profile' },
    'Your voice profile isn’t ready yet. Finish making it, then sign for this.',
  ],
  [
    'SharedConsent_WhenIncomplete_ShouldSayWhatIsMissing',
    400,
    { error: 'consent_incomplete' },
    'Tick every box and type your full name to sign.',
  ],
  [
    'SharedConsent_WhenVoiceProfilesOff_ShouldSaySo',
    409,
    { error: 'voice_profiles_off' },
    'Voice profiles were turned off on this server.',
  ],
];

for (const [name, status, json, text] of failures) {
  test(name, async ({ mount, page }) => {
    await page.route(URL_PATTERN, (route) => route.fulfill({ status, json }));
    await mountDialog(mount);

    await agreeTick(page).check();
    await residenceTick(page).check();
    await nameField(page).fill(NAME);
    await signButton(page).click();

    await expect(page.getByRole('alert')).toHaveText(text);
    await expect(signButton(page)).toBeEnabled();
  });
}

test('SharedConsent_WhenTheNetworkFails_ShouldStayOpenAndLetItRetry', async ({ mount, page }) => {
  let calls = 0;
  await page.route(URL_PATTERN, (route) => {
    calls += 1;
    return calls === 1 ? route.abort() : route.fulfill({ json: readyPage });
  });
  const signed: VoiceProfilePage[] = [];
  await mountDialog(mount, (p) => signed.push(p));

  await agreeTick(page).check();
  await residenceTick(page).check();
  await nameField(page).fill(NAME);
  await signButton(page).click();
  await expect(page.getByRole('alert')).toHaveText(
    "Couldn't send your consent. Check your connection and try again.",
  );
  await signButton(page).click();

  await expect.poll(() => signed).toEqual([readyPage]);
});

test('SharedConsent_NotNow_ShouldCloseAndSendNothing', async ({ mount, page }) => {
  let sent = 0;
  await page.route(URL_PATTERN, (route) => {
    sent += 1;
    return route.fulfill({ json: readyPage });
  });
  let closed = 0;
  await mountDialog(
    mount,
    () => {},
    () => (closed += 1),
  );

  await page.getByRole('button', { name: 'Not now', exact: true }).click();

  await expect.poll(() => closed).toBe(1);
  expect(sent).toBe(0);
});

test('SharedConsent_Close_ShouldGiveFocusBackToTheOpener', async ({ mount, page }) => {
  await mount(<SharedConsentStory dialog="sign" consent={consent} shared={sharedOwn} />);
  const opener = page.getByRole('button', { name: 'Open consent' });

  await opener.focus();
  await opener.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('SharedConsent_Keyboard_ShouldTickAndSignWithoutAMouse', async ({ mount, page }) => {
  await page.route(URL_PATTERN, (route) => route.fulfill({ json: readyPage }));
  const signed: VoiceProfilePage[] = [];
  await mountDialog(mount, (p) => signed.push(p));

  await agreeTick(page).focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await page.keyboard.press('Tab');
  await page.keyboard.type(NAME);
  await page.keyboard.press('Enter');

  await expect.poll(() => signed).toEqual([readyPage]);
});
