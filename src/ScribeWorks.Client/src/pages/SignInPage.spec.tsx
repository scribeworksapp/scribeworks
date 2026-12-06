import { expect, test } from '@playwright/experimental-ct-react';
import { SignInPageStory } from './SignInPageStory';

test('sign-in: Google button starts sign-in', async ({ mount, page }) => {
  await page.route('**/api/auth/options', (route) =>
    route.fulfill({ json: { google: true, signupMode: 'approval', allowedDomains: [] } }),
  );
  await page.route('**/api/auth/google**', (route) => route.fulfill({ status: 204 }));

  const component = await mount(<SignInPageStory />, {
    hooksConfig: { route: '/sign-in?returnTo=%2Frecordings' },
  });
  const request = page.waitForRequest('**/api/auth/google**');
  await component.getByRole('link', { name: 'Continue with Google' }).click();

  expect(new URL((await request).url()).search).toBe('?returnTo=%2Frecordings');
});

test('sign-in: Google off explains setup', async ({ mount, page }) => {
  await page.route('**/api/auth/options', (route) =>
    route.fulfill({ json: { google: false, signupMode: 'approval', allowedDomains: [] } }),
  );

  const component = await mount(<SignInPageStory />, { hooksConfig: { route: '/sign-in' } });

  await expect(component.getByRole('status')).toContainText('SCRIBEWORKS_GOOGLE_CLIENT_ID');
  await expect(component.getByRole('link', { name: 'Continue with Google' })).toHaveCount(0);
});

test('sign-in: an error from the server is shown', async ({ mount, page }) => {
  await page.route('**/api/auth/options', (route) =>
    route.fulfill({ json: { google: true, signupMode: 'approval', allowedDomains: [] } }),
  );

  const component = await mount(<SignInPageStory />, {
    hooksConfig: { route: '/sign-in?error=rejected' },
  });

  await expect(component.getByRole('alert')).toContainText(
    'Your account is turned off. Ask an admin.',
  );
  await expect(component.getByRole('alert').locator('svg')).toHaveCount(1);
});

test('sign-in: proxy mode redirects to the app, with no Google button', async ({ mount, page }) => {
  await page.route('**/api/auth/options', (route) =>
    route.fulfill({
      json: {
        google: false,
        signupMode: 'approval',
        allowedDomains: [],
        mode: 'proxy',
        proxy: { name: 'Acme sign-in', signOutUrl: null, refused: null },
      },
    }),
  );

  const component = await mount(<SignInPageStory />, { hooksConfig: { route: '/sign-in' } });

  await expect(component.getByText('Home page')).toBeVisible();
  await expect(component.getByRole('link', { name: 'Continue with Google' })).toHaveCount(0);
});

test('sign-in: options failing shows the reload notice', async ({ mount, page }) => {
  await page.route('**/api/auth/options', (route) => route.abort());

  const component = await mount(<SignInPageStory />, { hooksConfig: { route: '/sign-in' } });

  await expect(component.getByRole('alert')).toContainText("couldn't reach the server");
});

const options = (signupMode: string, allowedDomains: string[]) => ({
  google: true,
  signupMode,
  allowedDomains,
});

test('sign-in: approval mode names the allowed domains', async ({ mount, page }) => {
  await page.route('**/api/auth/options', (route) =>
    route.fulfill({ json: options('approval', ['acme.example']) }),
  );

  const component = await mount(<SignInPageStory />, { hooksConfig: { route: '/sign-in' } });

  await expect(component).toContainText('New here? Sign in and an admin approves you.');
  await expect(component).toContainText('People from acme.example get in straight away.');
});

test('sign-in: approval mode without domains has no domain line', async ({ mount, page }) => {
  await page.route('**/api/auth/options', (route) =>
    route.fulfill({ json: options('approval', []) }),
  );

  const component = await mount(<SignInPageStory />, { hooksConfig: { route: '/sign-in' } });

  await expect(component).toContainText('an admin approves you.');
  await expect(component).not.toContainText('get in straight away');
});

test('sign-in: invite-only mode says so', async ({ mount, page }) => {
  await page.route('**/api/auth/options', (route) =>
    route.fulfill({ json: options('invite_only', []) }),
  );

  const component = await mount(<SignInPageStory />, { hooksConfig: { route: '/sign-in' } });

  await expect(component).toContainText(
    "This server is invite only. If you don't have an account, ask an admin for an invite link.",
  );
});

test('sign-in: not invited shows the email and another-account link', async ({ mount, page }) => {
  await page.route('**/api/auth/options', (route) =>
    route.fulfill({ json: options('invite_only', []) }),
  );

  const component = await mount(<SignInPageStory />, {
    hooksConfig: { route: '/sign-in?error=not_invited&email=mia%40gmail.example' },
  });

  await expect(component.getByRole('alert')).toContainText('No account for mia@gmail.example');
  await expect(component.getByRole('link', { name: 'Use another Google account' })).toHaveAttribute(
    'href',
    '/api/auth/google?returnTo=%2F',
  );
  await expect(component.getByRole('link', { name: 'Continue with Google' })).toHaveCount(0);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`sign-in: approval page (${scheme})`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.route('**/api/auth/options', (route) =>
      route.fulfill({ json: options('approval', ['acme.example']) }),
    );
    const component = await mount(<SignInPageStory />, { hooksConfig: { route: '/sign-in' } });
    await expect(component).toContainText('get in straight away');
    await expect(component).toHaveScreenshot(`sign-in-approval-${scheme}.png`);
  });
}
