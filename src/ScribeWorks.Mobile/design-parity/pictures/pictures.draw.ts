import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { scenarios } from './index';

// Not a test: it draws every picture scene in light and dark (README.md). The whole screen, 412 x 892 at 2x, with the
// app's nav bar or tab bar where the scene has one. A sheet is mounted on the page body, so it is the whole page.
const out = path.resolve(__dirname, '../../../pictures-out/phone');
mkdirSync(out, { recursive: true });

for (const [name, scenario] of Object.entries(scenarios)) {
  for (const scheme of ['light', 'dark'] as const) {
    test(`${name} ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(`/?screen=${name}`);
      const phone = page.getByTestId('phone');
      await expect(phone).toHaveAttribute('data-ready', 'yes');
      const { sheet } = scenario;
      const file = `${out}/${name.replace(/^pic-/, '')}-${scheme}.png`;
      if (sheet) {
        await sheet.open?.(page);
        await expect(page.getByText(sheet.ready).first()).toBeVisible();
        await page.screenshot({ path: file, animations: 'disabled' });
      } else {
        await phone.screenshot({ path: file, animations: 'disabled' });
      }
    });
  }
}
