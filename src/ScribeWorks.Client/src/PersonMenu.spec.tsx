import { expect, test } from '@playwright/experimental-ct-react';
import { PersonMenuStory } from './PersonMenuStory';

const proxyOptions = (signOutUrl: string | null) => ({
  google: false,
  signupMode: 'approval',
  allowedDomains: [],
  mode: 'proxy',
  proxy: { name: 'Acme sign-in', signOutUrl, refused: null },
});

const signedInMe = {
  signedIn: true,
  name: 'Sam Rivera',
  email: 'sam@example.com',
  photoUrl: null,
  state: 'approved',
  isAdmin: false,
};

test('shell: person menu signs out', async ({ mount, page }) => {
  await page.route('**/api/me', (route) =>
    route.fulfill({
      json: {
        signedIn: true,
        name: 'Sam Rivera',
        email: 'sam@example.com',
        photoUrl: null,
        state: 'approved',
        isAdmin: false,
      },
    }),
  );
  await page.route('**/api/auth/sign-out', (route) => route.fulfill({ status: 204 }));

  const component = await mount(<PersonMenuStory />);
  await component.getByRole('button', { name: 'Sam Rivera' }).click();
  await expect(component.getByText('sam@example.com')).toBeVisible();
  const request = page.waitForRequest('**/api/auth/sign-out');
  await component.getByRole('menuitem', { name: 'Sign out' }).click();

  expect((await request).method()).toBe('POST');
  await expect(component.getByText('Sign-in page')).toBeVisible();
});

test('proxy mode, signed in, shows the proxy label and menu explanation', async ({
  mount,
  page,
}) => {
  await page.route('**/api/me', (route) => route.fulfill({ json: signedInMe }));
  await page.route('**/api/auth/options', (route) =>
    route.fulfill({ json: proxyOptions('https://login.acme.example/logout') }),
  );

  const component = await mount(<PersonMenuStory />);
  await expect(component.getByTestId('proxy-label')).toHaveText('Acme sign-in');
  await component.getByRole('button', { name: 'Sam Rivera' }).click();

  await expect(component.getByTestId('proxy-explanation')).toContainText(
    "You're signed in through Acme sign-in, your company's identity proxy. ScribeWorks has no password for you, and your name comes from the proxy.",
  );
});

test('proxy sign out ends the session then goes to the sign-out url', async ({ mount, page }) => {
  await page.route('**/api/me', (route) => route.fulfill({ json: signedInMe }));
  await page.route('**/api/auth/options', (route) =>
    route.fulfill({ json: proxyOptions('https://login.acme.example/logout') }),
  );
  await page.route('**/api/auth/sign-out', (route) => route.fulfill({ status: 204 }));
  await page.route('https://login.acme.example/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<p>Logged out</p>' }),
  );

  const component = await mount(<PersonMenuStory />);
  await component.getByRole('button', { name: 'Sam Rivera' }).click();
  const request = page.waitForRequest('**/api/auth/sign-out');
  await component.getByRole('menuitem', { name: 'Sign out' }).click();

  expect((await request).method()).toBe('POST');
  await page.waitForURL('https://login.acme.example/logout');
});

test('proxy mode without a sign-out url has no sign out item', async ({ mount, page }) => {
  await page.route('**/api/me', (route) => route.fulfill({ json: signedInMe }));
  await page.route('**/api/auth/options', (route) => route.fulfill({ json: proxyOptions(null) }));

  const component = await mount(<PersonMenuStory />);
  await component.getByRole('button', { name: 'Sam Rivera' }).click();

  await expect(component.getByRole('menuitem', { name: 'Sign out' })).toHaveCount(0);
  await expect(component.getByTestId('proxy-explanation')).toContainText(
    'To sign out, sign out of Acme sign-in',
  );
});

test('google mode menu is unchanged', async ({ mount, page }) => {
  await page.route('**/api/me', (route) => route.fulfill({ json: signedInMe }));
  await page.route('**/api/auth/options', (route) =>
    route.fulfill({
      json: {
        google: true,
        signupMode: 'approval',
        allowedDomains: [],
        mode: 'google',
        proxy: null,
      },
    }),
  );

  const component = await mount(<PersonMenuStory />);
  await expect(component.getByTestId('proxy-label')).toHaveCount(0);
  await component.getByRole('button', { name: 'Sam Rivera' }).click();

  await expect(component.getByTestId('proxy-explanation')).toHaveCount(0);
  await expect(component.getByRole('menuitem', { name: 'Sign out' })).toBeVisible();
});

for (const [isAdmin, role] of [
  [false, 'Member'],
  [true, 'Admin'],
] as const) {
  test(`menu shows the ${role} role and a Your phones link`, async ({ mount, page }) => {
    await page.route('**/api/me', (route) => route.fulfill({ json: { ...signedInMe, isAdmin } }));

    const component = await mount(<PersonMenuStory />);
    await component.getByRole('button', { name: 'Sam Rivera' }).click();

    await expect(component.getByTestId('menu-identity')).toHaveText(`sam@example.com · ${role}`);
    await expect(component.getByRole('menuitem', { name: 'Your phones' })).toHaveAttribute(
      'href',
      '/settings/phones',
    );
  });
}

test('menu closes on Escape and returns focus to the person button', async ({ mount, page }) => {
  await page.route('**/api/me', (route) => route.fulfill({ json: signedInMe }));

  const component = await mount(<PersonMenuStory />);
  const button = component.getByRole('button', { name: 'Sam Rivera' });
  await button.click();
  await expect(component.getByRole('menu')).toBeVisible();
  await page.keyboard.press('Escape');

  await expect(component.getByRole('menu')).toHaveCount(0);
  await expect(button).toBeFocused();
});

test('menu closes on an outside click', async ({ mount, page }) => {
  await page.route('**/api/me', (route) => route.fulfill({ json: signedInMe }));

  const component = await mount(<PersonMenuStory />);
  await component.getByRole('button', { name: 'Sam Rivera' }).click();
  await component.getByText('Page body').click();

  await expect(component.getByRole('menu')).toHaveCount(0);
});

test('proxy label is a pill with a shield', async ({ mount, page }) => {
  await page.route('**/api/me', (route) => route.fulfill({ json: signedInMe }));
  await page.route('**/api/auth/options', (route) =>
    route.fulfill({ json: proxyOptions('https://login.acme.example/logout') }),
  );

  const component = await mount(<PersonMenuStory />);
  const label = component.getByTestId('proxy-label');
  await expect(label.getByTestId('proxy-shield')).toBeVisible();
  await expect(label).toHaveClass(/rounded-full/);
});
