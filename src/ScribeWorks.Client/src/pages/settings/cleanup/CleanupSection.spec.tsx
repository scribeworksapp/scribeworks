import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { CleanupSectionStory } from './CleanupSectionStory';

const admin = 'cleanup-settings/admin.json';
const member = 'cleanup-settings/member.json';
const notSetUp = 'cleanup-settings/not-set-up.json';
const get = 'GET /api/settings/cleanup';
const put = 'PUT /api/settings/cleanup';

const calls = (page: Page) => page.evaluate(() => (window as unknown as { calls: string[] }).calls);

test('turning off clean-up saves autoCleanUp false', async ({ mount, page }) => {
  const component = await mount(<CleanupSectionStory routes={{ [get]: admin, [put]: admin }} />);

  // click, not uncheck: the PUT answers with the unchanged golden, which the section shows once saved, so the switch
  // can be back on before uncheck looks at it. The request body is what this test is about.
  await component.getByRole('switch', { name: 'Clean up new recordings' }).click({ force: true });

  await expect(component.getByText('Saved', { exact: true })).toBeVisible();
  const sent = (await calls(page)).find((c) => c.startsWith('PUT /api/settings/cleanup '));
  expect(JSON.parse(sent!.slice('PUT /api/settings/cleanup '.length))).toEqual({
    autoCleanUp: false,
  });
});

test('picking Polished saves the default mode', async ({ mount, page }) => {
  const component = await mount(<CleanupSectionStory routes={{ [get]: admin, [put]: admin }} />);

  // click, not check: as above, the saved golden puts Light back.
  await component.getByRole('radio', { name: 'Polished' }).click();

  await expect(component.getByText('Saved', { exact: true })).toBeVisible();
  const sent = (await calls(page)).find((c) => c.startsWith('PUT /api/settings/cleanup '));
  expect(JSON.parse(sent!.slice('PUT /api/settings/cleanup '.length))).toEqual({
    defaultMode: 'polished',
  });
});

test('a failed save puts the control back and shows the error', async ({ mount }) => {
  const component = await mount(
    <CleanupSectionStory
      routes={{ [get]: admin, [put]: { status: 400, file: 'cleanup-settings/error-field.json' } }}
    />,
  );

  // click, not check: as above, the failed save can put Light back before check looks at it.
  await component.getByRole('radio', { name: 'Polished' }).click();

  await expect(component.getByRole('alert')).toHaveText('Choose Verbatim, Light or Polished.');
  await expect(component.getByRole('radio', { name: 'Light' })).toBeChecked();
});

test('member sees the model block read-only', async ({ mount }) => {
  const component = await mount(<CleanupSectionStory routes={{ [get]: member }} />);

  const block = component.getByTestId('cleanup-model');
  await expect(block).toContainText('qwen2.5:14b');
  await expect(block).toContainText('Home server');
  await expect(block).toContainText('Audio is never sent.');
  await expect(block).toContainText('An admin sets it in Settings › AI.');
  await expect(block).not.toContainText('AI model.');
  await expect(block.getByRole('link')).toHaveCount(0);
  await expect(block.getByRole('textbox')).toHaveCount(0);
});

test('not set up shows the admin link only to admins', async ({ mount }) => {
  const asAdmin = await mount(<CleanupSectionStory routes={{ [get]: notSetUp }} />);
  await expect(asAdmin.getByRole('link', { name: 'Settings › AI' })).toHaveAttribute(
    'href',
    '/settings/ai',
  );
  await asAdmin.unmount();

  const asMember = await mount(
    <CleanupSectionStory
      routes={{ [get]: '__fixtures__/cleanup-settings-not-set-up-member.json' }}
    />,
  );
  await expect(asMember.getByTestId('cleanup-model')).toContainText('An admin needs to add');
  await expect(asMember.getByRole('link')).toHaveCount(0);
});
