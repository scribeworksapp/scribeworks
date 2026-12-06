import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { readFileSync } from 'node:fs';
import { SignInSectionStory } from './SignInSectionStory';

// Read at run time: a static JSON import makes the client build (tsc) need src/contracts.
const golden = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`../../../../contracts/identity/${name}.json`, import.meta.url), 'utf8'),
  );
const settings = golden('sign-in-settings');
const failing = golden('sign-in-check');
const passing = {
  cameFrom: '10.0.4.12 · a trusted proxy',
  cameFromTrusted: true,
  checks: [
    {
      name: 'header',
      label: 'Token header',
      outcome: 'passed',
      detail: 'X-Forwarded-Access-Token · 1,214 bytes',
    },
    { name: 'signature', label: 'Signature', outcome: 'passed', detail: 'Valid · key 7f3a…' },
  ],
  problem: null,
  signedInBy: 'Your proxy sign-in',
};

// Serves the settings and the check (the check answers each entry of `checks` in turn, then repeats the last).
async function serve(page: Page, opts: { settings?: unknown; checks?: unknown[] } = {}) {
  const state = { checkCalls: 0 };
  const checks = opts.checks ?? [passing];
  await page.route('**/api/admin/sign-in', (route) =>
    route.fulfill({ json: opts.settings ?? settings }),
  );
  await page.route('**/api/admin/sign-in/check', (route) => {
    const body = checks[Math.min(state.checkCalls, checks.length - 1)];
    state.checkCalls += 1;
    return route.fulfill({ json: body });
  });
  return state;
}

test('sign-in section shows token mode in use and every proxy row', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<SignInSectionStory />);

  await expect(component.getByTestId('signin-mode-proxy_token')).toHaveAttribute(
    'data-in-use',
    'true',
  );
  await expect(component.getByTestId('signin-mode-proxy_token')).toContainText('In use');
  await expect(component.getByTestId('signin-mode-google')).toHaveAttribute('data-in-use', 'false');
  const rows = component.getByTestId('signin-proxy-row');
  // The golden's seven settings, plus New people and First admin.
  await expect(rows).toHaveCount(settings.proxy.rows.length + 2);
  for (const r of settings.proxy.rows) {
    await expect(rows.filter({ hasText: r.label })).toContainText(r.value);
    await expect(component.locator(`[title="${r.setting}"]`)).toHaveCount(1);
  }
  await expect(component.getByText(settings.proxy.newPeople)).toBeVisible();
  await expect(component.getByText(settings.firstAdmin.label)).toBeVisible();
});

test('check headers lists checks and shows no problem when all pass', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<SignInSectionStory />);

  await expect(component.getByTestId('signin-check-row')).toHaveCount(2);
  await expect(component.getByText('Valid · key 7f3a…')).toBeVisible();
  await expect(component.getByTestId('signin-signed-in-by')).toContainText('Your proxy sign-in');
  await expect(component.getByTestId('signin-problem')).toHaveCount(0);
});

test('check headers shows the first failure with its advice', async ({ mount, page }) => {
  await serve(page, { checks: [failing] });
  const component = await mount(<SignInSectionStory />);

  const problem = component.getByTestId('signin-problem');
  await expect(problem).toContainText(failing.problem.title);
  await expect(problem).toContainText(failing.problem.advice);
  const first = component.getByTestId('signin-check-row').first();
  await expect(first).toHaveAttribute('data-outcome', 'failed');
  // Not colour alone: the failed row says so in words for assistive tech.
  await expect(first).toContainText('Failed');
  await expect(component.getByTestId('signin-signed-in-by')).toContainText(failing.signedInBy);
});

test('check again refetches the check', async ({ mount, page }) => {
  const state = await serve(page, { checks: [failing, passing] });
  const component = await mount(<SignInSectionStory />);
  await expect(component.getByTestId('signin-problem')).toBeVisible();
  expect(state.checkCalls).toBe(1);

  await component.getByRole('button', { name: 'Check again' }).click();

  await expect(component.getByTestId('signin-problem')).toHaveCount(0);
  expect(state.checkCalls).toBe(2);
});

test('copy as a list copies the pass-through paths', async ({ mount, page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await serve(page);
  const component = await mount(<SignInSectionStory />);

  await component.getByRole('button', { name: 'Copy as a list' }).click();

  await expect(component.getByRole('status')).toHaveText('Copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    settings.passThrough.map((p: { path: string }) => p.path).join('\n'),
  );
});

test('google mode shows client id and sign-up setting', async ({ mount, page }) => {
  const google = {
    mode: 'google',
    modes: [
      { id: 'google', label: 'Google', detail: 'On.', inUse: true },
      { id: 'proxy_token', label: 'Proxy · token', detail: 'Off.', inUse: false },
      { id: 'proxy_header', label: 'Proxy · header', detail: 'Off.', inUse: false },
    ],
    google: {
      clientId: 'client-1.apps.example.com',
      signupMode: 'invite_only',
      allowedDomains: ['acme.example'],
    },
    proxy: null,
    firstAdmin: { email: 'joel@acme.example', label: 'joel@acme.example (done)' },
    passThrough: settings.passThrough,
  };
  const state = await serve(page, { settings: google });
  const component = await mount(<SignInSectionStory />);

  await expect(component.getByTestId('signin-mode-google')).toHaveAttribute('data-in-use', 'true');
  await expect(component.getByTestId('signin-google-client')).toHaveText(
    'client-1.apps.example.com',
  );
  await expect(component.getByTestId('signin-google-signup')).toContainText('Invite only');
  await expect(component.getByTestId('signin-google-signup')).toContainText('acme.example');
  await expect(component.getByRole('heading', { name: 'Check headers' })).toHaveCount(0);
  expect(state.checkCalls).toBe(0);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`sign-in section: token mode with a failing check (${scheme})`, async ({ mount, page }) => {
    await page.setViewportSize({ width: 1100, height: 900 });
    await page.emulateMedia({ colorScheme: scheme });
    await serve(page, { checks: [failing] });
    const component = await mount(<SignInSectionStory />);
    await expect(component.getByTestId('signin-problem')).toBeVisible();
    await expect(component).toHaveScreenshot(`sign-in-section-failing-${scheme}.png`);
  });

  test(`sign-in section: token mode, all checks pass (${scheme})`, async ({ mount, page }) => {
    await page.setViewportSize({ width: 1100, height: 900 });
    await page.emulateMedia({ colorScheme: scheme });
    await serve(page);
    const component = await mount(<SignInSectionStory />);
    await expect(component.getByTestId('signin-check-row')).toHaveCount(2);
    await expect(component).toHaveScreenshot(`sign-in-section-passing-${scheme}.png`);
  });
}
