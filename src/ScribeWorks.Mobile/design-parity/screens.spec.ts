import { expect, test, type Page } from '@playwright/test';
import { countVisible } from './density';
import { scenarios } from './scenarios';
import { screenNames, webhookTitles } from './screenNames';

// Shots that come out two ways from one layout. r4's language chips sit in a scroll layer at a fraction of a pixel, and
// Chromium snaps their text up in some runs and down in others (584 to 594 pixels, about 1 run in 7).
const maxDiffPixels: Record<string, number> = { 'r4-a-longer-list-scale13': 700 };

// Phone screens rendered through react-native-web, with the C6 core fakes seeded from the mock-ups (decision D26).
// The frame is 412 x 892 dp at 2x (D14). A sheet is mounted on the page body, so a scenario with `sheet` is shot as the
// whole page, which is the phone's size.
async function shoot(
  page: Page,
  name: (typeof screenNames)[number],
  scheme: 'light' | 'dark',
  fontScale?: number,
) {
  await page.emulateMedia({ colorScheme: scheme });
  await page.goto(`/?screen=${name}${fontScale ? `&fontScale=${fontScale}` : ''}`);
  const phone = page.getByTestId('phone');
  await expect(phone).toHaveAttribute('data-ready', 'yes');
  const { sheet } = scenarios[name];
  const shot = fontScale ? `${name}-scale13` : name;
  const file = `${shot}-${scheme}.png`;
  if (sheet) {
    await sheet.open?.(page);
    await expect(page.getByText(sheet.ready).first()).toBeVisible();
    await expect(page).toHaveScreenshot(file);
  } else {
    await expect(phone).toHaveScreenshot(file, { maxDiffPixels: maxDiffPixels[shot] ?? 250 });
  }
}

test.describe('design parity', () => {
  test('screenNames are unique', () => {
    expect(new Set(screenNames).size).toBe(screenNames.length);
  });

  test('harness renders a screen with core fakes', async ({ page }) => {
    await page.goto('/?screen=p5-sources');

    await expect(page.getByTestId('screen-p5-sources')).toBeVisible();
    await expect(page.getByText('Phone microphone', { exact: true })).toBeVisible();
  });

  test("nav bar draws the screen's title", async ({ page }) => {
    await page.goto('/?screen=chrome-nav');

    const bar = page.getByTestId('nav-bar');
    await expect(bar.getByText('Voice profile', { exact: true })).toBeVisible();
    await expect(bar.getByText('Fallback title', { exact: true })).toHaveCount(0);
    expect((await bar.boundingBox())?.height).toBe(52);
  });

  test('a screen with an inline headerRight settles instead of looping', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/?screen=chrome-nav');

    await expect(page.getByTestId('nav-bar').getByTestId('probe-header-right')).toBeVisible();
    await page.waitForTimeout(500);
    expect(errors).toEqual([]);
  });

  test('tab-root nav bar titles at the screen size', async ({ page }) => {
    await page.goto('/?screen=chrome-tabs');

    const title = page.getByTestId('nav-bar').getByText('Settings', { exact: true });
    expect(await title.evaluate((e) => getComputedStyle(e).fontSize)).toBe('22px');
  });

  test('tab bar is 58 high', async ({ page }) => {
    await page.goto('/?screen=chrome-tabs');

    expect((await page.getByTestId('tab-bar').boundingBox())?.height).toBe(58);
    expect((await page.getByTestId('nav-bar').boundingBox())?.height).toBe(56);
    await expect(page.getByTestId('tab-bar').getByText('Sources', { exact: true })).toBeVisible();
  });

  test('font scale 1.3 caps chrome at 1.2', async ({ page }) => {
    const size = async (id: string) =>
      page.getByTestId(id).evaluate((e) => getComputedStyle(e).fontSize);
    await page.goto('/?screen=chrome-font-scale&fontScale=1.3');

    expect(await size('probe-chrome-text')).toBe('24px');
    expect(await size('probe-body-text')).toBe('26px');
  });

  test('countVisible counts only rows inside the phone', async ({ page }) => {
    await page.goto('/?screen=chrome-rows');

    await expect(page.getByTestId('probe-row-13')).toHaveCount(1);
    // 14 rows of 100 dp in the 778 dp between the bars: seven fit, the eighth is cut.
    expect(await countVisible(page, 'probe-row-')).toBe(7);
  });

  for (const name of screenNames.filter((n) => !(n in webhookTitles))) {
    for (const scheme of ['light', 'dark'] as const) {
      test(`phone screens in light and dark: ${name} ${scheme}`, async ({ page }) => {
        await shoot(page, name, scheme);
      });
      if (scenarios[name].fontScale13) {
        test(`phone screens at font scale 1.3: ${name} ${scheme}`, async ({ page }) => {
          await shoot(page, name, scheme, 1.3);
        });
      }
    }
  }
});

for (const [name, title] of Object.entries(webhookTitles)) {
  for (const scheme of ['light', 'dark'] as const) {
    test(`${title} ${scheme}`, async ({ page }) => {
      await shoot(page, name as (typeof screenNames)[number], scheme);
    });
  }
}
