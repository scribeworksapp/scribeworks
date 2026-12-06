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
