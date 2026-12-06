import { expect, test } from '@playwright/experimental-ct-react';
import { AppRoutesStory } from './AppRoutesStory';

test('routes: /oauth/consent renders without a session', async ({ mount, page }) => {
  await page.route('**/api/me', (route) =>
    route.fulfill({
      json: {
        signedIn: false,
        name: null,
        email: null,
        photoUrl: null,
        state: null,
        isAdmin: false,
      },
    }),
  );

  const component = await mount(<AppRoutesStory />, {
    hooksConfig: { route: '/oauth/consent?request=x' },
  });

  await expect(component.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(component.getByTestId('where')).toHaveText('/oauth/consent');
});

test('routes: /settings/agents/activity sits inside the signed-in shell', async ({
  mount,
  page,
}) => {
  await page.route('**/api/me', (route) =>
    route.fulfill({
      json: {
        signedIn: true,
        name: 'Sam',
        email: 'sam@example.com',
        photoUrl: null,
        state: 'approved',
        isAdmin: false,
      },
    }),
  );

  const component = await mount(<AppRoutesStory />, {
    hooksConfig: { route: '/settings/agents/activity' },
  });

  await expect(component.getByTestId('who')).toHaveText('Sam');
  await expect(component.getByTestId('where')).toHaveText('/settings/agents/activity');
});
