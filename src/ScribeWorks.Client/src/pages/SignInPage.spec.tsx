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

const reviewOptions = {
  google: true,
  signupMode: 'approval',
  allowedDomains: [],
  mode: 'google',
  proxy: null,
  password: true,
};

test('sign-in: no email form unless the server offers password sign-in', async ({
  mount,
  page,
}) => {
  await page.route('**/api/auth/options', (route) =>
    route.fulfill({ json: options('approval', []) }),
  );

  const component = await mount(<SignInPageStory />, { hooksConfig: { route: '/sign-in' } });

  await expect(component.getByRole('link', { name: 'Continue with Google' })).toBeVisible();
  await expect(component.getByRole('button', { name: 'Sign in with email' })).toHaveCount(0);
});

test('sign-in: the review account signs in with email and lands on returnTo', async ({
  mount,
  page,
}) => {
  await page.route('**/api/auth/options', (route) => route.fulfill({ json: reviewOptions }));
  let sent: unknown = null;
  await page.route('**/api/auth/password', (route) => {
    sent = route.request().postDataJSON();
    return route.fulfill({ json: { returnTo: '/device-sign-in?state=abc' } });
  });
  await page.route('**/device-sign-in**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<p>Confirm page</p>' }),
  );

  const component = await mount(<SignInPageStory />, {
    hooksConfig: { route: '/sign-in?returnTo=%2Fdevice-sign-in%3Fstate%3Dabc' },
  });
  await component.getByRole('button', { name: 'Sign in with email' }).click();
  await expect(component.getByLabel('Email', { exact: true })).toBeFocused();
  await component.getByLabel('Email', { exact: true }).fill('review@example.test');
  await component.getByLabel('Password').fill('secret');
  await component.getByRole('button', { name: 'Sign in', exact: true }).click();

  await expect(page).toHaveURL(/\/device-sign-in\?state=abc$/);
  expect(sent).toEqual({
    email: 'review@example.test',
    password: 'secret',
    returnTo: '/device-sign-in?state=abc',
  });
});

test('sign-in: a refused email and password stays on the form with a message', async ({
  mount,
  page,
}) => {
  await page.route('**/api/auth/options', (route) => route.fulfill({ json: reviewOptions }));
  await page.route('**/api/auth/password', (route) =>
    route.fulfill({ status: 401, json: { error: 'sign_in_refused' } }),
  );

  const component = await mount(<SignInPageStory />, { hooksConfig: { route: '/sign-in' } });
  await component.getByRole('button', { name: 'Sign in with email' }).click();
  await component.getByLabel('Email', { exact: true }).fill('review@example.test');
  await component.getByLabel('Password').fill('wrong');
  await component.getByRole('button', { name: 'Sign in', exact: true }).click();

  await expect(component.getByRole('alert')).toContainText(
    "That email and password don't match an account on this server.",
  );
  await expect(component.getByLabel('Password')).toHaveValue('wrong');
});

test('sign-in: too many attempts says to wait', async ({ mount, page }) => {
  await page.route('**/api/auth/options', (route) => route.fulfill({ json: reviewOptions }));
  await page.route('**/api/auth/password', (route) =>
    route.fulfill({ status: 429, json: { error: 'too_many_attempts' } }),
  );

  const component = await mount(<SignInPageStory />, { hooksConfig: { route: '/sign-in' } });
  await component.getByRole('button', { name: 'Sign in with email' }).click();
  await component.getByLabel('Email', { exact: true }).fill('review@example.test');
  await component.getByLabel('Password').fill('secret');
  await component.getByRole('button', { name: 'Sign in', exact: true }).click();

  await expect(component.getByRole('alert')).toContainText('Too many attempts.');
});
