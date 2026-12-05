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
