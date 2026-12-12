import { expect, test } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright';
import { readFileSync } from 'node:fs';
import { dropLive, goLive, pushLive } from '../../test-support/live';
import { PeopleSectionStory } from './PeopleSectionStory';

// Read at run time, like RecordingPage.spec: a static JSON import makes the client build (tsc) need
// src/contracts, which the Docker frontend stage doesn't copy.
const people = JSON.parse(
  readFileSync(new URL('../../../../contracts/identity/people.json', import.meta.url), 'utf8'),
) as { people: { id: string; status: string }[] };

const me = (isAdmin: boolean) => ({
  signedIn: true,
  name: 'Sam',
  email: 'sam@example.com',
  photoUrl: null,
  state: 'approved',
  isAdmin,
});

const golden = JSON.parse(
  readFileSync(new URL('../../../../contracts/identity/people.json', import.meta.url), 'utf8'),
) as { signup: unknown; people: Record<string, unknown>[]; invites: Record<string, unknown>[] };
const linkGolden = JSON.parse(
  readFileSync(new URL('../../../../contracts/admin/invite-link.json', import.meta.url), 'utf8'),
) as { url: string };

const tom = {
  id: 'b1b1b1b1-0000-4000-8000-000000000001',
  name: 'Tom Reyes',
  email: 'tom@acme.example',
  photoUrl: null,
  role: 'member',
  status: 'active',
  recordings: 12,
  joinedLabel: '2 Dec 2026',
  isYou: false,
};
const kim = {
  id: 'b1b1b1b1-0000-4000-8000-000000000002',
  name: 'Alex Kim',
  email: 'alex.kim@acme.example',
  photoUrl: null,
  role: 'member',
  status: 'disabled',
  recordings: 31,
  joinedLabel: '1 Dec 2026',
  isYou: false,
};

// Serves the golden list (plus an active and a disabled person) with counts worked out from the rows. Every call is
// recorded; approve and reject turn that person's status, a role call turns the role (or answers 409 last_admin),
// and the invite calls re-issue and remove.
async function serve(
  page: Page,
  isAdmin: boolean,
  opts: { lastAdmin?: boolean; inviteRole?: 403 | 404 } = {},
) {
  const rows = structuredClone([...golden.people, tom, kim]);
  const invites = structuredClone(golden.invites);
  // Server numbers that deliberately differ from what the rows add up to: a client that works the counts out
  // itself would show other numbers. C3: all counts people only.
  const counts = { all: 9, waiting: 1, invited: 3, admins: 4 };
  const calls: string[] = [];
  const bodies: unknown[] = [];
  // The golden's Google photo: a grey square, so no run depends on the network.
  await page.route('https://lh3.googleusercontent.com/**', (route) =>
    route.fulfill({
      contentType: 'image/png',
      body: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mO8c+fOfwAHwwNUQ3C5xQAAAABJRU5ErkJggg==',
        'base64',
      ),
    }),
  );
  await page.route('**/api/me', (route) => route.fulfill({ json: me(isAdmin) }));
  await page.route('**/api/admin/people', (route) =>
    route.fulfill({
      json: {
        signup: golden.signup,
        counts,
        people: rows,
        invites,
      },
    }),
  );
  await page.route('**/api/admin/sign-up', (route) =>
    route.fulfill({
      json: { ...(golden.signup as object), modeLocked: false, domainsLocked: false },
    }),
  );
  await page.route('**/api/admin/people/*/*', (route) => {
    const [, , , , id, action] = new URL(route.request().url()).pathname.split('/');
    calls.push(`${route.request().method()} ${action} ${id}`);
    if (action === 'role') {
      if (opts.lastAdmin) {
        return route.fulfill({ status: 409, json: { error: 'last_admin' } });
      }
      const body = route.request().postDataJSON() as { role: string };
      bodies.push(body);
      rows.find((r) => r.id === id)!.role = body.role;
      return route.fulfill({ status: 204 });
    }
    if (action === 'reject' && opts.lastAdmin) {
      return route.fulfill({ status: 409, json: { error: 'last_admin' } });
    }
    const person = rows.find((r) => r.id === id)!;
    if (person.status === 'waiting') counts.waiting -= 1;
    person.status = action === 'approve' ? 'active' : 'disabled';
    return route.fulfill({ status: 204 });
  });
  await page.route('**/api/admin/invites/*/role', (route) => {
    const id = new URL(route.request().url()).pathname.split('/')[4];
    calls.push(`PUT invite-role ${id}`);
    if (opts.inviteRole) {
      return route.fulfill({ status: opts.inviteRole, json: { error: 'refused' } });
    }
    const body = route.request().postDataJSON() as { role: string };
    bodies.push(body);
    invites.find((i) => i.id === id)!.role = body.role;
    return route.fulfill({ status: 204 });
  });
  await page.route('**/api/admin/invites/*/link', (route) => {
    calls.push(`POST link ${new URL(route.request().url()).pathname.split('/')[4]}`);
    return route.fulfill({ json: linkGolden });
  });
  await page.route('**/api/admin/invites/*', (route) => {
    const id = new URL(route.request().url()).pathname.split('/')[4];
    calls.push(`${route.request().method()} invite ${id}`);
    invites.splice(0, invites.length, ...invites.filter((i) => i.id !== id));
    counts.invited -= 1;
    return route.fulfill({ status: 204 });
  });
  return { posts: calls, rows, bodies };
}

async function open(component: Locator) {
  await component.getByRole('tab', { name: /People/ }).click();
}

test('people: admin approves a pending person', async ({ mount, page }) => {
  const { posts } = await serve(page, true);
  const component = await mount(<PeopleSectionStory />);

  await component.getByRole('tab', { name: 'People' }).click();
  const alex = component.getByRole('row', { name: /Alex Chen/ });
  await expect(alex).toContainText('Waiting');
  await alex.getByRole('button', { name: 'Approve' }).click();

  await expect(alex).toContainText('Active');
  expect(posts).toEqual([`POST approve ${people.people[0].id}`]);
});

test('people: reject asks first', async ({ mount, page }) => {
  const { posts } = await serve(page, true);
  const component = await mount(<PeopleSectionStory />);

  await component.getByRole('tab', { name: 'People' }).click();
  const alex = component.getByRole('row', { name: /Alex Chen/ });
  await alex.getByRole('button', { name: 'Reject' }).click();
  await expect(alex).toContainText('Reject Alex Chen?');
  expect(posts).toEqual([]);

  await alex.getByRole('button', { name: 'Cancel' }).click();
  await expect(alex).not.toContainText('Reject Alex Chen?');
  await alex.getByRole('button', { name: 'Reject' }).click();
  await alex.getByRole('button', { name: 'Yes, reject' }).click();

  await expect(alex).toContainText('Disabled');
  await expect(alex).not.toContainText('Reject Alex Chen?');
  await expect(alex.getByRole('button', { name: 'Enable' })).toBeVisible();
  expect(posts).toEqual([`POST reject ${people.people[0].id}`]);
});

test('people: filter tabs show counts from the view and narrow the rows', async ({
  mount,
  page,
}) => {
  await serve(page, true);
  const component = await mount(<PeopleSectionStory />);
  await open(component);

  // The server's numbers, not the row counts (4 people, 1 invite, 1 admin).
  await expect(component.getByRole('button', { name: 'All 9' })).toBeVisible();
  await expect(component.getByRole('button', { name: 'Waiting 1' })).toBeVisible();
  await expect(component.getByRole('button', { name: 'Invited 3' })).toBeVisible();
  await expect(component.getByRole('button', { name: 'Admins 4' })).toBeVisible();

  await component.getByRole('button', { name: /^Waiting/ }).click();
  await expect(component.getByRole('row', { name: /Alex Chen/ })).toBeVisible();
  await expect(component.getByRole('row', { name: /Sam Rivera/ })).toHaveCount(0);
  await expect(component.getByRole('row', { name: /mia.chen/ })).toHaveCount(0);

  await component.getByRole('button', { name: /^Invited/ }).click();
  await expect(component.getByRole('row', { name: /mia.chen@acme.example/ })).toBeVisible();
  await expect(component.getByRole('row', { name: /Alex Chen/ })).toHaveCount(0);
  await component.getByRole('searchbox').fill('nobody');
  await expect(component.getByRole('row', { name: /mia.chen/ })).toHaveCount(0);
  await component.getByRole('searchbox').fill('MIA');
  await expect(component.getByRole('row', { name: /mia.chen/ })).toBeVisible();
  await component.getByRole('searchbox').fill('');

  await component.getByRole('button', { name: /^Admins/ }).click();
  await expect(component.getByRole('row', { name: /Sam Rivera/ })).toBeVisible();
  await expect(component.getByRole('row', { name: /Tom Reyes/ })).toHaveCount(0);

  await component.getByRole('button', { name: /^All/ }).click();
  await component.getByRole('searchbox').fill('kim');
  await expect(component.getByRole('row', { name: /Alex Kim/ })).toBeVisible();
  await expect(component.getByRole('row', { name: /Tom Reyes/ })).toHaveCount(0);
});

test('people: the sign-up control shows the mode and the allowed domains', async ({
  mount,
  page,
}) => {
  await serve(page, true);
  const component = await mount(<PeopleSectionStory />);
  await open(component);

  await expect(component.getByRole('radio', { name: /People you approve/ })).toBeChecked();
  await expect(component.getByRole('button', { name: 'Remove acme.example' })).toBeVisible();
});

test('people: disable from the menu, and enable a disabled person', async ({ mount, page }) => {
  const { posts } = await serve(page, true);
  const component = await mount(<PeopleSectionStory />);
  await open(component);

  const tomRow = component.getByRole('row', { name: /Tom Reyes/ });
  await tomRow.getByRole('button', { name: 'More actions for Tom Reyes' }).click();
  await tomRow.getByRole('menuitem', { name: 'Disable' }).click();
  await expect(tomRow).toContainText('Disabled');
  await tomRow.getByRole('button', { name: 'Enable' }).click();
  await expect(tomRow).toContainText('Active');

  expect(posts).toEqual([`POST reject ${tom.id}`, `POST approve ${tom.id}`]);
});

test('people: you cannot disable yourself', async ({ mount, page }) => {
  await serve(page, true);
  const component = await mount(<PeopleSectionStory />);
  await open(component);

  const you = component.getByRole('row', { name: /Sam Rivera/ });
  await expect(you).toContainText('(you)');
  await expect(you.getByRole('button', { name: /More actions/ })).toHaveCount(0);
});

test('people: changing a role sends the new role', async ({ mount, page }) => {
  const { posts, bodies } = await serve(page, true);
  const component = await mount(<PeopleSectionStory />);
  await open(component);

  const select = component.getByRole('combobox', { name: 'Role for Tom Reyes' });
  await select.selectOption('admin');

  await expect(select).toHaveValue('admin');
  expect(posts).toEqual([`PUT role ${tom.id}`]);
  expect(bodies).toEqual([{ role: 'admin' }]);
});

test('people: an admin changes a pending invite role from its row', async ({ mount, page }) => {
  const { posts, bodies } = await serve(page, true);
  const component = await mount(<PeopleSectionStory />);
  await open(component);

  const select = component.getByRole('combobox', { name: 'Role for mia.chen@acme.example' });
  await expect(select).toHaveValue('member');
  await select.selectOption('admin');

  await expect(select).toHaveValue('admin');
  expect(posts).toEqual([`PUT invite-role ${golden.invites[0].id}`]);
  expect(bodies).toEqual([{ role: 'admin' }]);
});

for (const [status, message] of [
  [404, 'That invite is no longer open.'],
  [403, 'Only admins can change an invite\u2019s role.'],
] as const) {
  test(`people: a ${status} on an invite role change keeps the old role and says why`, async ({
    mount,
    page,
  }) => {
    await serve(page, true, { inviteRole: status });
    const component = await mount(<PeopleSectionStory />);
    await open(component);

    const select = component.getByRole('combobox', { name: 'Role for mia.chen@acme.example' });
    await select.selectOption('admin');

    await expect(component.getByRole('alert')).toHaveText(message);
    await expect(select).toHaveValue('member');
  });
}

test('people: rows show the photo, or the first letter without one', async ({ mount, page }) => {
  await serve(page, true);
  const component = await mount(<PeopleSectionStory />);
  await open(component);

  const withPhoto = golden.people.find((p) => p.photoUrl)!;
  const photoRow = component.getByRole('row', { name: new RegExp(String(withPhoto.name)) });
  await expect(photoRow.getByTestId('avatar')).toHaveAttribute('src', String(withPhoto.photoUrl));
  const tomRow = component.getByRole('row', { name: /Tom Reyes/ });
  await expect(tomRow.locator('img')).toHaveCount(0);
  await expect(tomRow.getByTestId('avatar')).toHaveText('T');
  await expect(
    component.getByRole('row', { name: /mia.chen@acme.example/ }).getByTestId('avatar'),
  ).toHaveText('?');
});

test('people: last_admin on a role change shows the message and keeps the old role', async ({
  mount,
  page,
}) => {
  await serve(page, true, { lastAdmin: true });
  const component = await mount(<PeopleSectionStory />);
  await open(component);

  const select = component.getByRole('combobox', { name: 'Role for Sam Rivera' });
  await select.selectOption('member');

  await expect(component.getByRole('alert')).toHaveText('There has to be at least one admin.');
  await expect(select).toHaveValue('admin');
});

test('people: last_admin on a disable shows the message and keeps the person active', async ({
  mount,
  page,
}) => {
  await serve(page, true, { lastAdmin: true });
  const component = await mount(<PeopleSectionStory />);
  await open(component);

  const tomRow = component.getByRole('row', { name: /Tom Reyes/ });
  await tomRow.getByRole('button', { name: 'More actions for Tom Reyes' }).click();
  await tomRow.getByRole('menuitem', { name: 'Disable' }).click();

  await expect(component.getByRole('alert')).toHaveText('There has to be at least one admin.');
  await expect(tomRow).toContainText('Active');
});

test('people: the more-actions menu keeps its trigger, and Escape closes it and returns focus', async ({
  mount,
  page,
}) => {
  await serve(page, true);
  const component = await mount(<PeopleSectionStory />);
  await open(component);

  const trigger = component.getByRole('button', { name: 'More actions for Tom Reyes' });
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await trigger.click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect(component.getByRole('menu', { name: 'Actions for Tom Reyes' })).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(component.getByRole('menu')).toHaveCount(0);
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger).toBeFocused();
});

test('people: Tab out of the more-actions menu closes it', async ({ mount, page }) => {
  await serve(page, true);
  const component = await mount(<PeopleSectionStory />);
  await open(component);

  const trigger = component.getByRole('button', { name: 'More actions for Tom Reyes' });
  await trigger.click();
  await expect(component.getByRole('menu')).toBeVisible();

  await page.keyboard.press('Tab');
  await expect(component.getByRole('menu')).toHaveCount(0);
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');

  // Shift+Tab from the item lands on the trigger (still inside); one more leaves.
  await trigger.click();
  await page.keyboard.press('Shift+Tab');
  await expect(component.getByRole('menu')).toBeVisible();
  await page.keyboard.press('Shift+Tab');
  await expect(component.getByRole('menu')).toHaveCount(0);
});

test('people: a failed role change leaves the select on the server value', async ({
  mount,
  page,
}) => {
  await serve(page, true, { lastAdmin: true });
  const component = await mount(<PeopleSectionStory />);
  await open(component);

  const select = component.getByRole('combobox', { name: 'Role for Tom Reyes' });
  await expect(select).toHaveValue('member');
  await select.selectOption('admin');

  await expect(component.getByRole('alert')).toBeVisible();
  await expect(select).toHaveValue('member');
});

test('people: a refused clipboard write then a good one drops the old read-only link', async ({
  mount,
  page,
}) => {
  const urls = [
    'https://scribe.acme.example/invite/first',
    'https://scribe.acme.example/invite/second',
  ];
  const { posts } = await serve(page, true);
  await page.route('**/api/admin/invites/*/link', (route) => {
    posts.push('POST link');
    return route.fulfill({ json: { ...linkGolden, url: urls[posts.length - 1] } });
  });
  const component = await mount(<PeopleSectionStory />);
  await open(component);
  // The first write is refused, later ones succeed.
  await page.evaluate(() => {
    let writes = 0;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: () => (++writes === 1 ? Promise.reject(new Error('denied')) : Promise.resolve()),
      },
    });
  });

  const mia = component.getByRole('row', { name: /mia.chen@acme.example/ });
  await mia.getByRole('button', { name: 'Copy link' }).click();
  await mia.getByRole('button', { name: 'Make new link' }).click();
  await expect(mia.getByRole('textbox', { name: /New link/ })).toHaveValue(urls[0]);

  await mia.getByRole('button', { name: 'Copy link' }).click();
  await mia.getByRole('button', { name: 'Make new link' }).click();
  await expect(mia.getByRole('status')).toHaveText('Link copied');
  await expect(mia.getByRole('textbox')).toHaveCount(0);
});

test('people: invite row Copy link confirms, re-issues and copies the new link', async ({
  mount,
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const { posts } = await serve(page, true);
  const component = await mount(<PeopleSectionStory />);
  await open(component);

  const mia = component.getByRole('row', { name: /mia.chen@acme.example/ });
  await expect(mia).toContainText('Invited · until 12 Dec');
  await mia.getByRole('button', { name: 'Copy link' }).click();
  await expect(mia).toContainText('This makes a new link. The one you sent before stops working.');
  expect(posts).toEqual([]);

  await mia.getByRole('button', { name: 'Make new link' }).click();
  await expect(mia.getByRole('status')).toHaveText('Link copied');
  expect(posts).toEqual([`POST link ${golden.invites[0].id}`]);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(linkGolden.url);
});

test('people: Cancel on an invite removes the row', async ({ mount, page }) => {
  const { posts } = await serve(page, true);
  const component = await mount(<PeopleSectionStory />);
  await open(component);

  const mia = component.getByRole('row', { name: /mia.chen@acme.example/ });
  await mia.getByRole('button', { name: 'Cancel' }).click();

  await expect(component.getByRole('row', { name: /mia.chen@acme.example/ })).toHaveCount(0);
  expect(posts).toEqual([`DELETE invite ${golden.invites[0].id}`]);
});

test('people: Invite people opens the invite dialog', async ({ mount, page }) => {
  await serve(page, true);
  const component = await mount(<PeopleSectionStory />);
  await open(component);

  const button = component.getByRole('button', { name: /Invite people/ });
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('people: hidden for non-admins', async ({ mount, page }) => {
  await serve(page, false);
  const component = await mount(<PeopleSectionStory />);

  await expect(component.getByRole('tab', { name: 'Phones' })).toBeVisible();
  await expect(component.getByRole('tab', { name: 'People' })).toHaveCount(0);
});

// A person who signed up in another tab or on another device.
const newcomer = {
  id: 'd4e6f8a0-2b3c-4d5e-8f60-9a1b3c5d7e92',
  name: 'Robin Okafor',
  email: 'robin@example.com',
  photoUrl: null,
  role: 'member',
  status: 'waiting',
  recordings: 0,
  joinedLabel: '5 Dec 2026, 11:52',
  isYou: false,
};

test('PeopleSection_WhenPeopleChangedArrives_ShouldShowTheNewPerson', async ({ mount, page }) => {
  const { rows } = await serve(page, true);
  const component = await mount(<PeopleSectionStory />);
  await component.getByRole('tab', { name: 'People' }).click();
  await expect(component.getByRole('row', { name: /Alex Chen/ })).toBeVisible();

  rows.push(newcomer);
  await pushLive(page, { type: 'peopleChanged' });

  await expect(component.getByRole('row', { name: /Robin Okafor/ })).toContainText('Waiting');
});

test('PeopleSection_WhenConnectionComesBack_ShouldReRead', async ({ mount, page }) => {
  const { rows } = await serve(page, true);
  const component = await mount(<PeopleSectionStory />);
  await component.getByRole('tab', { name: 'People' }).click();
  await expect(component.getByRole('row', { name: /Alex Chen/ })).toBeVisible();

  await dropLive(page);
  rows.push(newcomer);
  await goLive(page);

  await expect(component.getByRole('row', { name: /Robin Okafor/ })).toContainText('Waiting');
});

test('people: tab badge counts pending people and clears after approving them', async ({
  mount,
  page,
}) => {
  await serve(page, true);
  const component = await mount(<PeopleSectionStory />);
  const pending = people.people.filter((r) => r.status === 'waiting').length;
  const badge = component.getByTestId('people-pending-badge');

  await expect(badge).toHaveText(`${pending} pending`);
  await expect(component.getByRole('tab', { name: `People ${pending} pending` })).toBeVisible();
  await component.getByRole('tab', { name: /People/ }).click();
  await component
    .getByRole('row', { name: /Alex Chen/ })
    .getByRole('button', { name: 'Approve' })
    .click();

  await expect(component.getByRole('row', { name: /Alex Chen/ })).toContainText('Active');
  await expect(badge).toHaveCount(0);
});

test('people: badge is there on first load, before any approve or reject', async ({
  mount,
  page,
}) => {
  await serve(page, true);
  const component = await mount(<PeopleSectionStory />);
  await component.getByRole('tab', { name: /People/ }).click();

  await expect(component.getByRole('row', { name: /Alex Chen/ })).toContainText('Waiting');
  await expect(component.getByTestId('people-pending-badge')).toBeVisible();
});

for (const scheme of ['light', 'dark'] as const) {
  test(`people: W8 panel ${scheme}`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await serve(page, true);
    const component = await mount(<PeopleSectionStory />);
    await open(component);
    await expect(component.getByRole('row', { name: /mia.chen@acme.example/ })).toBeVisible();
    // The native role selects' value text is rasterised with run-to-run subpixel/antialiasing
    // differences in the CI image (SCR-878): rows are the same, only glyph edges move. Mask the
    // selects; the row, role cell width and everything else is still compared.
    await expect(component.locator('section')).toHaveScreenshot(`people-w8-${scheme}.png`, {
      mask: [component.locator('select')],
      maskColor: '#ff00ff',
    });
  });
}

test('people hides invite in proxy mode', async ({ mount, page }) => {
  await serve(page, true);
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
  const component = await mount(<PeopleSectionStory />);

  await component.getByRole('tab', { name: 'People' }).click();

  await expect(component.getByRole('row', { name: /Alex Chen/ })).toBeVisible();
  await expect(component.getByRole('button', { name: /Invite people/ })).toHaveCount(0);
});
