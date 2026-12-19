import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { VoiceConsent } from '../../../api/voiceProfileTypes';
import { ConsentDialog } from './ConsentDialog';

const golden = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../../../../../contracts/voice-profiles/${name}.json`, import.meta.url),
      'utf8',
    ),
  );

const consent = golden('voice-profile-page-none').consent as VoiceConsent;
const response = golden('consent-response') as { consentId: string };
const NAME = 'Lena Fischer';

test('Consent_ShouldShowEveryParagraphAndBothLinks', async ({ mount, page }) => {
  await mount(
    <ConsentDialog consent={consent} shared={null} onAgreed={() => {}} onClose={() => {}} />,
  );

  await expect(page.getByTestId('consent-dialog')).toBeVisible();
  await expect(page.getByRole('dialog', { name: consent.title })).toBeVisible();
  for (const p of consent.paragraphs)
    await expect(page.getByText(p, { exact: true })).toBeVisible();
  const law = page.getByRole('link', { name: 'Voice profiles and the law', exact: true });
  await expect(law).toHaveAttribute('href', consent.lawUrl);
  await expect(law).toHaveAttribute('target', '_blank');
  await expect(law).toHaveAttribute('rel', 'noopener noreferrer');
  const policy = page.getByRole('link', { name: "This server's retention policy", exact: true });
  await expect(policy).toHaveAttribute('href', consent.policyUrl!);
  await expect(policy).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(page.getByText('You can download what you signed from Settings.')).toBeVisible();
});

test('Consent_WhenPolicyUrlNull_ShouldLeaveThePolicyLinkOut', async ({ mount, page }) => {
  await mount(
    <ConsentDialog
      shared={null}
      consent={{ ...consent, policyUrl: null }}
      onAgreed={() => {}}
      onClose={() => {}}
    />,
  );

  await expect(
    page.getByRole('link', { name: 'Voice profiles and the law', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: "This server's retention policy" })).toHaveCount(0);
});

test('Consent_Button_ShouldStayDisabledUntilTickAndName', async ({ mount, page }) => {
  await mount(
    <ConsentDialog consent={consent} shared={null} onAgreed={() => {}} onClose={() => {}} />,
  );
  const button = page.getByRole('button', { name: consent.agreeLabel, exact: true });
  const tick = page.getByRole('checkbox', { name: consent.tickLabel, exact: true });
  const sign = page.getByLabel(consent.signLabel, { exact: true });

  await expect(button).toBeDisabled();
  await tick.check();
  await expect(button).toBeDisabled();
  await tick.uncheck();
  await sign.fill(NAME);
  await expect(button).toBeDisabled();
  await sign.fill('   ');
  await tick.check();
  await expect(button).toBeDisabled();
  await sign.fill(NAME);
  await expect(button).toBeEnabled();
});

const fillAndSign = async (
  page: Parameters<Parameters<typeof test>[2]>[0]['page'],
  name = NAME,
) => {
  await page.getByRole('checkbox', { name: consent.tickLabel, exact: true }).check();
  await page.getByLabel(consent.signLabel, { exact: true }).fill(name);
  await page.getByRole('button', { name: consent.agreeLabel, exact: true }).click();
};

test('Consent_Agree_ShouldPostVersionAgreedNameLocaleAndClient', async ({ mount, page }) => {
  let body: unknown;
  await page.route('**/api/voice-profile/consent', (route) => {
    body = route.request().postDataJSON();
    return route.fulfill({ json: response });
  });
  await mount(
    <ConsentDialog consent={consent} shared={null} onAgreed={() => {}} onClose={() => {}} />,
  );

  await fillAndSign(page, `  ${NAME}  `);

  await expect
    .poll(() => body)
    .toEqual({
      version: consent.version,
      agreed: true,
      signedName: NAME,
      locale: await page.evaluate(() => navigator.language),
      client: 'web',
    });
});

test('Consent_Agree_ShouldCallOnAgreedWithTheConsentId', async ({ mount, page }) => {
  await page.route('**/api/voice-profile/consent', (route) => route.fulfill({ json: response }));
  const agreed: string[] = [];
  await mount(
    <ConsentDialog
      consent={consent}
      shared={null}
      onAgreed={(id) => agreed.push(id)}
      onClose={() => {}}
    />,
  );

  await fillAndSign(page);

  await expect.poll(() => agreed).toEqual([response.consentId]);
});

const failures: [string, number, object, string][] = [
  [
    'Consent_WhenIncomplete_ShouldSayWhatIsMissing',
    400,
    { error: 'consent_incomplete' },
    'Tick the box and type your full name to sign.',
  ],
  [
    'Consent_WhenOutdated_ShouldAskToReopen',
    400,
    { error: 'consent_outdated' },
    'The consent text has just changed. Close this and open it again to read the new text.',
  ],
  [
    'Consent_WhenSwitchedOff_ShouldSaySo',
    409,
    { error: 'voice_profiles_off' },
    'Voice profiles were turned off on this server.',
  ],
];

for (const [name, status, json, text] of failures) {
  test(name, async ({ mount, page }) => {
    await page.route('**/api/voice-profile/consent', (route) => route.fulfill({ status, json }));
    await mount(
      <ConsentDialog consent={consent} shared={null} onAgreed={() => {}} onClose={() => {}} />,
    );

    await fillAndSign(page);

    await expect(page.getByRole('alert')).toHaveText(text);
    await expect(page.getByTestId('consent-dialog')).toBeVisible();
    await expect(page.getByRole('button', { name: consent.agreeLabel, exact: true })).toBeEnabled();
  });
}

test('Consent_WhenTheNetworkFails_ShouldStayOpenAndLetItRetry', async ({ mount, page }) => {
  let calls = 0;
  await page.route('**/api/voice-profile/consent', (route) => {
    calls += 1;
    return calls === 1 ? route.abort() : route.fulfill({ json: response });
  });
  const agreed: string[] = [];
  await mount(
    <ConsentDialog
      consent={consent}
      shared={null}
      onAgreed={(id) => agreed.push(id)}
      onClose={() => {}}
    />,
  );

  await fillAndSign(page);

  await expect(page.getByRole('alert')).toHaveText(
    "Couldn't send your consent. Check your connection and try again.",
  );
  const button = page.getByRole('button', { name: consent.agreeLabel, exact: true });
  await expect(button).toBeEnabled();
  await button.click();
  await expect.poll(() => agreed).toEqual([response.consentId]);
});

test('Consent_NotNow_ShouldCloseAndSendNothing', async ({ mount, page }) => {
  let sent = 0;
  await page.route('**/api/voice-profile/consent', (route) => {
    sent += 1;
    return route.fulfill({ json: response });
  });
  let closed = 0;
  await mount(
    <ConsentDialog
      consent={consent}
      shared={null}
      onAgreed={() => {}}
      onClose={() => (closed += 1)}
    />,
  );

  await page.getByRole('button', { name: 'Not now', exact: true }).click();

  await expect.poll(() => closed).toBe(1);
  expect(sent).toBe(0);
});
