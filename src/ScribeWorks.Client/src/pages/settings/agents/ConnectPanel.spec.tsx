import { expect, test } from '@playwright/experimental-ct-react';
import { ConnectPanelStory, type ConnectStoryWindow } from './ConnectPanelStory';

const URL = 'https://scribe.example.com/mcp';
const member = { canSwitch: false };
const admin = {};
const off = { enabled: false };
const EMPTY = 'agents/agents-page-empty.json';

test('connect: shows the address and copies it', async ({ mount, page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const component = await mount(<ConnectPanelStory patch={member} />);

  await expect(component.getByLabel('MCP server address', { exact: true })).toHaveText(URL);
  await component.getByRole('button', { name: 'Copy MCP server address' }).click();

  await expect(component.getByRole('button', { name: 'Copy MCP server address' })).toHaveText(
    'Copied',
  );
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(URL);
});

test('connect: switches between the four tabs, each with the address in it', async ({ mount }) => {
  const component = await mount(<ConnectPanelStory patch={member} />);
  const panel = component.getByRole('tabpanel');

  await expect(component.getByRole('tab')).toHaveText([
    'Claude',
    'Cursor',
    'ChatGPT',
    'Other clients',
  ]);
  await expect(component.getByRole('tab', { name: 'Claude' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(panel).toContainText(`claude mcp add --transport http scribeworks ${URL}`);

  await component.getByRole('tab', { name: 'Cursor' }).click();
  await expect(panel).toContainText(`"url": "${URL}"`);
  const config = Buffer.from(
    new globalThis.URL(
      (await panel.getByRole('link', { name: 'Add to Cursor' }).getAttribute('href'))!.replace(
        'cursor://',
        'http://',
      ),
    ).searchParams.get('config')!,
    'base64',
  ).toString();
  expect(JSON.parse(config)).toEqual({ url: URL });

  await component.getByRole('tab', { name: 'ChatGPT' }).click();
  await expect(panel).toContainText('Settings › Apps and connectors');
  await expect(panel).toContainText('paste the address above');

  await component.getByRole('tab', { name: 'Other clients' }).click();
  await expect(panel).toContainText(`"url": "${URL}"`);
  await expect(panel).toContainText('"type": "http"');
  await expect(component.getByRole('tab', { name: 'Other clients' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('connect: setup text names Google, or the identity proxy behind one', async ({ mount }) => {
  const google = await mount(<ConnectPanelStory patch={member} />);
  const panel = google.getByRole('tabpanel');
  await expect(panel).toContainText('sign in with Google and press Allow');
  await google.getByRole('tab', { name: 'ChatGPT' }).click();
  await expect(panel).toContainText('Sign in with Google and press Allow');
  await google.unmount();

  const proxy = await mount(<ConnectPanelStory patch={member} proxy />);
  const proxied = proxy.getByRole('tabpanel');
  await expect(proxied).toContainText('sign in with Acme sign-in and press Allow');
  await expect(proxied).not.toContainText('Google');
  await proxy.getByRole('tab', { name: 'ChatGPT' }).click();
  await expect(proxied).toContainText('Sign in with Acme sign-in and press Allow');
  await expect(proxied).not.toContainText('Google');
});

for (const authOptions of ['failed', 'absent'] as const) {
  test(`connect: setup text doesn't guess a sign-in when the options are ${authOptions}`, async ({
    mount,
  }) => {
    const component = await mount(<ConnectPanelStory patch={member} authOptions={authOptions} />);
    const panel = component.getByRole('tabpanel');
    await expect(panel).toContainText('sign in and press Allow');
    await expect(panel).not.toContainText('Google');
    await component.getByRole('tab', { name: 'ChatGPT' }).click();
    await expect(panel).toContainText('Sign in and press Allow');
    await expect(panel).not.toContainText('Google');
  });
}

test('connect: Copy and Add to Cursor use the secondary button style', async ({ mount }) => {
  const component = await mount(<ConnectPanelStory patch={member} />);
  const copy = component.getByRole('button', { name: 'Copy MCP server address' });
  await expect(copy).toHaveClass(/btn-ghost/);
  await expect(copy).not.toHaveClass(/btn-signal/);
  await component.getByRole('tab', { name: 'Cursor' }).click();
  await expect(component.getByRole('link', { name: 'Add to Cursor' })).toHaveClass(/btn-ghost/);
});

test('connect: Connected agents is its own card', async ({ mount }) => {
  const component = await mount(<ConnectPanelStory patch={member} />);
  const card = component.getByRole('region', { name: /Connected agents/ });
  await expect(card).toHaveAttribute('data-testid', 'agents-summary');
  await expect(card).toContainText('Claude Today 10:41');
  await expect(component.getByRole('region', { name: 'Connect an agent' })).not.toContainText(
    'Claude Today 10:41',
  );
});

test('connect: summarises connected agents and links to Manage', async ({ mount }) => {
  const component = await mount(<ConnectPanelStory patch={member} />);
  const summary = component.getByTestId('agents-summary');

  await expect(summary).toContainText('Connected agents 2');
  await expect(summary).toContainText('Claude Today 10:41 · Cursor Not used yet');
  await expect(summary.getByRole('link', { name: 'Manage' })).toHaveAttribute('href', '#connected');
});

test('connect: says none connected yet', async ({ mount }) => {
  const component = await mount(<ConnectPanelStory golden={EMPTY} />);

  await expect(component.getByTestId('agents-summary')).toContainText('No agents connected yet.');
});

test('connect: an admin turns agent access off after confirming', async ({ mount, page }) => {
  const component = await mount(<ConnectPanelStory patch={admin} />);
  const calls = () => page.evaluate(() => (window as unknown as ConnectStoryWindow).calls);

  await component.getByRole('switch', { name: 'Agent access (MCP)' }).click();
  await expect(component.getByRole('dialog')).toContainText(
    "Agents can't connect or call tools until you turn this back on. Connections are kept.",
  );
  expect((await calls()).filter((c) => c.startsWith('PUT'))).toEqual([]);

  await component.getByRole('dialog').getByRole('button', { name: 'Turn off' }).click();

  await expect
    .poll(async () => (await calls()).filter((c) => c.startsWith('PUT')))
    .toEqual(['PUT /api/admin/agents {"enabled":false}']);
  await expect
    .poll(() => page.evaluate(() => (window as unknown as ConnectStoryWindow).changed))
    .toBe(1);
});

test('connect: an admin turns agent access back on without asking', async ({ mount, page }) => {
  const component = await mount(<ConnectPanelStory patch={off} />);

  await component.getByRole('switch', { name: 'Agent access (MCP)' }).click();

  await expect(component.getByRole('dialog')).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => (window as unknown as ConnectStoryWindow).calls))
    .toContain('PUT /api/admin/agents {"enabled":true}');
});

test("connect: a member doesn't see the switch", async ({ mount }) => {
  const component = await mount(<ConnectPanelStory patch={member} />);

  await expect(component.getByTestId('agents-summary')).toBeVisible();
  await expect(component.getByRole('switch')).toHaveCount(0);
});

test("connect: everyone sees the off notice when it's off", async ({ mount }) => {
  const component = await mount(<ConnectPanelStory patch={{ enabled: false, canSwitch: false }} />);

  await expect(component.getByTestId('agents-off')).toHaveText(
    'Agent access is off on this server. An admin turned it off. Your 2 connections are kept.',
  );
  await expect(component.getByRole('switch')).toHaveCount(0);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`parity: W6 connect an agent matches in ${scheme}`, async ({ mount, page }) => {
    await page.setViewportSize({ width: 900, height: 900 });
    await page.emulateMedia({ colorScheme: scheme });
    const component = await mount(<ConnectPanelStory patch={admin} />);
    await expect(component.getByTestId('agents-summary')).toBeVisible();
    await expect(component).toHaveScreenshot(`w6-connect-an-agent-${scheme}.png`);
  });

  test(`parity: S12 agent access off matches in ${scheme}`, async ({ mount, page }) => {
    await page.setViewportSize({ width: 900, height: 900 });
    await page.emulateMedia({ colorScheme: scheme });
    const component = await mount(<ConnectPanelStory patch={off} />);
    await expect(component.getByTestId('agents-off')).toBeVisible();
    await expect(component).toHaveScreenshot(`s12-agent-access-off-${scheme}.png`);
  });
}

test('connect: Copied is announced through a live region', async ({ mount, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const component = await mount(<ConnectPanelStory patch={member} />);
  const field = component.getByTestId('copy-field').first();

  await component.getByRole('button', { name: 'Copy MCP server address' }).click();

  await expect(field.getByRole('status')).toHaveText('Copied');
});

test('connect: arrow keys move between the tabs with a roving tabindex', async ({ mount }) => {
  const component = await mount(<ConnectPanelStory patch={member} />);
  const tabs = component.getByRole('tab');

  await expect(tabs.nth(0)).toHaveAttribute('tabindex', '0');
  await expect(tabs.nth(1)).toHaveAttribute('tabindex', '-1');

  await tabs.nth(0).focus();
  await tabs.nth(0).press('ArrowRight');
  await expect(tabs.nth(1)).toBeFocused();
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(tabs.nth(1)).toHaveAttribute('tabindex', '0');
  await expect(tabs.nth(0)).toHaveAttribute('tabindex', '-1');

  await tabs.nth(1).press('End');
  await expect(tabs.nth(3)).toBeFocused();
  await tabs.nth(3).press('ArrowRight');
  await expect(tabs.nth(0)).toBeFocused();
  await tabs.nth(0).press('ArrowLeft');
  await expect(tabs.nth(3)).toBeFocused();
});
