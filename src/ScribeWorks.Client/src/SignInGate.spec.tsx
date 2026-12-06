import { expect, test } from '@playwright/experimental-ct-react';
import { SignInGateStory } from './SignInGateStory';

const signedOut = {
  signedIn: false,
  name: null,
  email: null,
  photoUrl: null,
  state: null,
  isAdmin: false,
};
const googleOptions = {
  google: true,
  signupMode: 'approval',
  allowedDomains: [],
  mode: 'google',
  proxy: null,
};
const proxyOptions = (refused: string | null) => ({
  google: false,
  signupMode: 'approval',
  allowedDomains: [],
  mode: 'proxy',
  proxy: { name: 'Acme sign-in', signOutUrl: null, refused },
});
const person = (state: string) => ({
  signedIn: true,
  name: 'Sam Rivera',
  email: 'sam@example.com',
  photoUrl: null,
  state,
  isAdmin: false,
});

test('gate: signed-out person goes to sign-in', async ({ mount, page }) => {
  await page.route('**/api/me', (route) => route.fulfill({ json: signedOut }));
  // The gate waits for the auth options before it chooses between sign-in and W17.
  await page.route('**/api/auth/options', (route) => route.fulfill({ json: googleOptions }));

  const component = await mount(<SignInGateStory />, { hooksConfig: { route: '/recordings?x=1' } });

  await expect(component.getByText('Sign-in page')).toBeVisible();
});

test('gate: pending person sees pending page', async ({ mount, page }) => {
  await page.route('**/api/me', (route) => route.fulfill({ json: person('pending') }));

  const component = await mount(<SignInGateStory />, { hooksConfig: { route: '/recordings' } });

  await expect(component.getByText('Pending page')).toBeVisible();
});

test('gate: allowPending lets pending through', async ({ mount, page }) => {
  await page.route('**/api/me', (route) => route.fulfill({ json: person('pending') }));

  const component = await mount(<SignInGateStory />, { hooksConfig: { route: '/device-sign-in' } });

  await expect(component.getByText('Device page')).toBeVisible();
});

test('gate: approved person sees the page', async ({ mount, page }) => {
  await page.route('**/api/me', (route) => route.fulfill({ json: person('approved') }));

  const component = await mount(<SignInGateStory />, { hooksConfig: { route: '/recordings' } });

  await expect(component.getByText('Recordings page')).toBeVisible();
});

test('gate: failed /api/me shows an error with retry, not sign-in', async ({ mount, page }) => {
  let calls = 0;
  await page.route('**/api/me', (route) => {
    calls += 1;
    return calls === 1 ? route.abort() : route.fulfill({ json: person('approved') });
  });

  const component = await mount(<SignInGateStory />, { hooksConfig: { route: '/recordings' } });

  await expect(page.getByRole('alert')).toContainText("couldn't check");
  await expect(component.getByText('Sign-in page')).toHaveCount(0);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(component.getByText('Recordings page')).toBeVisible();
});

test('gate: google mode still shows the sign-in page', async ({ mount, page }) => {
  await page.route('**/api/me', (route) => route.fulfill({ json: signedOut }));
  await page.route('**/api/auth/options', (route) => route.fulfill({ json: googleOptions }));

  const component = await mount(<SignInGateStory />, { hooksConfig: { route: '/recordings' } });

  await expect(component.getByText('Sign-in page')).toBeVisible();
  await expect(component.getByText('No sign-in arrived')).toHaveCount(0);
});

test('gate: proxy mode, signed out, shows no identity arrived', async ({ mount, page }) => {
  await page.route('**/api/me', (route) => route.fulfill({ json: signedOut }));
  await page.route('**/api/auth/options', (route) =>
    route.fulfill({ json: proxyOptions('no_identity') }),
  );

  const component = await mount(<SignInGateStory />, { hooksConfig: { route: '/recordings' } });

  await expect(component.getByRole('heading')).toHaveText('No sign-in arrived from Acme sign-in');
  await expect(component.getByText('Sign-in page')).toHaveCount(0);
});

test('gate: proxy mode with no refusal and no session also shows no identity arrived', async ({
  mount,
  page,
}) => {
  await page.route('**/api/me', (route) => route.fulfill({ json: signedOut }));
  await page.route('**/api/auth/options', (route) => route.fulfill({ json: proxyOptions(null) }));

  const component = await mount(<SignInGateStory />, { hooksConfig: { route: '/recordings' } });

  await expect(component.getByRole('heading')).toHaveText('No sign-in arrived from Acme sign-in');
});

test('gate: account_disabled shows account turned off', async ({ mount, page }) => {
  await page.route('**/api/me', (route) => route.fulfill({ json: signedOut }));
  await page.route('**/api/auth/options', (route) =>
    route.fulfill({ json: proxyOptions('account_disabled') }),
  );

  const component = await mount(<SignInGateStory />, { hooksConfig: { route: '/recordings' } });

  await expect(component.getByText('Your account is turned off. Ask an admin.')).toBeVisible();
  await expect(component.getByText('No sign-in arrived')).toHaveCount(0);
  await expect(component.getByRole('button', { name: 'Try again' })).toBeVisible();
});

test('gate: proxy mode, pending, still shows the pending page', async ({ mount, page }) => {
  await page.route('**/api/me', (route) => route.fulfill({ json: person('pending') }));
  await page.route('**/api/auth/options', (route) => route.fulfill({ json: proxyOptions(null) }));

  const component = await mount(<SignInGateStory />, { hooksConfig: { route: '/recordings' } });

  await expect(component.getByText('Pending page')).toBeVisible();
});

test('gate: failed options shows an error with retry, never a guessed sign-in', async ({
  mount,
  page,
}) => {
  await page.route('**/api/me', (route) => route.fulfill({ json: signedOut }));
  await page.route('**/api/auth/options', (route) => route.abort());

  const component = await mount(<SignInGateStory />, { hooksConfig: { route: '/recordings' } });

  await expect(page.getByRole('alert')).toContainText("couldn't reach the server");
  await expect(component.getByText('Sign-in page')).toHaveCount(0);
  await expect(component.getByText('No sign-in arrived')).toHaveCount(0);
  const reloaded = page.waitForEvent('framenavigated');
  await page.getByRole('button', { name: 'Try again' }).click();
  await reloaded;
});
