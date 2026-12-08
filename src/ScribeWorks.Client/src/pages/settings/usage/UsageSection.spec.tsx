import { expect, test } from '@playwright/experimental-ct-react';
import type { UsageView } from '../../../api/usageTypes';
import { aiGolden } from '../../../test-support/aiGolden';
import { UsageSection } from './UsageSection';

const admin = aiGolden<UsageView>('usage-admin');
const member = aiGolden<UsageView>('usage-member');

test('Admin_ShouldShowCardsBarsTaskAndPerson', async ({ mount, page }) => {
  await page.route('**/api/settings/usage?*', (r) => r.fulfill({ json: admin }));
  await page.route('**/api/settings/usage', (r) => r.fulfill({ json: admin }));
  await mount(<UsageSection />);
  await expect(page.getByTestId('usage-card')).toHaveCount(admin.cards.length);
  await expect(page.getByTestId('usage-card').first()).toContainText(admin.cards[0].value);
  for (const m of admin.months) {
    await expect(page.getByTestId(`usage-bar-${m.month}`)).toHaveAttribute(
      'style',
      new RegExp(`height: ${m.barPct}%`),
    );
    await expect(page.getByTestId(`usage-month-${m.month}`)).toHaveAttribute(
      'title',
      `${m.label}: ${m.costLabel}`,
    );
  }
  await expect(page.getByTestId('usage-by-task')).toContainText(admin.byTask[0].label);
  await expect(page.getByTestId('usage-by-person')).toContainText(admin.byPerson[0].name);
  await expect(page.getByText(admin.footnote)).toBeVisible();
});

test('Member_ShouldHideByPerson', async ({ mount, page }) => {
  await page.route('**/api/settings/usage**', (r) => r.fulfill({ json: member }));
  await mount(<UsageSection />);
  await expect(page.getByTestId('usage-by-task')).toBeVisible();
  await expect(page.getByTestId('usage-by-person')).toHaveCount(0);
});

test('Month_ShouldRefetch', async ({ mount, page }) => {
  const asked: string[] = [];
  await page.route('**/api/settings/usage**', (r) => {
    asked.push(new URL(r.request().url()).searchParams.get('month') ?? '');
    return r.fulfill({ json: admin });
  });
  await mount(<UsageSection />);
  await expect(page.getByTestId('usage-card')).toHaveCount(admin.cards.length);
  await page.getByTestId('usage-month-2026-11').click();
  await expect.poll(() => asked).toEqual(['', '2026-11']);
});

test('Export_ShouldLinkTheCsv', async ({ mount, page }) => {
  await page.route('**/api/settings/usage**', (r) => r.fulfill({ json: admin }));
  await mount(<UsageSection />);
  await expect(page.getByTestId('usage-export')).toHaveAttribute(
    'href',
    `/api/settings/usage.csv?month=${admin.month}`,
  );
});

test('Error_ShouldSaySo', async ({ mount, page }) => {
  await page.route('**/api/settings/usage**', (r) =>
    r.fulfill({ status: 500, json: { error: 'boom' } }),
  );
  await mount(<UsageSection />);
  await expect(page.getByTestId('usage-error')).toContainText("Couldn't load usage");
});
