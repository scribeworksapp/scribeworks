import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { ShareDialogStory } from './ShareDialogStory';

type Person = Record<string, unknown>;
const person = (id: string, name: string): Person => ({
  userId: id,
  name,
  email: `${name.split(' ')[0].toLowerCase()}@acme.example`,
  photoUrl: null,
  level: 'view',
  addedLabel: 'added 4 Dec',
  openedLabel: null,
});
const hits = [person('u-priya', 'Priya Shah'), person('u-tom', 'Tom Reyes')];

// A tiny stateful server for the sharing endpoints. Each reply is the whole view, as C5 says.
async function serve(page: Page, opts: { publicLinksEnabled?: boolean; addStatus?: number } = {}) {
  const state = {
    linkScope: 'people',
    publicLinksEnabled: opts.publicLinksEnabled ?? false,
    url: 'https://scribe.acme.example/recordings/r1',
    people: [person('u-tom', 'Tom Reyes')],
  };
  const bodies: { method: string; path: string; body: unknown }[] = [];
  await page.route('**/api/me', (route) =>
    route.fulfill({
      json: {
        signedIn: true,
        name: 'Joel',
        email: 'joel@acme.example',
        photoUrl: null,
        state: 'approved',
        isAdmin: false,
      },
    }),
  );
  await page.route('**/api/people?*', (route) => route.fulfill({ json: { people: hits } }));
  await page.route('**/api/recordings/r1/sharing**', (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace('/api/recordings/r1/sharing', '');
    const body = req.postDataJSON();
    if (req.method() !== 'GET') bodies.push({ method: req.method(), path, body });
    if (req.method() === 'POST') {
      if (opts.addStatus)
        return route.fulfill({ status: opts.addStatus, json: { error: 'invalid_person' } });
      for (const id of body.userIds)
        state.people.push(person(id, id === 'u-priya' ? 'Priya Shah' : id));
    } else if (req.method() === 'DELETE' && path.startsWith('/people/')) {
      const id = decodeURIComponent(path.slice('/people/'.length));
      state.people = state.people.filter((p) => p.userId !== id);
    } else if (req.method() === 'PUT') {
      state.linkScope = body.scope;
    } else if (req.method() === 'DELETE') {
      state.people = [];
      state.linkScope = 'people';
    }
    return route.fulfill({ json: state });
  });
  return { bodies };
}

async function open(
  mount: (c: React.JSX.Element) => Promise<import('@playwright/experimental-ct-react').MountResult>,
  page: Page,
) {
  const component = await mount(<ShareDialogStory />);
  void component;
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Tom Reyes')).toBeVisible();
  return dialog;
}

test('share: adds a person found by typing, and only the others are offered', async ({
  mount,
  page,
}) => {
  const { bodies } = await serve(page);
  const dialog = await open(mount, page);

  await dialog.getByLabel('Find people').fill('pr');
  const list = dialog.getByRole('listbox');
  await expect(list.getByText('Priya Shah')).toBeVisible();
  await expect(list.getByText('Tom Reyes')).toHaveCount(0); // already added
  await dialog.getByLabel('Find people').press('Enter');

  await expect(dialog.getByRole('button', { name: 'Remove Priya Shah' })).toBeVisible();
  expect(bodies).toEqual([{ method: 'POST', path: '/people', body: { userIds: ['u-priya'] } }]);
});

test('share: removes a person', async ({ mount, page }) => {
  const { bodies } = await serve(page);
  const dialog = await open(mount, page);

  await dialog.getByRole('button', { name: 'Remove Tom Reyes' }).click();

  await expect(dialog.getByText('Tom Reyes')).toHaveCount(0);
  expect(bodies).toEqual([{ method: 'DELETE', path: '/people/u-tom', body: null }]);
});

test('share: changes the link scope to the server, with public shown off', async ({
  mount,
  page,
}) => {
  const { bodies } = await serve(page);
  const dialog = await open(mount, page);

  const publicOption = dialog.getByRole('radio', { name: /signed in or not/ });
  await expect(publicOption).toBeDisabled();
  await expect(dialog.getByText('Off on this server')).toBeVisible();

  await dialog.getByRole('radio', { name: /Anyone on this server/ }).click();
  await expect(dialog.getByRole('radio', { name: /Anyone on this server/ })).toBeChecked();
  expect(bodies).toEqual([{ method: 'PUT', path: '/link', body: { scope: 'server' } }]);
});

test('share: copies the link', async ({ mount, page }) => {
  await serve(page);
  const dialog = await open(mount, page);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: (t: string) => ((window as unknown as { copied: string }).copied = t) },
    });
  });

  await dialog.getByRole('button', { name: 'Copy link' }).click();

  await expect(dialog.getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { copied: string }).copied)).toBe(
    'https://scribe.acme.example/recordings/r1',
  );
});

test('share: stop sharing asks first, then empties the list', async ({ mount, page }) => {
  const { bodies } = await serve(page);
  const dialog = await open(mount, page);

  await dialog.getByRole('button', { name: 'Stop sharing' }).click();
  expect(bodies).toEqual([]);
  await dialog.getByRole('alertdialog').getByRole('button', { name: 'Stop sharing' }).click();

  await expect(dialog.getByText('Tom Reyes')).toHaveCount(0);
  expect(bodies).toEqual([{ method: 'DELETE', path: '', body: null }]);
});

test('share: a 400 invalid_person says that person cannot be added', async ({ mount, page }) => {
  await serve(page, { addStatus: 400 });
  const dialog = await open(mount, page);

  await dialog.getByLabel('Find people').fill('pr');
  await expect(dialog.getByRole('listbox')).toBeVisible();
  await dialog.getByLabel('Find people').press('Enter');

  await expect(dialog.getByRole('alert')).toHaveText("That person can't be added.");
});

for (const scheme of ['light', 'dark'] as const) {
  test(`share: screenshot of the open dialog, ${scheme}`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await serve(page);
    await open(mount, page);
    await expect(page).toHaveScreenshot(`share-dialog-${scheme}.png`);
  });
}
