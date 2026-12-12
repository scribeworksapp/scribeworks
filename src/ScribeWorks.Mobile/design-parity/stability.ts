import { expect, test, type Page } from '@playwright/test';

// The stability kit: proves a screen keeps its layout while a live value changes (download %, bytes, a timer, a count).
//
// Use, in a spec under stability/ (one pair per lane: <area>.ts holds the stab-<area>-* scenarios, <area>.spec.ts the sweeps):
//
//   test('stab-settings-model-card: the card keeps its size', async ({ page }) => {
//     await expectStableLayout(page, {
//       screen: 'stab-settings-model-card',
//       values: ['0', '6', '45', '100'],
//       watch: ['model-card', 'model-card-subtitle'],
//     });
//   });
//
// The scenario's seed reads `harness.live` (the ?live= value) to seed its fake. Run only the spec files you own, by file:
//   pnpm run design-parity:update -- --check stability/<lane>.spec.ts
// (-g matches test titles, which hold no stab- prefix). Never list a stab-* scenario in screenNames.

export const defaultWidths = [412, 360];
export const defaultFontScales = [1, 1.3];

export interface StableLayoutOptions {
  screen: string; // scenario name
  values: string[]; // the sweep, passed as ?live=<value>
  watch: string[]; // test ids whose height and x must not change
  widths?: number[]; // frame widths in dp
  fontScales?: number[];
}

interface Measure {
  height: number;
  x: number;
}

// Per value: a page load, up to drawnMs for every watched id to appear, up to settleMs for the boxes to stop moving.
const drawnMs = 5_000;
const settleMs = 3_000;
const settleGapMs = 120;
const perValueMs = 4_000 + drawnMs + settleMs;

async function measure(page: Page, testId: string): Promise<Measure | null> {
  const element = page.getByTestId(testId).first();
  if ((await element.count()) === 0) return null;
  const box = await element.boundingBox();
  return box ? { height: box.height, x: box.x } : null;
}

const sameBoxes = (a: Measure[], b: Measure[]) =>
  a.every((m, i) => Math.abs(m.height - b[i].height) <= 0.5 && Math.abs(m.x - b[i].x) <= 0.5);

// Waits until every watched id is drawn, then reads all the boxes until two readings in a row, settleGapMs apart, agree.
// A screen that never stops moving throws. Limit: an element that is already drawn and changes size later, after two equal
// readings, cannot be told from a settled screen without a fixed wait, so that is not caught.
async function settledBoxes(
  page: Page,
  screen: string,
  watch: string[],
  where: string,
): Promise<Measure[]> {
  for (const testId of watch) {
    const drawn = await expect
      .poll(async () => (await measure(page, testId)) !== null, { timeout: drawnMs })
      .toBe(true)
      .then(
        () => true,
        () => false,
      );
    if (!drawn) throw new Error(`${screen}: "${testId}" is not drawn ${where}`);
  }
  const read = async () => {
    const boxes: Measure[] = [];
    for (const testId of watch) {
      const box = await measure(page, testId);
      if (!box) throw new Error(`${screen}: "${testId}" is not drawn ${where}`);
      boxes.push(box);
    }
    return boxes;
  };
  const deadline = Date.now() + settleMs;
  let previous = await read();
  while (Date.now() < deadline) {
    await page.waitForTimeout(settleGapMs);
    const now = await read();
    if (sameBoxes(previous, now)) return now;
    previous = now;
  }
  throw new Error(`${screen}: ${watch.map((t) => `"${t}"`).join(', ')} never settled ${where}`);
}

// Loads the screen at every width x font scale, steps through every value, and fails when a watched element's height or x
// differs from its first value's. The failure names the test id, the value, the width and the font scale.
export async function expectStableLayout(page: Page, opts: StableLayoutOptions): Promise<void> {
  const widths = opts.widths ?? defaultWidths;
  const fontScales = opts.fontScales ?? defaultFontScales;
  // A sweep is many page loads: give the test a budget for its size instead of the 30 s default.
  test.setTimeout(30_000 + widths.length * fontScales.length * opts.values.length * perValueMs);
  for (const width of widths) {
    for (const fontScale of fontScales) {
      await test.step(`${opts.screen} at ${width} dp, font scale ${fontScale}`, async () => {
        const first = new Map<string, Measure>();
        for (const value of opts.values) {
          const query = new URLSearchParams({
            screen: opts.screen,
            live: value,
            width: String(width),
            fontScale: String(fontScale),
          });
          await page.goto(`/?${query}`);
          await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
          const where = `at ${width} dp, font scale ${fontScale}, live "${value}"`;
          const boxes = await settledBoxes(page, opts.screen, opts.watch, where);
          for (const [i, testId] of opts.watch.entries()) {
            const now = boxes[i];
            const before = first.get(testId);
            if (!before) {
              first.set(testId, now);
              continue;
            }
            for (const key of ['height', 'x'] as const) {
              if (Math.abs(now[key] - before[key]) > 0.5) {
                throw new Error(
                  `${opts.screen}: "${testId}" moved ${where}: ${key} ${now[key]} vs ${before[key]} at live "${opts.values[0]}"`,
                );
              }
            }
          }
        }
      });
    }
  }
}
