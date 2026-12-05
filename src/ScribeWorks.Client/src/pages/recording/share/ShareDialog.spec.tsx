import { expect, test, type MountResult } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { ShareDialogStory } from './ShareDialogStory';

type Person = Record<string, unknown>;
const person = (id: string, name: string, openedLabel: string | null = null): Person => ({
  userId: id,
  name,
  email: `${name.split(' ')[0].toLowerCase()}@acme.example`,
  photoUrl: null,
  level: 'view',
  addedLabel: 'added 4 Dec',
  openedLabel,
});
const directory: Record<string, Person> = {
  'u-priya': person('u-priya', 'Priya Shah'),
  'u-tom': person('u-tom', 'Tom Reyes'),
  'u-dana': person('u-dana', 'Dana Wu'),
};
const URL_PEOPLE = 'https://scribe.acme.example/recordings/r1';

type Options = {
  publicLinksEnabled?: boolean;
  linkScope?: string;
  addStatus?: number;
  getStatus?: number;
  searchStatus?: number;
  searchDelayMs?: number;
  holdGet?: Promise<void>;
};

// A tiny stateful server for the sharing endpoints. Each reply is the whole view, as C5 says, and it
// deliberately differs from what a local merge would give, so a dialog that merged locally would fail.
async function serve(page: Page, opts: Options = {}) {
  const state = {
    linkScope: opts.linkScope ?? 'people',
    publicLinksEnabled: opts.publicLinksEnabled ?? false,
    url: URL_PEOPLE,
    people: [directory['u-tom']],
  };
  const bodies: { method: string; path: string; body: unknown }[] = [];
  const searches: string[] = [];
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
  await page.route('**/api/people?*', async (route) => {
    const q = new URL(route.request().url()).searchParams.get('q') ?? '';
    searches.push(q);
    if (opts.searchStatus)
      return route.fulfill({ status: opts.searchStatus, json: { error: 'x' } });
    if (q.startsWith('da')) {
      await new Promise((r) => setTimeout(r, opts.searchDelayMs ?? 0));
      return route.fulfill({ json: { people: [directory['u-dana']] } });
    }
    return route.fulfill({ json: { people: [directory['u-priya'], directory['u-tom']] } });
  });
  await page.route('**/api/recordings/r1/sharing**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace('/api/recordings/r1/sharing', '');
    const body = req.postDataJSON();
    if (req.method() === 'GET' && opts.holdGet) await opts.holdGet;
    if (req.method() === 'GET' && opts.getStatus)
      return route.fulfill({ status: opts.getStatus, json: { error: 'not_found' } });
    if (req.method() !== 'GET') bodies.push({ method: req.method(), path, body });
    if (req.method() === 'POST') {
      if (opts.addStatus)
        return route.fulfill({ status: opts.addStatus, json: { error: 'invalid_person' } });
      for (const id of body.userIds) state.people.push(directory[id]);
      // The server also reports someone who opened the link meanwhile.
      state.people.push(person('u-extra', 'Eve Park', 'opened it today'));
    } else if (req.method() === 'DELETE' && path.startsWith('/people/')) {
      const id = decodeURIComponent(path.slice('/people/'.length));
      state.people = state.people.filter((p) => p.userId !== id);
    } else if (req.method() === 'PUT') {
      state.linkScope = body.scope;
      state.url = `${URL_PEOPLE}?via=${body.scope}`;
    } else if (req.method() === 'DELETE') {
      state.people = [];
      state.linkScope = 'people';
    }
    return route.fulfill({ json: state });
  });
  return { bodies, searches };
}

async function open(
  mount: (c: React.JSX.Element) => Promise<MountResult>,
  page: Page,
  waitForPeople = true,
) {
  await mount(<ShareDialogStory />);
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  const dialog = page.getByRole('dialog');
  if (waitForPeople) await expect(dialog.getByText('Tom Reyes')).toBeVisible();
  return dialog;
}

test('share: adds a person found by typing; the dialog shows the view the server returned', async ({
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
  // Not asked for: the server's view also has Eve, who opened the link.
  await expect(dialog.getByText('opened it today')).toBeVisible();
  expect(bodies).toEqual([{ method: 'POST', path: '/people', body: { userIds: ['u-priya'] } }]);
});

test('share: the picker is a combobox that follows the highlighted option', async ({
  mount,
  page,
}) => {
  await serve(page);
  const dialog = await open(mount, page);
  const input = dialog.getByRole('combobox', { name: 'Find people' });
  await expect(input).toHaveAttribute('aria-expanded', 'false');

  await input.fill('pr');
  await expect(input).toHaveAttribute('aria-expanded', 'true');
  const option = dialog.getByRole('option', { name: /Priya Shah/ });
  await expect(option).toHaveAttribute('aria-selected', 'true');
  const listId = await input.getAttribute('aria-controls');
  expect(await dialog.getByRole('listbox').getAttribute('id')).toBe(listId);
  expect(await input.getAttribute('aria-activedescendant')).toBe(await option.getAttribute('id'));
});

test('share: sends q only after the debounce and from two characters, and never offers a stale list', async ({
  mount,
  page,
}) => {
  const { bodies, searches } = await serve(page, { searchDelayMs: 800 });
  const dialog = await open(mount, page);
  const input = dialog.getByLabel('Find people');

  await input.fill('p');
  await page.waitForTimeout(400);
  expect(searches).toEqual([]); // under two characters

  await input.fill('pr');
  await expect(dialog.getByRole('option', { name: /Priya Shah/ })).toBeVisible();
  expect(searches).toEqual(['pr']);

  // A new query: the old list goes at once and Enter can't add the old person while the new answer is awaited.
  await input.fill('da');
  await expect(dialog.getByRole('listbox')).toBeHidden();
  await input.press('Enter');
  expect(bodies).toEqual([]);
  await expect(dialog.getByRole('option', { name: /Dana Wu/ })).toBeVisible();
});

test('share: a failed search says so', async ({ mount, page }) => {
  await serve(page, { searchStatus: 500 });
  const dialog = await open(mount, page);

  await dialog.getByLabel('Find people').fill('pr');

  await expect(dialog.getByRole('alert')).toHaveText("Couldn't search for people.");
});

test('share: removes a person and shows the server view', async ({ mount, page }) => {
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

  await expect(dialog.getByRole('radio', { name: /signed in or not/ })).toBeDisabled();
  await expect(dialog.getByText('Off on this server')).toBeVisible();

  await dialog.getByRole('radio', { name: /Anyone on this server/ }).click();
  await expect(dialog.getByRole('radio', { name: /Anyone on this server/ })).toBeChecked();
  // The link shown is the one the server returned.
  await expect(dialog.getByRole('textbox', { name: 'Link' })).toHaveValue(
    `${URL_PEOPLE}?via=server`,
  );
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
    URL_PEOPLE,
  );
});

test('share: stop sharing asks first, then empties the list and resets the scope', async ({
  mount,
  page,
}) => {
  const { bodies } = await serve(page, { linkScope: 'server' });
  const dialog = await open(mount, page);
  await expect(dialog.getByRole('radio', { name: /Anyone on this server/ })).toBeChecked();

  await dialog.getByRole('button', { name: 'Stop sharing' }).click();
  expect(bodies).toEqual([]);
  const confirm = dialog.getByRole('alertdialog');
  await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await confirm.getByRole('button', { name: 'Stop sharing' }).click();

  await expect(dialog.getByText('Tom Reyes')).toHaveCount(0);
  await expect(dialog.getByRole('radio', { name: /Only people added/ })).toBeChecked();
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

test('share: when the view cannot be loaded the dialog says so and the picker stays off', async ({
  mount,
  page,
}) => {
  await serve(page, { getStatus: 404 });
  const dialog = await open(mount, page, false);

  await expect(dialog.getByRole('alert')).toHaveText("This recording can't be shared right now.");
  await expect(dialog.getByLabel('Find people')).toBeDisabled();
  await expect(dialog.getByText('not_found')).toHaveCount(0);
});

test('share: focus moves in, stays in, and returns to the Share button on Escape', async ({
  mount,
  page,
}) => {
  await serve(page);
  const dialog = await open(mount, page);
  const inside = () =>
    page.evaluate(() =>
      document.querySelector('[role="dialog"]')!.contains(document.activeElement),
    );
  expect(await inside()).toBe(true);

  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    expect(await inside()).toBe(true);
  }
  await page.keyboard.press('Shift+Tab');
  expect(await inside()).toBe(true);

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Share', exact: true })).toBeFocused();
});

test('share: while the view loads the picker is off, and it comes on when the view arrives', async ({
  mount,
  page,
}) => {
  let release = () => {};
  const holdGet = new Promise<void>((r) => (release = r));
  await serve(page, { holdGet });
  const dialog = await open(mount, page, false);

  await expect(dialog.getByLabel('Find people')).toBeDisabled();
  await expect(dialog.getByRole('radiogroup')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Stop sharing' })).toHaveCount(0);

  release();
  await expect(dialog.getByText('Tom Reyes')).toBeVisible();
  await expect(dialog.getByLabel('Find people')).toBeEnabled();
});

test('share: Shift+Tab from the first control wraps to the last', async ({ mount, page }) => {
  await serve(page);
  const dialog = await open(mount, page);

  await dialog.getByRole('button', { name: 'Close' }).focus();
  await page.keyboard.press('Shift+Tab');

  await expect(dialog.getByRole('button', { name: 'Done' })).toBeFocused();
});

test('share: removing a person keeps focus in the dialog and Escape still closes it', async ({
  mount,
  page,
}) => {
  await serve(page);
  const dialog = await open(mount, page);

  await dialog.getByRole('button', { name: 'Remove Tom Reyes' }).click();
  await expect(dialog.getByText('Tom Reyes')).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      document.querySelector('[role="dialog"]')!.contains(document.activeElement),
    ),
  ).toBe(true);

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Share', exact: true })).toBeFocused();
});

for (const scheme of ['light', 'dark'] as const) {
  test(`share: screenshot of the open dialog, ${scheme}`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await serve(page);
    await open(mount, page);
    await expect(page).toHaveScreenshot(`share-dialog-${scheme}.png`);
  });
}
