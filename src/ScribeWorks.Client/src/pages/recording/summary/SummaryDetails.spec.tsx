import { expect, test } from '@playwright/experimental-ct-react';
import { readFileSync } from 'node:fs';
import type { SummaryCard } from '../../../api/summaryTypes';
import { SummaryDetails } from './SummaryDetails';
import { summaryTestIds } from './testIds';

const load = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../../../../../contracts/summaries/${name}.json`, import.meta.url),
      'utf8',
    ),
  ) as SummaryCard;

test('details: shows template, detected, runner-up, sample, model, sent to, parts, versions', async ({
  mount,
}) => {
  const card = load('summary-card-ready');
  const d = card.details!;
  const component = await mount(<SummaryDetails card={card} />);
  for (const label of [
    'Template',
    'Detected',
    'Runner-up',
    'Sample read',
    'Model',
    'Sent to',
    'Parts',
    'Versions',
  ])
    await expect(component.getByText(label, { exact: true })).toBeVisible();
  for (const value of [
    d.template,
    d.detected!,
    d.runnerUp!,
    d.sampleRead!,
    d.model,
    d.sentTo,
    d.parts,
  ])
    await expect(component.getByText(value, { exact: true })).toBeVisible();
});

test('details: hidden lines when there is no Detect', async ({ mount }) => {
  const card = load('summary-card-ready-fixed');
  const component = await mount(<SummaryDetails card={card} />);
  await expect(component.getByText('Template', { exact: true })).toBeVisible();
  for (const label of ['Detected', 'Runner-up', 'Sample read'])
    await expect(component.getByText(label, { exact: true })).toHaveCount(0);
});

test('details: shows the state words while running and nothing for none', async ({ mount }) => {
  const running = load('summary-card-running');
  const component = await mount(<SummaryDetails card={running} />);
  await expect(component.getByText(running.stateLabel)).toBeVisible();
  await component.unmount();
  const none = await mount(<SummaryDetails card={load('summary-card-none')} />);
  await expect(none).toHaveAttribute('data-testid', summaryTestIds.details);
  await expect(none).toBeEmpty();
});

test('details: History link sits beside the version count', async ({ mount }) => {
  const card = load('summary-card-ready');
  const component = await mount(<SummaryDetails card={card} />);
  await expect(component.getByRole('link', { name: 'History' })).toHaveAttribute(
    'href',
    '#summary-history',
  );
  await component.unmount();
  const none = await mount(<SummaryDetails card={load('summary-card-running')} />);
  await expect(none.getByRole('link', { name: 'History' })).toHaveCount(0);
});
