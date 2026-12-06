import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import { Route, Routes } from 'react-router-dom';
import { InvitePage } from './InvitePage';

// Read at run time: a static JSON import makes the client build (tsc) need src/contracts.
const golden = JSON.parse(
  readFileSync(new URL('../../../contracts/invites/invite.json', import.meta.url), 'utf8'),
) as { email: string; role: string; invitedByName: string; expiresLabel: string };

const page$ = (
  <Routes>
    <Route path="/invite/:token" element={<InvitePage />} />
  </Routes>
);

test('invite: Continue with Google carries the token', async ({ mount, page }) => {
  await page.route('**/api/invites/k3H9', (route) => route.fulfill({ json: golden }));

  const component = await mount(page$, { hooksConfig: { route: '/invite/k3H9' } });

  await expect(component.getByRole('heading')).toHaveText('Joel invited you to ScribeWorks');
  await expect(component).toContainText('mia.chen@acme.example');
  await expect(component.getByText('member', { exact: true })).toBeVisible();
  await expect(component).toContainText('expires on 12 Dec');
  await expect(component.getByRole('link', { name: 'Continue with Google' })).toHaveAttribute(
    'href',
    '/api/auth/google?returnTo=%2F&invite=k3H9',
  );
});

const failures = [
  ['invite_used', 410, 'This invite was already used.'],
  ['invite_expired', 410, 'This invite has expired.'],
  ['invite_not_found', 404, "This invite link isn't valid."],
] as const;

for (const [code, status, text] of failures) {
  test(`invite: lookup ${code} shows its message and no button`, async ({ mount, page }) => {
    await page.route('**/api/invites/tok', (route) =>
      route.fulfill({ status, json: { error: code } }),
    );

    const component = await mount(page$, { hooksConfig: { route: '/invite/tok' } });

    await expect(component.getByRole('alert')).toContainText(text);
    await expect(component.getByRole('link', { name: 'Continue with Google' })).toHaveCount(0);
  });
}

for (const [code, , text] of failures) {
  test(`invite: ?error=${code} shows its message and no button`, async ({ mount, page }) => {
    await page.route('**/api/invites/tok', (route) => route.fulfill({ json: golden }));

    const component = await mount(page$, { hooksConfig: { route: `/invite/tok?error=${code}` } });

    await expect(component.getByRole('alert')).toContainText(text);
    await expect(component.getByRole('link', { name: 'Continue with Google' })).toHaveCount(0);
  });
}

test('invite: a realistic 43-character token reaches the lookup and the start URL', async ({
  mount,
  page,
}) => {
  const token = 'Ab3_-'.repeat(8) + 'xyz';
  await page.route(`**/api/invites/${token}`, (route) => route.fulfill({ json: golden }));

  const component = await mount(page$, { hooksConfig: { route: `/invite/${token}` } });

  await expect(component.getByRole('link', { name: 'Continue with Google' })).toHaveAttribute(
    'href',
    `/api/auth/google?returnTo=%2F&invite=${token}`,
  );
});

test('invite: wrong_account with a failed lookup uses the generic line', async ({
  mount,
  page,
}) => {
  await page.route('**/api/invites/tok', (route) =>
    route.fulfill({ status: 404, json: { error: 'invite_not_found' } }),
  );

  const component = await mount(page$, {
    hooksConfig: { route: '/invite/tok?error=wrong_account' },
  });

  await expect(component.getByRole('alert')).toContainText(
    'This invite is for a different account.',
  );
});

test('invite: an unknown 410 body is not reported as used', async ({ mount, page }) => {
  await page.route('**/api/invites/tok', (route) =>
    route.fulfill({ status: 410, json: { error: 'something_else' } }),
  );

  const component = await mount(page$, { hooksConfig: { route: '/invite/tok' } });

  await expect(component.getByRole('alert')).toContainText("couldn't reach the server");
});

test('invite: wrong_account names the invited email', async ({ mount, page }) => {
  await page.route('**/api/invites/tok', (route) => route.fulfill({ json: golden }));

  const component = await mount(page$, {
    hooksConfig: { route: '/invite/tok?error=wrong_account' },
  });

  await expect(component.getByRole('alert')).toContainText(
    'This invite is for mia.chen@acme.example. Sign in with that account.',
  );
  await expect(component.getByRole('link', { name: 'Continue with Google' })).toHaveCount(0);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`invite: page (${scheme})`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.route('**/api/invites/k3H9', (route) => route.fulfill({ json: golden }));
    const component = await mount(page$, { hooksConfig: { route: '/invite/k3H9' } });
    await expect(component.getByRole('heading')).toBeVisible();
    await expect(component).toHaveScreenshot(`invite-${scheme}.png`);
  });
}
