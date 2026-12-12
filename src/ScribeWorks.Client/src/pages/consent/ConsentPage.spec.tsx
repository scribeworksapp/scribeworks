import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { ConsentPageStory } from './ConsentPageStory';

const route = '/oauth/consent?request=r1';

// The page leaves for the agent's redirect, so the story reports each request out of the page as it goes.
async function recordCalls(page: Page) {
  const calls: string[] = [];
  await page.exposeFunction('recordCall', (call: string) => calls.push(call));
  return calls;
}

// The page hands the browser to the agent's redirect; answer that request so nothing leaves the host. Resolves once the
// browser has landed there: the next test reuses this page, and a redirect still under way breaks its first navigation.
async function captureRedirect(page: Page) {
  await page.route('https://claude.ai/**', (handler) =>
    handler.fulfill({ contentType: 'text/html', body: 'agent' }),
  );
  const request = await page.waitForRequest('https://claude.ai/**');
  await page.waitForURL('https://claude.ai/**');
  return request;
}

test('asks a signed-out visitor to sign in, naming the agent', async ({ mount }) => {
  const component = await mount(<ConsentPageStory view="agents/consent-sign-in.json" />, {
    hooksConfig: { route },
  });
  await expect(component.getByRole('heading')).toHaveText('Sign in to connect Claude');
  const link = component.getByRole('link', { name: 'Continue with Google' });
  await expect(link).toHaveAttribute('href', /^\/api\/auth\/google\?returnTo=/);
  await expect(component.getByRole('button', { name: 'Allow' })).toHaveCount(0);
});

test('shows waiting with no Allow', async ({ mount }) => {
  const component = await mount(<ConsentPageStory view="agents/consent-waiting.json" />, {
    hooksConfig: { route },
  });
  await expect(component.getByText("An admin hasn't approved this account yet")).toBeVisible();
  await expect(component.getByRole('button', { name: 'Allow' })).toHaveCount(0);
  await expect(component.getByRole('link', { name: 'Back to Claude' })).toHaveAttribute(
    'href',
    'https://claude.ai/callback?error=access_denied&state=xyz',
  );
});

test('shows agent access is off', async ({ mount }) => {
  const component = await mount(<ConsentPageStory view="agents/consent-agents-off.json" />, {
    hooksConfig: { route },
  });
  await expect(component.getByText('Agent access is off on this server')).toBeVisible();
  await expect(component.getByRole('button', { name: 'Allow' })).toHaveCount(0);
  await expect(component.getByRole('link', { name: 'Back to Claude' })).toBeVisible();
});

test('shows gone', async ({ mount }) => {
  const component = await mount(<ConsentPageStory view="agents/consent-gone.json" />, {
    hooksConfig: { route },
  });
  await expect(component.getByRole('alert')).toContainText('expired or was already answered');
  await expect(component.getByRole('button', { name: 'Allow' })).toHaveCount(0);
});

test('shows W8 with who is asking and who is signed in', async ({ mount }) => {
  const component = await mount(<ConsentPageStory view="agents/consent-ready.json" />, {
    hooksConfig: { route },
  });
  await expect(component.getByRole('heading')).toHaveText('Claude wants to use your ScribeWorks');
  await expect(component).toContainText('after you choose, you go back to claude.ai');
  await expect(
    component.getByLabel(/Read your recordings, transcripts and summaries/),
  ).toBeDisabled();
  await expect(component.getByLabel(/Rename recordings and speakers/)).toBeChecked();
  await expect(component).toContainText("It can't delete anything");
  await expect(component).toContainText('Mira Okafor');
});

for (const scheme of ['light', 'dark'] as const) {
  test(`screenshots W8, S9 and P11 in ${scheme}`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const w8 = await mount(<ConsentPageStory view="agents/consent-ready.json" />, {
      hooksConfig: { route },
    });
    await expect(w8.getByRole('button', { name: 'Allow' })).toBeVisible();
    await expect(page).toHaveScreenshot(`w8-consent-${scheme}.png`);

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page).toHaveScreenshot(`p11-consent-phone-${scheme}.png`);
    await w8.unmount();

    await page.setViewportSize({ width: 1280, height: 720 });
    const s9 = await mount(<ConsentPageStory view="agents/consent-sign-in.json" />, {
      hooksConfig: { route },
    });
    await expect(s9.getByRole('link', { name: 'Continue with Google' })).toBeVisible();
    await expect(page).toHaveScreenshot(`s9-sign-in-${scheme}.png`);
  });
}

test('allows with rename and follows the redirect', async ({ mount, page }) => {
  const calls = await recordCalls(page);
  const component = await mount(<ConsentPageStory view="agents/consent-ready.json" />, {
    hooksConfig: { route },
  });
  const redirect = captureRedirect(page);
  await component.getByRole('button', { name: 'Allow' }).click();
  expect((await redirect).url()).toBe('https://claude.ai/callback?code=abc123&state=xyz');
  expect(calls).toContain('POST /api/oauth/consent/r1 {"allow":true,"rename":true}');
});

test('allows read-only when Rename is unticked', async ({ mount, page }) => {
  const calls = await recordCalls(page);
  const component = await mount(<ConsentPageStory view="agents/consent-ready.json" />, {
    hooksConfig: { route },
  });
  await component.getByLabel(/Rename recordings and speakers/).uncheck();
  const redirect = captureRedirect(page);
  await component.getByRole('button', { name: 'Allow' }).click();
  await redirect;
  expect(calls).toContain('POST /api/oauth/consent/r1 {"allow":true,"rename":false}');
});

test('shows no Rename row when the agent asked only to read', async ({ mount }) => {
  const component = await mount(
    <ConsentPageStory view="agents/consent-ready.json" renameRequested={false} />,
    {
      hooksConfig: { route },
    },
  );
  await expect(component.getByLabel(/Read your recordings/)).toBeVisible();
  await expect(component.getByLabel(/Rename recordings and speakers/)).toHaveCount(0);
});

test('denies and follows the redirect', async ({ mount, page }) => {
  const calls = await recordCalls(page);
  const component = await mount(<ConsentPageStory view="agents/consent-ready.json" />, {
    hooksConfig: { route },
  });
  const redirect = captureRedirect(page);
  await component.getByRole('button', { name: 'Deny' }).click();
  await redirect;
  expect(calls).toContain('POST /api/oauth/consent/r1 {"allow":false}');
});

test('shows gone when Allow gets 404', async ({ mount }) => {
  const component = await mount(
    <ConsentPageStory view="agents/consent-ready.json" decisionStatus={404} />,
    { hooksConfig: { route } },
  );
  await component.getByRole('button', { name: 'Allow' }).click();
  await expect(component.getByRole('alert')).toContainText('expired or was already answered');
});

test('shows agent access off, with a way back, when Allow gets 409', async ({ mount, page }) => {
  const calls = await recordCalls(page);
  const component = await mount(
    <ConsentPageStory
      view="agents/consent-ready.json"
      decisionStatus={409}
      viewAfterPost="agents/consent-agents-off.json"
    />,
    { hooksConfig: { route } },
  );
  await component.getByRole('button', { name: 'Allow' }).click();
  await expect(component.getByText('Agent access is off on this server')).toBeVisible();
  await expect(component.getByRole('link', { name: 'Back to Claude' })).toHaveAttribute(
    'href',
    'https://claude.ai/callback?error=access_denied&state=xyz',
  );
  expect(calls.filter((call) => call.startsWith('GET /api/oauth/consent/r1'))).toHaveLength(2);
});

test('signs out and reads the request again when Switch account is pressed', async ({
  mount,
  page,
}) => {
  const calls = await recordCalls(page);
  const component = await mount(
    <ConsentPageStory
      view="agents/consent-ready.json"
      viewAfterPost="agents/consent-sign-in.json"
    />,
    { hooksConfig: { route } },
  );
  await component.getByRole('button', { name: /switch account/i }).click();
  await expect(component.getByRole('heading')).toHaveText('Sign in to connect Claude');
  expect(calls.filter((call) => call.startsWith('POST /api/auth/sign-out'))).toHaveLength(1);
  expect(calls.filter((call) => call.startsWith('GET /api/oauth/consent/r1'))).toHaveLength(2);
});
