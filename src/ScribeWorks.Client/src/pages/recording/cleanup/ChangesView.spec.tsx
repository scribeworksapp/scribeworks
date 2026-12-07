import { expect, test } from '@playwright/experimental-ct-react';
import { ChangesViewStory } from './ChangesViewStory';

test('marks removed, added and vocabulary words with their own marks', async ({ mount }) => {
  const component = await mount(<ChangesViewStory />);

  const first = component.getByRole('listitem').filter({ hasText: '00:12' });
  const removed = first.locator('del');
  await expect(removed).toHaveCount(2);
  await expect(removed.first()).toHaveText('um');
  await expect(removed.first()).toHaveCSS('text-decoration-line', 'line-through');

  const vocab = first.locator('[data-kind="vocab"]');
  await expect(vocab.first()).toContainText('kubectl');
  await expect(vocab.first()).toContainText('VOCAB');
  await expect(vocab.first()).toContainText('heard “cube control”');

  const added = component.getByRole('list').last().locator('ins');
  await expect(added).toHaveText('looked');
  await expect(added).toHaveCSS('text-decoration-line', 'underline');
  await expect(component.getByText('00:19')).toBeVisible();
});

test('shows the legend', async ({ mount }) => {
  const component = await mount(<ChangesViewStory />);

  const legend = component.getByRole('list', { name: 'Legend' });
  await expect(legend).toContainText('Unchanged');
  await expect(legend).toContainText('Removed');
  await expect(legend).toContainText('Added or reworded');
  await expect(legend).toContainText('Fixed by your vocabulary');
});

test('a 404 says there are no changes yet', async ({ mount }) => {
  const component = await mount(
    <ChangesViewStory first={{ status: 404, file: 'cleanup/error-no-clean-text.json' }} />,
  );

  await expect(component).toContainText('There are no changes to show yet.');
  await expect(component.getByRole('button', { name: 'Retry' })).toHaveCount(0);
});

test('a 500 shows Retry, which fetches again', async ({ mount, page }) => {
  const component = await mount(
    <ChangesViewStory
      first={{ status: 500, file: 'cleanup/error-not-found.json' }}
      then="cleanup/changes.json"
    />,
  );

  await expect(component.getByRole('alert')).toBeVisible();
  await component.getByRole('button', { name: 'Retry' }).click();
  await expect(component.getByRole('list', { name: 'Legend' })).toBeVisible();
  const calls = await page.evaluate(() => window.calls);
  expect(calls?.filter((c) => c.endsWith('/cleanup/changes'))).toHaveLength(2);
});

test('shows the counts line and the punctuation note', async ({ mount }) => {
  const component = await mount(<ChangesViewStory />);

  await expect(component).toContainText('1,204 words removed · 63 rewrites');
  await expect(component).toContainText("Punctuation and casing changes aren't marked.");
});
