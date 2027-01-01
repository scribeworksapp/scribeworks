import { expect, test } from '@playwright/experimental-ct-react';
import type { MountResult } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import type { StubRoute } from '../../../test-support/stubContract';
import { BackupsSectionStory } from './BackupsSectionStory';

// The width of the settings column, at the mock-up's scale. Baselines come from CI's Playwright image.
test.use({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 2 });

const admin = '/api/admin/backups';
const CARDS = ['status', 'coverage', 'history'];

async function shoot(component: MountResult, name: string, scheme: string) {
  for (const card of CARDS)
    await expect(component.getByTestId(`backups-${card}`)).toHaveScreenshot(
      `${name}-${card}-${scheme}.png`,
    );
}

const FRAMES = [
  { name: 'b1-healthy', file: 'backups/page.json' },
  { name: 'b3-failed', file: 'backups/page-s3-audio-failed.json' },
  { name: 'b4-running', file: 'backups/page-running.json' },
];

for (const scheme of ['light', 'dark'] as const) {
  const open = async (page: Page) => page.emulateMedia({ colorScheme: scheme });

  for (const { name, file } of FRAMES)
    test(`${name} (${scheme})`, async ({ mount, page }) => {
      await open(page);
      const component = await mount(<BackupsSectionStory routes={{ [`GET ${admin}`]: file }} />);
      await shoot(component, name, scheme);
    });

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test(`b1-healthy-390 (${scheme})`, async ({ mount, page }) => {
      await open(page);
      const component = await mount(<BackupsSectionStory />);
      await shoot(component, 'b1-healthy-390', scheme);
    });
  });
}

// The whole page as the mock-up draws it, at the width of its column, in the states of frames B1 to B5.
const put = (name: string) => `${name} ${admin}/settings`;
const typeBadTimes = async (component: MountResult) => {
  await component.getByRole('textbox', { name: 'Times (cron, UTC)' }).fill('*/10 * * * *');
  await expect(component.getByText('Runs must be at least 1 hour apart.')).toBeVisible();
};

const PAGES: {
  name: string;
  routes?: Record<string, StubRoute>;
  act?: (component: MountResult) => Promise<void>;
}[] = [
  {
    name: 'b1-healthy',
    act: async (component) => {
      await component.getByRole('button', { name: 'Test connection' }).click();
      await expect(component.getByText(/^Wrote, read and deleted/)).toBeVisible();
    },
  },
  { name: 'b2-not-set-up', routes: { [`GET ${admin}`]: 'backups/page-not-set-up.json' } },
  {
    name: 'b3-failed',
    routes: {
      [`GET ${admin}`]: 'backups/page-s3-audio-failed.json',
      [`POST ${admin}/test`]: 'backups/test-failed.json',
    },
    act: async (component) => {
      await component.getByRole('button', { name: 'Test connection' }).click();
      await expect(component.getByText(/^S3 write on bucket/)).toBeVisible();
      await component.getByRole('button', { name: 'Change passphrase' }).click();
      await component.getByRole('textbox', { name: 'New passphrase' }).fill('a longer passphrase');
      await component.getByRole('textbox', { name: 'Type it again' }).fill('a longer pass');
    },
  },
  {
    name: 'b4-running',
    routes: {
      [`GET ${admin}`]: 'backups/page-running.json',
      [`GET ${admin}/schedule-preview`]: 'backups/preview-refused.json',
      [put('PUT')]: { status: 400, file: 'backups/error-field.json' },
    },
    act: async (component) => {
      await component.getByRole('textbox', { name: 'Folder path' }).fill('/data/blobs/backups');
      await typeBadTimes(component);
      await component.getByRole('button', { name: 'Save' }).click();
      await expect(component.getByText(/^Choose a folder outside/)).toBeVisible();
    },
  },
  { name: 'b5-unreadable', routes: { [`GET ${admin}`]: 'backups/page-unreadable.json' } },
];

async function shootPage(
  page: Page,
  component: MountResult,
  name: string,
  act?: (component: MountResult) => Promise<void>,
) {
  await expect(component.getByTestId('backups-history')).toBeVisible();
  await act?.(component);
  // No focus ring or caret in the picture.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.mouse.move(0, 0);
  await expect(component).toHaveScreenshot(`${name}.png`, { animations: 'disabled' });
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe('the whole page', () => {
    test.use({ viewport: { width: 888, height: 900 } });

    for (const { name, routes, act } of PAGES)
      test(`${name} page (${scheme})`, async ({ mount, page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        const component = await mount(<BackupsSectionStory routes={routes} />);
        await shootPage(page, component, `${name}-page-${scheme}`, act);
      });
  });

  test.describe('the whole page on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test(`b1-healthy-390 page (${scheme})`, async ({ mount, page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      const component = await mount(<BackupsSectionStory />);
      await shootPage(page, component, `b1-healthy-390-page-${scheme}`, PAGES[0].act);
    });
  });
}
