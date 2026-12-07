import { expect, test } from '@playwright/experimental-ct-react';
import { CleanupPiecesStory } from './CleanupPiecesStory';
import { golden } from './golden';
import { cleanupTestIds } from './testIds';

test('shows the counts from the golden', async ({ mount }) => {
  const ready = golden('ready');
  const c = await mount(<CleanupPiecesStory part="card" cleanup={ready} />);
  const card = ready.card!;
  for (const value of [
    card.modeLabel,
    card.cleanedLabel,
    card.modelLabel,
    card.changesLabel,
    card.vocabularyLabel,
    card.keptRawLabel,
  ])
    await expect(c.getByText(value, { exact: true })).toBeVisible();
  for (const name of ['Mode', 'Cleaned', 'AI model', 'Changes', 'Vocabulary', 'Kept raw'])
    await expect(c.getByText(name, { exact: true })).toBeVisible();
});

test('Clean up again posts with no body', async ({ mount, page }) => {
  const bodies: (string | null)[] = [];
  await page.route('**/api/recordings/rec-1/cleanup', (r) => {
    bodies.push(r.request().postData());
    return r.fulfill({ status: 202, json: golden('queued') });
  });
  const c = await mount(<CleanupPiecesStory part="card" cleanup={golden('ready')} />);
  await c.getByRole('button', { name: 'Clean up again' }).click();
  await expect.poll(() => bodies.length).toBe(1);
  expect(bodies[0] === null || bodies[0] === '{}').toBe(true);
});

test('hides when not set up and offers Clean up when off', async ({ mount }) => {
  const hidden = await mount(<CleanupPiecesStory part="card" cleanup={golden('not-set-up')} />);
  await expect(hidden.getByTestId(cleanupTestIds.card)).toHaveCount(0);
  await hidden.unmount();
  const off = await mount(<CleanupPiecesStory part="card" cleanup={golden('off')} />);
  await expect(off.getByRole('button', { name: 'Clean up', exact: true })).toBeVisible();
});

test('CleanupCard_WhenViewerAndNothingCleanedUp_ShouldRenderNoCard', async ({ mount }) => {
  const c = await mount(<CleanupPiecesStory part="card" cleanup={golden('off')} canRun={false} />);
  await expect(c.getByTestId(cleanupTestIds.card)).toHaveCount(0);
  await c.unmount();
  const ready = await mount(
    <CleanupPiecesStory part="card" cleanup={golden('ready')} canRun={false} />,
  );
  await expect(ready.getByTestId(cleanupTestIds.card)).toBeVisible();
  await expect(ready.getByRole('button', { name: 'Clean up again' })).toHaveCount(0);
});
