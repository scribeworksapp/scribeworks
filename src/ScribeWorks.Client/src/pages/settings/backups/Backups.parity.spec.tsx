import { expect, test } from '@playwright/experimental-ct-react';
import type { MountResult } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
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
