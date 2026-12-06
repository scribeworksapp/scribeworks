import { expect, test } from '@playwright/experimental-ct-react';
import { CleanupPiecesStory } from './CleanupPiecesStory';
import { golden } from './golden';

const route = '**/api/recordings/rec-1/cleanup';

test('picking Polished posts mode polished', async ({ mount, page }) => {
  const bodies: unknown[] = [];
  await page.route(route, (r) => {
    bodies.push(r.request().postDataJSON());
    return r.fulfill({ status: 202, json: golden('queued') });
  });
  const c = await mount(<CleanupPiecesStory part="menu-header" cleanup={golden('ready')} />);
  await c.getByRole('button', { name: 'Light mode ▾' }).click();
  await expect(c.getByText('Light · your default')).toBeVisible();
  await expect(c.getByText(/Picking another mode cleans this recording up again/)).toBeVisible();
  await c.getByRole('menuitemradio', { name: /Polished/ }).click();
  await expect.poll(() => bodies).toEqual([{ mode: 'polished' }]);
});

test('the banner variant shows Clean up with the default mode', async ({ mount, page }) => {
  const bodies: unknown[] = [];
  await page.route(route, (r) => {
    bodies.push(r.request().postDataJSON());
    return r.fulfill({ status: 202, json: golden('queued') });
  });
  const c = await mount(<CleanupPiecesStory part="menu-banner" cleanup={golden('none')} />);
  await expect(c.getByText('Light', { exact: true })).toBeVisible();
  await c.getByRole('button', { name: 'Clean up', exact: true }).click();
  await expect.poll(() => bodies).toEqual([{ mode: 'light' }]);
});

test('a 409 shows the error', async ({ mount, page }) => {
  await page.route(route, (r) =>
    r.fulfill({
      status: 409,
      json: {
        error: "Clean-up isn't set up on this server. An admin can add an AI model in Settings.",
      },
    }),
  );
  const c = await mount(<CleanupPiecesStory part="menu-header" cleanup={golden('ready')} />);
  await c.getByRole('button', { name: 'Light mode ▾' }).click();
  await c.getByRole('menuitemradio', { name: /Verbatim/ }).click();
  await expect(page.getByRole('status')).toContainText("Clean-up isn't set up on this server");
  await c.getByRole('button', { name: 'Light mode ▾' }).click();
  await expect(c.getByRole('menu')).toBeVisible();
});
