import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { readFileSync } from 'node:fs';
import { PeopleSectionStory } from '../PeopleSectionStory';

const read = (file: string) =>
  JSON.parse(readFileSync(new URL(`../../../../../contracts/${file}`, import.meta.url), 'utf8'));
const people = read('identity/people.json');
const view = read('identity/sign-up-settings.json');

type View = { mode: string; allowedDomains: string[]; modeLocked: boolean; domainsLocked: boolean };

// Serves the admin session, the people list and the sign-up routes. PUT calls are recorded; `refuse` answers them
// with a golden error body instead.
async function serve(
  page: Page,
  start: Partial<View> = {},
  refuse?: { status: number; file: string },
) {
  let current: View = { ...view, modeLocked: false, domainsLocked: false, ...start };
  const puts: unknown[] = [];
  await page.route('**/api/me', (route) =>
    route.fulfill({
      json: {
        signedIn: true,
        name: 'Sam',
        email: 'sam@example.com',
        photoUrl: null,
        state: 'approved',
        isAdmin: true,
      },
    }),
  );
  await page.route('**/api/admin/people', (route) => route.fulfill({ json: people }));
  await page.route('**/api/admin/sign-up', (route) => {
    if (route.request().method() === 'PUT') {
      puts.push(route.request().postDataJSON());
      if (refuse) return route.fulfill({ status: refuse.status, json: read(refuse.file) });
      current = { ...current, ...(route.request().postDataJSON() as Partial<View>) };
    }
    return route.fulfill({ json: current });
  });
  return puts;
}

test('AdminSwitchesToInviteOnly', async ({ mount, page }) => {
  const puts = await serve(page);
  const component = await mount(<PeopleSectionStory />);
  await component.getByRole('tab', { name: 'People' }).click();

  await component.getByRole('radio', { name: /Only people you invite/ }).click();

  await expect(component.getByRole('radio', { name: /Only people you invite/ })).toBeChecked();
  expect(puts).toEqual([{ mode: 'invite_only', allowedDomains: view.allowedDomains }]);
});

test('AdminAddsAndRemovesADomain', async ({ mount, page }) => {
  const puts = await serve(page);
  const component = await mount(<PeopleSectionStory />);
  await component.getByRole('tab', { name: 'People' }).click();

  await component.getByLabel('Add a domain').fill('Acme.test');
  await component.getByRole('button', { name: '+ Add a domain' }).click();
  await expect(component.getByText('acme.test', { exact: true })).toBeVisible();

  await component.getByRole('button', { name: 'Remove example.com' }).click();
  await expect(component.getByText('example.com', { exact: true })).toHaveCount(0);
  expect(puts).toEqual([
    { mode: 'approval', allowedDomains: ['example.com', 'acme.test'] },
    { mode: 'approval', allowedDomains: ['acme.test'] },
  ]);
});

test('LockedModeShowsTheVariable', async ({ mount, page }) => {
  await serve(page, { modeLocked: true, domainsLocked: true });
  const component = await mount(<PeopleSectionStory />);
  await component.getByRole('tab', { name: 'People' }).click();

  await expect(component.getByText('SCRIBEWORKS_SIGNUP_ENABLED', { exact: true })).toBeVisible();
  await expect(component.getByText('SCRIBEWORKS_ALLOWED_DOMAINS', { exact: true })).toBeVisible();
  await expect(component.getByRole('radio', { name: /Only people you invite/ })).toBeDisabled();
  await expect(component.getByRole('button', { name: 'Remove example.com' })).toHaveCount(0);
});

test('SaveErrorShowsInline', async ({ mount, page }) => {
  await serve(page, {}, { status: 400, file: 'setup/error-invalid_domain.json' });
  const component = await mount(<PeopleSectionStory />);
  await component.getByRole('tab', { name: 'People' }).click();

  await component.getByLabel('Add a domain').fill('not a domain');
  await component.getByRole('button', { name: '+ Add a domain' }).click();

  await expect(component.getByRole('alert')).toContainText('That is not a domain');
  await expect(component.getByText('not a domain', { exact: true })).toHaveCount(0);
});

test('SaysThatAllowedDomainsJoinStraightAway', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<PeopleSectionStory />);
  await component.getByRole('tab', { name: 'People' }).click();
  const line = 'People at these domains join straight away, without an invite or approval.';

  await expect(component.getByText(line, { exact: true })).toBeVisible();
  await expect(component.getByText('No domains yet.')).toHaveCount(0);

  await component.getByRole('radio', { name: /Only people you invite/ }).click();
  await expect(component.getByRole('radio', { name: /Only people you invite/ })).toBeChecked();
  await expect(component.getByText(line, { exact: true })).toBeVisible();
  await expect(component.getByText(/or an address at an allowed domain, can join/)).toBeVisible();
});
