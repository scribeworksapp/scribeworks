import { expect, test } from '@playwright/experimental-ct-react';
import { CleanupBannerStory } from './CleanupBannerStory';

test('running: shows the progress text and no action', async ({ mount }) => {
  const c = await mount(<CleanupBannerStory file="cleanup-running.json" />);
  await expect(c).toContainText('Cleaning up · part 2 of 5');
  await expect(c).toContainText("Showing the raw text until it's done");
  await expect(c.getByRole('button')).toHaveCount(0);
});

test('failed: shows the reason and Retry posts with no body', async ({ mount, page }) => {
  const c = await mount(<CleanupBannerStory file="cleanup-failed.json" />);
  await expect(c).toContainText('Clean-up failed');
  await c.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.calls)).toHaveLength(1);
  const calls = await page.evaluate(() => window.calls);
  expect(calls?.[0]).toMatch(/^POST \/api\/recordings\/[^ ]+\/cleanup \{\}$/);
});

test('part failed: Retry part posts the part index', async ({ mount, page }) => {
  const c = await mount(<CleanupBannerStory file="cleanup-partial.json" />);
  await expect(c).toContainText('Cleaned 4 of 5 parts');
  await c.getByRole('button', { name: 'Retry part' }).click();
  await expect.poll(() => page.evaluate(() => window.calls)).toHaveLength(1);
  const calls = await page.evaluate(() => window.calls);
  expect(calls?.[0]).toContain('{"partIndex":4}');
});

test('vocabulary changed: Clean up again posts with no body', async ({ mount, page }) => {
  const c = await mount(<CleanupBannerStory file="cleanup-vocabulary-changed.json" />);
  await expect(c).toContainText('A new word could apply here');
  await c.getByRole('button', { name: 'Clean up again' }).click();
  await expect.poll(() => page.evaluate(() => window.calls)).toHaveLength(1);
  const calls = await page.evaluate(() => window.calls);
  expect(calls?.[0]).toMatch(/ \{\}$/);
});

test('kept raw: the link shows Changes', async ({ mount, page }) => {
  const c = await mount(<CleanupBannerStory file="cleanup-kept-raw.json" />);
  await expect(c).toContainText('3 lines kept as heard');
  await c.getByRole('button', { name: 'See them in Changes.' }).click();
  expect(await page.evaluate(() => window.shownChanges)).toBe(1);
});

test('off: shows the mode menu it was given', async ({ mount }) => {
  const c = await mount(<CleanupBannerStory file="cleanup-off.json" />);
  await expect(c).toContainText('Not cleaned up');
  await expect(c.getByRole('button', { name: 'Clean up · Light ▾' })).toBeVisible();
});

test('Set up an AI model is shown only to admins', async ({ mount }) => {
  const member = await mount(<CleanupBannerStory file="cleanup-not-set-up.json" />);
  await expect(member).toContainText("Clean-up isn't set up");
  await expect(member.getByRole('link')).toHaveCount(0);
  await member.unmount();

  const admin = await mount(<CleanupBannerStory file="cleanup-not-set-up.json" isAdmin />);
  await expect(admin.getByRole('link', { name: 'Set up an AI model' })).toHaveAttribute(
    'href',
    '/settings/summaries',
  );
});

test('a viewer sees the text without the action', async ({ mount }) => {
  const c = await mount(<CleanupBannerStory file="cleanup-failed.json" viewer />);
  await expect(c).toContainText('Clean-up failed');
  await expect(c.getByRole('button')).toHaveCount(0);
});

test('a 409 shows the error and re-enables the button', async ({ mount, page }) => {
  const c = await mount(
    <CleanupBannerStory
      file="cleanup-failed.json"
      post={{ status: 409, file: 'cleanup/error-not-set-up.json' }}
    />,
  );
  const retry = c.getByRole('button', { name: 'Retry', exact: true });
  await retry.click();
  await expect(
    page.getByRole('status').filter({ hasText: "isn't set up on this server" }),
  ).toBeVisible();
  await expect(retry).toBeEnabled();
});

test('failed: an admin sees the Settings › Summaries link, a member does not', async ({
  mount,
}) => {
  const member = await mount(<CleanupBannerStory file="cleanup-failed.json" />);
  await expect(member.getByRole('link')).toHaveCount(0);
  await member.unmount();

  const admin = await mount(<CleanupBannerStory file="cleanup-failed.json" isAdmin />);
  await expect(admin.getByRole('link', { name: 'Settings › Summaries' })).toHaveAttribute(
    'href',
    '/settings/summaries',
  );
  await expect(admin.getByRole('button', { name: 'Retry', exact: true })).toBeVisible();
});
