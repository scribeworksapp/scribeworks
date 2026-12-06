import { expect, test } from '@playwright/experimental-ct-react';
import { ConnectedAgentsPanelStory, type ConnectedStoryWindow } from './ConnectedAgentsPanelStory';

const CLAUDE = '7c1e9a52-3b84-4d6f-a0e1-52f8c4b97d13';
const CURSOR = 'e4a86b10-9d27-4c35-8f1a-0b6d3e72c948';

test('lists each agent with what it can do', async ({ mount }) => {
  const component = await mount(<ConnectedAgentsPanelStory />);

  const rows = component.getByTestId('agent');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Claude');
  await expect(rows.nth(0)).toContainText('claude.ai');
  await expect(rows.nth(0)).toContainText('Tue 2 Dec');
  await expect(rows.nth(0).getByTestId('agent-last-used')).toHaveText('Today 10:41');
  await expect(rows.nth(0).getByTestId('agent-can')).toHaveText('Read · Rename');
  await expect(rows.nth(1).getByTestId('agent-can')).toHaveText('Read');
});

test('shows sign-in expired', async ({ mount }) => {
  const component = await mount(<ConnectedAgentsPanelStory />);

  await expect(component.getByTestId('agent').nth(1).getByTestId('agent-last-used')).toHaveText(
    'Sign-in expired',
  );
});

test('links each row to its activity', async ({ mount }) => {
  const component = await mount(<ConnectedAgentsPanelStory />);

  const rows = component.getByTestId('agent');
  await expect(rows.nth(0).getByRole('link', { name: /Activity/ })).toHaveAttribute(
    'href',
    `/settings/agents/activity?agent=${CLAUDE}`,
  );
  await expect(rows.nth(1).getByRole('link', { name: /Activity/ })).toHaveAttribute(
    'href',
    `/settings/agents/activity?agent=${CURSOR}`,
  );
});

test('revokes after confirming', async ({ mount, page }) => {
  const component = await mount(<ConnectedAgentsPanelStory />);
  const calls = () => page.evaluate(() => (window as unknown as ConnectedStoryWindow).calls);

  await component.getByRole('button', { name: 'Revoke Claude', exact: true }).click();
  const confirm = component.getByTestId('agent-confirm');
  await expect(confirm).toContainText(
    'Revoke Claude? Its next call fails and it has to sign in again.',
  );
  expect((await calls()).filter((c) => c.startsWith('DELETE'))).toEqual([]);

  await confirm.getByRole('button', { name: 'Revoke Claude' }).click();

  await expect(component.getByTestId('agent')).toHaveCount(1);
  await expect(component.getByTestId('agent-confirm')).toHaveCount(0);
  expect((await calls()).filter((c) => c.startsWith('DELETE'))).toEqual([
    `DELETE /api/agents/${CLAUDE}`,
  ]);
});

test('revoking an agent that is already gone re-reads the list', async ({ mount, page }) => {
  const component = await mount(<ConnectedAgentsPanelStory />);
  await page.evaluate(() => {
    (window as unknown as ConnectedStoryWindow).revokeStatus = 404;
  });

  await component.getByRole('button', { name: 'Revoke Claude', exact: true }).click();
  await component
    .getByTestId('agent-confirm')
    .getByRole('button', { name: 'Revoke Claude' })
    .click();

  await expect(component.getByTestId('agent')).toHaveCount(1);
});

test('a failed revoke (500) shows an inline alert and keeps the row', async ({ mount, page }) => {
  const component = await mount(<ConnectedAgentsPanelStory />);
  await page.evaluate(() => {
    (window as unknown as ConnectedStoryWindow).revokeStatus = 500;
  });

  await component.getByRole('button', { name: 'Revoke Claude', exact: true }).click();
  await component
    .getByTestId('agent-confirm')
    .getByRole('button', { name: 'Revoke Claude' })
    .click();

  await expect(component.getByTestId('agents-error')).toHaveText(
    "Couldn't revoke Claude. Try again.",
  );
  await expect(component.getByTestId('agent')).toHaveCount(2);
});

test('cancel keeps the row', async ({ mount, page }) => {
  const component = await mount(<ConnectedAgentsPanelStory />);

  await component.getByRole('button', { name: 'Revoke Claude', exact: true }).click();
  await component.getByRole('button', { name: 'Cancel' }).click();

  await expect(component.getByTestId('agent-confirm')).toHaveCount(0);
  await expect(component.getByTestId('agent')).toHaveCount(2);
  const calls = await page.evaluate(() => (window as unknown as ConnectedStoryWindow).calls);
  expect(calls.filter((c) => c.startsWith('DELETE'))).toEqual([]);
});

test('says no agents when empty', async ({ mount }) => {
  const component = await mount(<ConnectedAgentsPanelStory empty />);

  await expect(component.getByTestId('agents-empty')).toHaveText('No agents are connected yet.');
  await expect(component.getByRole('table')).toHaveCount(0);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`connected agents ${scheme}`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const component = await mount(<ConnectedAgentsPanelStory />);
    await expect(component.getByTestId('agent')).toHaveCount(2);
    await expect(
      component.locator('section[aria-labelledby="connected-agents-title"]'),
    ).toHaveScreenshot(`connected-${scheme}.png`);
  });

  test(`connected agents confirmation ${scheme}`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const component = await mount(<ConnectedAgentsPanelStory />);
    await component.getByRole('button', { name: 'Revoke Claude', exact: true }).click();
    await expect(component.getByTestId('agent-confirm')).toBeVisible();
    await expect(
      component.locator('section[aria-labelledby="connected-agents-title"]'),
    ).toHaveScreenshot(`connected-confirm-${scheme}.png`);
  });
}
