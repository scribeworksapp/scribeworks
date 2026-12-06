import { expect, test } from '@playwright/experimental-ct-react';
import { readFileSync } from 'node:fs';
import type { ActivityPage as ActivityData } from '../../../api/agentsTypes';
import { ActivityPageStory } from './ActivityPageStory';

// Read at run time: the Docker frontend stage has no src/contracts for a static import.
const golden = JSON.parse(
  readFileSync(
    new URL('../../../../../contracts/agents/activity-page.json', import.meta.url),
    'utf8',
  ),
) as ActivityData;

const withRecording = golden.rows.find((r) => r.recordingUrl)!;

test('activity page: lists calls newest first with their results', async ({ mount }) => {
  const component = await mount(<ActivityPageStory />);

  const rows = component.getByTestId('activity-row');
  await expect(rows).toHaveCount(golden.rows.length);
  for (const [i, row] of golden.rows.entries()) {
    await expect(rows.nth(i)).toContainText(row.whenLabel);
    await expect(rows.nth(i)).toContainText(row.tool);
    await expect(rows.nth(i)).toContainText(row.resultLabel);
  }
  await expect(component.getByText('Kept for 30 days')).toBeVisible();
  await expect(component.getByRole('link', { name: 'Agents', exact: true })).toHaveAttribute(
    'href',
    '/settings/agents',
  );
});

test('activity page: filters by the agent in the URL', async ({ mount, page }) => {
  const cursor = golden.agents[1];
  const component = await mount(<ActivityPageStory />, {
    hooksConfig: { route: `/settings/agents/activity?agent=${cursor.id}` },
  });

  await expect(component.getByRole('button', { name: cursor.name })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect
    .poll(() => page.evaluate(() => window.calls!))
    .toContain(`GET /api/agents/activity?agent=${cursor.id}`);

  await component.getByRole('button', { name: 'All' }).click();
  await expect(component.getByRole('button', { name: 'All' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('activity page: loads more and appends', async ({ mount, page }) => {
  const component = await mount(<ActivityPageStory />);
  await expect(component.getByTestId('activity-row')).toHaveCount(golden.rows.length);

  await component.getByRole('button', { name: 'Load more' }).click();

  await expect(component.getByTestId('activity-row')).toHaveCount(golden.rows.length + 1);
  await expect
    .poll(() => page.evaluate(() => window.calls!))
    .toContain(`GET /api/agents/activity?before=${golden.nextCursor}`);
  // The second page is the last: no more to load.
  await expect(component.getByRole('button', { name: 'Load more' })).toHaveCount(0);
});

test('activity page: links a row to its recording', async ({ mount }) => {
  const component = await mount(<ActivityPageStory />);

  await expect(
    component.getByRole('link', { name: withRecording.onLabel }).first(),
  ).toHaveAttribute('href', withRecording.recordingUrl!);
  await expect(component.getByRole('link', { name: golden.rows[0].onLabel })).toHaveCount(0);
});

test('activity page: says no activity yet when empty', async ({ mount }) => {
  const component = await mount(<ActivityPageStory empty />);

  await expect(component.getByText('No activity yet.')).toBeVisible();
  await expect(component.getByRole('button', { name: 'Load more' })).toHaveCount(0);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`parity: W9 agent activity matches in ${scheme}`, async ({ mount, page }) => {
    await page.setViewportSize({ width: 1392, height: 900 });
    await page.emulateMedia({ colorScheme: scheme });
    const component = await mount(<ActivityPageStory />);
    await expect(component.getByTestId('activity-row').first()).toBeVisible();
    await expect(component).toHaveScreenshot(`w9-agent-activity-${scheme}.png`);
  });
}
