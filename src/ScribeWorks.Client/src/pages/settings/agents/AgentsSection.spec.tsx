import { expect, test } from '@playwright/experimental-ct-react';
import { AgentsSection } from './AgentsSection';

const view = {
  mcpUrl: 'https://scribe.example.com/mcp',
  enabled: true,
  canSwitch: false,
  summaryLabel: null,
  agents: [],
};

test('agents section: loads the agents page once and mounts both panels', async ({
  mount,
  page,
}) => {
  let reads = 0;
  await page.route('**/api/agents', (route) => {
    reads++;
    return route.fulfill({ json: view });
  });

  const component = await mount(<AgentsSection />);

  await expect(component.getByTestId('connect-panel')).toBeVisible();
  await expect(component.getByTestId('connected-agents')).toBeVisible();
  await expect(component.getByTestId('connected-agents')).toHaveAttribute('id', 'connected');
  expect(reads).toBe(1);
});

test('agents section: scrolls to connected agents for #connected', async ({ mount, page }) => {
  await page.route('**/api/agents', (route) => route.fulfill({ json: view }));
  // Records which element was scrolled to, and when the data had loaded.
  await page.evaluate(() => {
    const scrolled: string[] = [];
    (window as unknown as { scrolled: string[] }).scrolled = scrolled;
    Element.prototype.scrollIntoView = function () {
      scrolled.push(this.getAttribute('data-testid') ?? '');
    };
  });

  const component = await mount(<AgentsSection />, {
    hooksConfig: { route: '/settings/agents#connected' },
  });

  await expect(component.getByTestId('connected-agents')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { scrolled: string[] }).scrolled))
    .toEqual(['connected-agents']);
});

test('agents section: does not scroll without the hash', async ({ mount, page }) => {
  await page.route('**/api/agents', (route) => route.fulfill({ json: view }));
  await page.evaluate(() => {
    const scrolled: string[] = [];
    (window as unknown as { scrolled: string[] }).scrolled = scrolled;
    Element.prototype.scrollIntoView = function () {
      scrolled.push(this.getAttribute('data-testid') ?? '');
    };
  });

  const component = await mount(<AgentsSection />);

  await expect(component.getByTestId('connected-agents')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { scrolled: string[] }).scrolled)).toEqual(
    [],
  );
});

test('agents section: a failed reload after a good load shows an error, not the stale view alone', async ({
  mount,
  page,
}) => {
  let reads = 0;
  await page.route('**/api/agents', (route) =>
    ++reads === 1
      ? route.fulfill({ json: { ...view, enabled: false, canSwitch: true } })
      : route.fulfill({ status: 500, json: {} }),
  );
  await page.route('**/api/admin/agents', (route) => route.fulfill({ json: view }));

  const component = await mount(<AgentsSection />);
  await expect(component.getByTestId('connect-panel')).toBeVisible();
  await expect(component.getByRole('alert')).toHaveCount(0);

  // Turning agent access on makes the page re-read, and that read fails.
  await component.getByRole('switch', { name: 'Agent access (MCP)' }).click();
  await expect(component.getByRole('alert')).toContainText("Couldn't refresh agents");
  await expect(component.getByTestId('connect-panel')).toBeVisible();
});

test('agent access switch: the confirm dialog takes focus and gives it back on cancel', async ({
  mount,
  page,
}) => {
  await page.route('**/api/agents', (route) =>
    route.fulfill({ json: { ...view, canSwitch: true } }),
  );
  const component = await mount(<AgentsSection />);
  const toggle = component.getByRole('switch', { name: 'Agent access (MCP)' });

  await toggle.click();
  await expect(component.getByRole('dialog').getByRole('button', { name: 'Cancel' })).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(component.getByRole('dialog')).toHaveCount(0);
  await expect(toggle).toBeFocused();
});
