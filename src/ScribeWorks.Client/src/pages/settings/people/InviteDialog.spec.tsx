import { expect, test } from '@playwright/experimental-ct-react';

type Page = { evaluate: (fn: () => unknown) => Promise<unknown> };
import { InviteDialogStory } from './InviteDialogStory';

const links = {
  links: [
    {
      inviteId: 'i1',
      email: 'mia.chen@acme.example',
      url: 'https://scribe.acme.example/invite/k3H9qTabc',
      expiresLabel: '12 Dec',
    },
    {
      inviteId: 'i2',
      email: 'dan.okafor@acme.example',
      url: 'https://scribe.acme.example/invite/8xPw2Labc',
      expiresLabel: '12 Dec',
    },
  ],
  skipped: [],
};

async function captureClipboard(page: Page) {
  await page.evaluate(() => {
    (window as unknown as { copied: string[] }).copied = [];
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (t: string) =>
          void (window as unknown as { copied: string[] }).copied.push(t),
      },
    });
  });
}
const copied = async (page: Page) =>
  (await page.evaluate(() => (window as unknown as { copied: string[] }).copied)) as string[];

test('invite: two emails make two links, the body carries emails and role', async ({
  mount,
  page,
}) => {
  let body: unknown;
  await page.route('**/api/admin/invites', (route) => {
    body = route.request().postDataJSON();
    return route.fulfill({ json: links });
  });
  const component = await mount(<InviteDialogStory />);
  await captureClipboard(page);
  await component.getByRole('button', { name: 'Invite people' }).click();
  const dialog = page.getByRole('dialog', { name: 'Invite people' });
  await expect(dialog).toHaveAttribute('aria-modal', 'true');
  await expect(dialog.getByLabel('Add another email')).toBeFocused();

  await dialog.getByLabel('Add another email').fill('mia.chen@acme.example');
  await dialog.getByLabel('Add another email').press('Enter');
  await dialog.getByLabel('Add another email').fill('dan.okafor@acme.example');
  await dialog.getByLabel('Role').selectOption('admin');
  await dialog.getByRole('button', { name: 'Create links' }).click();

  await expect(
    dialog.getByText('mia.chen · https://scribe.acme.example/invite/k3H9qTabc'),
  ).toBeVisible();
  await expect(
    dialog.getByText('dan.okafor · https://scribe.acme.example/invite/8xPw2Labc'),
  ).toBeVisible();
  expect(body).toEqual({
    emails: ['mia.chen@acme.example', 'dan.okafor@acme.example'],
    role: 'admin',
  });
  // The focused button went away; focus fell back into the dialog.
  await expect(dialog).toBeFocused();
  await expect(dialog).toHaveScreenshot('invite-links-light.png');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(dialog).toHaveScreenshot('invite-links-dark.png');
  await page.emulateMedia({ colorScheme: 'light' });

  await dialog.getByRole('button', { name: 'Copy all' }).click();
  expect(await copied(page)).toEqual([
    'mia.chen@acme.example: https://scribe.acme.example/invite/k3H9qTabc\ndan.okafor@acme.example: https://scribe.acme.example/invite/8xPw2Labc',
  ]);
  await dialog.getByRole('button', { name: 'Copy link for mia.chen@acme.example' }).click();
  expect((await copied(page))[1]).toBe('https://scribe.acme.example/invite/k3H9qTabc');

  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toBeHidden();
  await expect(component.getByTestId('created')).toHaveText('1');
  await expect(component.getByRole('button', { name: 'Invite people' })).toBeFocused();
});

test('invite: pasting lines splits them and a skipped email says why', async ({ mount, page }) => {
  let body: unknown;
  await page.route('**/api/admin/invites', (route) => {
    body = route.request().postDataJSON();
    return route.fulfill({
      json: {
        links: [links.links[0]],
        skipped: [
          { email: 'sam@acme.example', reason: 'already_member' },
          { email: 'nope', reason: 'invalid_email' },
        ],
      },
    });
  });
  const component = await mount(<InviteDialogStory />);
  await component.getByRole('button', { name: 'Invite people' }).click();
  const input = page.getByLabel('Add another email');
  await input.evaluate((el) => {
    const data = new DataTransfer();
    data.setData('text', 'mia.chen@acme.example\nsam@acme.example\nnope');
    el.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    );
  });
  await page.getByRole('button', { name: 'Create links' }).click();
  await expect(page.getByText('sam@acme.example is already a member')).toBeVisible();
  await expect(page.getByText("nope isn't an email address")).toBeVisible();
  expect(body).toEqual({
    emails: ['mia.chen@acme.example', 'sam@acme.example', 'nope'],
    role: 'member',
  });
});

test('invite: 400 no_emails shows words, not the code, and keeps the form', async ({
  mount,
  page,
}) => {
  await page.route('**/api/admin/invites', (route) =>
    route.fulfill({ status: 400, json: { error: 'no_emails' } }),
  );
  const component = await mount(<InviteDialogStory />);
  await component.getByRole('button', { name: 'Invite people' }).click();
  await page.getByLabel('Add another email').fill('mia.chen@acme.example');
  await page.getByRole('button', { name: 'Create links' }).click();
  await expect(page.getByRole('alert')).toHaveText('Add at least one email address.');
  await expect(page.getByRole('button', { name: 'Create links' })).toBeEnabled();
});

test('invite: 400 too_many_emails shows words, and 51 addresses never leave the browser', async ({
  mount,
  page,
}) => {
  let calls = 0;
  await page.route('**/api/admin/invites', (route) => {
    calls++;
    return route.fulfill({ status: 400, json: { error: 'too_many_emails' } });
  });
  const component = await mount(<InviteDialogStory />);
  await component.getByRole('button', { name: 'Invite people' }).click();
  await page.getByLabel('Add another email').fill('a@acme.example');
  await page.getByRole('button', { name: 'Create links' }).click();
  await expect(page.getByRole('alert')).toHaveText('Invite up to 50 people at a time.');
  expect(calls).toBe(1);
  const many = Array.from({ length: 51 }, (_, n) => `p${n}@acme.example`).join('\n');
  await page.getByLabel('Add another email').evaluate((el, text) => {
    const data = new DataTransfer();
    data.setData('text', text);
    el.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    );
  }, many);
  await page.getByRole('button', { name: 'Create links' }).click();
  await expect(page.getByRole('alert')).toHaveText('Invite up to 50 people at a time.');
  expect(calls).toBe(1);
});

test('invite: closing and reopening shows an empty form', async ({ mount, page }) => {
  await page.route('**/api/admin/invites', (route) => route.fulfill({ json: links }));
  const component = await mount(<InviteDialogStory />);
  await component.getByRole('button', { name: 'Invite people' }).click();
  await page.getByLabel('Add another email').fill('mia.chen@acme.example');
  await page.getByRole('button', { name: 'Create links' }).click();
  await expect(
    page.getByText('mia.chen · https://scribe.acme.example/invite/k3H9qTabc'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await component.getByRole('button', { name: 'Invite people' }).click();
  await expect(page.getByText('Links to send')).toBeHidden();
  await expect(page.getByText('mia.chen@acme.example')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Create links' })).toBeEnabled();
  await expect(page.getByLabel('Role')).toBeEnabled();
});

test('invite: a reply that lands after closing never fills a reopened dialog', async ({
  mount,
  page,
}) => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/admin/invites', async (route) => {
    await gate;
    await route.fulfill({ json: links });
  });
  const component = await mount(<InviteDialogStory />);
  await component.getByRole('button', { name: 'Invite people' }).click();
  await page.getByLabel('Add another email').fill('mia.chen@acme.example');
  await page.getByRole('button', { name: 'Create links' }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  await component.getByRole('button', { name: 'Invite people' }).click();
  release();
  await page.waitForTimeout(300);
  await expect(page.getByText('Links to send')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Create links' })).toBeEnabled();
  await expect(component.getByTestId('created')).toHaveText('0');
});

test('invite: Done after every email was skipped does not call onCreated', async ({
  mount,
  page,
}) => {
  await page.route('**/api/admin/invites', (route) =>
    route.fulfill({
      json: { links: [], skipped: [{ email: 'sam@acme.example', reason: 'already_member' }] },
    }),
  );
  const component = await mount(<InviteDialogStory />);
  await component.getByRole('button', { name: 'Invite people' }).click();
  await page.getByLabel('Add another email').fill('sam@acme.example');
  await page.getByRole('button', { name: 'Create links' }).click();
  await expect(page.getByText('sam@acme.example is already a member')).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(component.getByTestId('created')).toHaveText('0');
});

test('invite: a refused clipboard write says so, politely', async ({ mount, page }) => {
  await page.route('**/api/admin/invites', (route) => route.fulfill({ json: links }));
  const component = await mount(<InviteDialogStory />);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: () => Promise.reject(new Error('denied')) },
    });
  });
  await component.getByRole('button', { name: 'Invite people' }).click();
  await page.getByLabel('Add another email').fill('mia.chen@acme.example');
  await page.getByRole('button', { name: 'Create links' }).click();
  await page.getByRole('button', { name: 'Copy all' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Copy failed' })).toHaveCount(1);
});

test('invite: Shift+Tab from the first control wraps to the last', async ({ mount, page }) => {
  const component = await mount(<InviteDialogStory />);
  await component.getByRole('button', { name: 'Invite people' }).click();
  await page.getByRole('button', { name: 'Close' }).focus();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('button', { name: 'Create links' })).toBeFocused();
});

test('invite: Escape closes and Tab stays inside', async ({ mount, page }) => {
  const component = await mount(<InviteDialogStory />);
  await component.getByRole('button', { name: 'Invite people' }).click();
  const dialog = page.getByRole('dialog');
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(component.getByRole('button', { name: 'Invite people' })).toBeFocused();
});
