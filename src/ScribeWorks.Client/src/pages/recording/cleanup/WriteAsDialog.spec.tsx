import { expect, test } from '@playwright/experimental-ct-react';
import { STORY_RECORDING } from './storyRecording';
import { WriteAsDialogStory } from './WriteAsDialogStory';

const OTHER = '2f1c0c7e-5a3b-4a39-8c8e-0d7f4a9b1c01';

test('shows the affected count', async ({ mount }) => {
  const component = await mount(<WriteAsDialogStory isAdmin={false} />);

  await expect(component.getByLabel('Heard as')).toHaveValue('cube control');
  await expect(
    component.getByLabel('Also clean up 4 other recordings that say “cube control”'),
  ).toBeChecked();
  await expect(component.getByLabel('Clean up this recording again')).toBeChecked();
});

test('Save sends this and the other recordings when both are ticked', async ({ mount, page }) => {
  const component = await mount(<WriteAsDialogStory isAdmin={false} />);
  await expect(component.getByLabel(/^Also clean up 4/)).toBeVisible();

  await component.getByRole('textbox', { name: 'Write as' }).fill('kubectl');
  await component.getByRole('button', { name: 'Save' }).click();

  await expect(page.getByLabel('state')).toContainText('saved: kubectl added.');
  const calls = await page.evaluate(() => window.calls ?? []);
  const post = calls.find((c) => c.startsWith('POST /api/vocabulary '));
  expect(JSON.parse(post!.slice('POST /api/vocabulary '.length))).toMatchObject({
    list: 'mine',
    writeAs: 'kubectl',
    heardAs: ['cube control'],
    source: 'transcript',
    fromRecordingId: STORY_RECORDING,
    cleanUpRecordingIds: [STORY_RECORDING, OTHER],
  });
});

test('Server choice hidden for a member', async ({ mount }) => {
  const component = await mount(<WriteAsDialogStory isAdmin={false} />);
  await expect(component.getByLabel('Heard as')).toBeVisible();
  await expect(component.getByText('Server', { exact: true })).toHaveCount(0);
  await expect(component.getByLabel('My vocabulary')).toHaveCount(0);
});

test('Server choice shown for an admin', async ({ mount }) => {
  const component = await mount(<WriteAsDialogStory isAdmin />);
  await expect(component.getByLabel('My vocabulary')).toBeChecked();
  await expect(component.getByLabel('Server')).not.toBeChecked();
});

test('a blank write-as shows the field error', async ({ mount, page }) => {
  const component = await mount(
    <WriteAsDialogStory
      isAdmin={false}
      routes={{ 'POST /api/vocabulary': { status: 400, file: 'vocabulary/error-field.json' } }}
    />,
  );

  await component.getByRole('button', { name: 'Save' }).click();

  await expect(component.getByRole('alert')).toHaveText('Write the word the way it should appear.');
  await expect(page.getByLabel('state')).toHaveText('open');
});

test('a 403 keeps the dialog open with the error', async ({ mount, page }) => {
  const component = await mount(
    <WriteAsDialogStory
      isAdmin
      routes={{ 'POST /api/vocabulary': { status: 403, file: 'vocabulary/error-forbidden.json' } }}
    />,
  );

  await component.getByRole('textbox', { name: 'Write as' }).fill('kubectl');
  await component.getByRole('button', { name: 'Save' }).click();

  await expect(component.getByRole('alert')).toHaveText(
    "Only admins can change the server's vocabulary.",
  );
  await expect(page.getByLabel('state')).toHaveText('open');
  await expect(component.getByRole('button', { name: 'Save' })).toBeEnabled();
});
