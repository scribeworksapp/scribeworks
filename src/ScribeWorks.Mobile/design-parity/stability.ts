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
// What it compares: for every watched test id, height, x and y at each value against the first value, at each width and
// font scale. A text wrap flips only in a narrow band of width (a number gains a digit and the line tips over at 396 to
// 404 dp, say), so two widths miss most of them: the default sweep is every 4 dp from 360 to 430, plus 412, at font scales
// 1, 1.15 and 1.3. The page loads once per sweep. For each value and font scale it then draws the screen again from
// nothing (showScreen in main.tsx), and the kit sets the phone frame's width in the page and reads the boxes. So a
// scenario reads `harness.live` in its seed or while it renders, never once in a lazy() loader: the page keeps that.
// y counts: something pushed down by a sibling above is a shift. If a watched element legitimately moves in y (a list that
// grows above it), name it in movesInY and say why in a comment next to the spec.
//
// The scenario's seed reads `harness.live` (the ?live= value) to seed its fake; ?width= still sets the first frame width.
// Run only the spec files you own, by file:
//   pnpm run design-parity:update -- --check stability/<lane>.spec.ts
// (-g matches test titles, which hold no stab- prefix). Never list a stab-* scenario in screenNames.
//
// Sweep the states too, not only the number inside one state. A block that goes from waiting to running to failed to done
// while someone looks at it gets a sweep whose values are those states ('missing', 'downloading:0.3', 'failed', 'ready'),
// watching the block and whatever is drawn below it: a line, bar or button that comes and goes with the state moves
// everything under it.
//
// When a new screen needs a sweep: any text that changes by itself while someone looks at the screen (a percentage, a
// count, a timer, a size). Make that text hold its place in the app with `numeric` (tabular digits), `LiveText` (it keeps
// a hidden copy of its widest text) or `descriptionWidest` (a row's description reserves the widest one), then sweep it
// here. Include the widest real value (100 %, the largest size, the longest time) and the steps where the text gains a
// digit (9 to 10, 99 to 100, 59:59 to 1:00:00), since a line wraps at those. Don't prove a value was reached by looking
// for the widest text: LiveText holds a hidden copy of it, so that check passes at any value. Look for a text that only
// the real value shows, such as the one just before the widest.

const widthRange = (from: number, to: number, step: number) =>
  Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

// Every 4 dp from 360 to 428, then 430 (412 and 360 are on the grid).
export const defaultWidths = [...widthRange(360, 428, 4), 430];
export const defaultFontScales = [1, 1.15, 1.3];

export interface StableLayoutOptions {
  screen: string; // scenario name
  values: string[]; // the sweep, passed as ?live=<value>
  watch: string[]; // test ids whose height, x and y must not change
  movesInY?: string[]; // watched test ids that may legitimately move in y; say why in a comment at the spec
  widths?: number[]; // frame widths in dp
  fontScales?: number[];
}

interface Measure {
  height: number;
  x: number;
  y: number;
}

// Per value and font scale: the screen drawn anew, up to drawnMs for every watched id to appear, up to settleMs for the
// boxes to stop moving. Per width: a resize and a few frames, read inside the page.
const drawnMs = 5_000;
const settleMs = 3_000;
const settleGapMs = 120;
const perValueMs = 4_000 + drawnMs + settleMs;
const perWidthMs = 150;

async function measure(page: Page, testId: string): Promise<Measure | null> {
  const element = page.getByTestId(testId).first();
  if ((await element.count()) === 0) return null;
  const box = await element.boundingBox();
  return box ? { height: box.height, x: box.x, y: box.y } : null;
}

const sameBoxes = (a: Measure[], b: Measure[]) =>
  a.every(
    (m, i) =>
      Math.abs(m.height - b[i].height) <= 0.5 &&
      Math.abs(m.x - b[i].x) <= 0.5 &&
      Math.abs(m.y - b[i].y) <= 0.5,
  );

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

// Runs in the page: for each width, sets the phone frame's width, waits two animation frames for the layout to apply, then
// reads the watched boxes until two readings a frame apart agree. A null box is an id that is not drawn; settled false is
// a width where the boxes kept moving.
interface WidthReading {
  width: number;
  boxes: (Measure | null)[];
  settled: boolean;
}

function readWidths(page: Page, watch: string[], widths: number[]): Promise<WidthReading[]> {
  return page.getByTestId('phone').evaluate(
    async (phone, { watch, widths }) => {
      const frame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));
      const read = () =>
        watch.map((id) => {
          const el = document.querySelector(`[data-testid="${id}"]`);
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { height: r.height, x: r.x, y: r.y };
        });
      const same = (a: ReturnType<typeof read>, b: ReturnType<typeof read>) =>
        a.every((m, i) => {
          const n = b[i];
          if (!m || !n) return m === n;
          return (
            Math.abs(m.height - n.height) <= 0.5 &&
            Math.abs(m.x - n.x) <= 0.5 &&
            Math.abs(m.y - n.y) <= 0.5
          );
        });
      const out: WidthReading[] = [];
      for (const width of widths) {
        (phone as HTMLElement).style.width = `${width}px`;
        await frame();
        await frame();
        let previous = read();
        let settled = false;
        for (let i = 0; i < 60 && !settled; i++) {
          await frame();
          const now = read();
          settled = same(previous, now);
          previous = now;
        }
        out.push({ width, boxes: previous as (Measure | null)[], settled });
      }
      return out;
    },
    { watch, widths },
  );
}

// Draws the screen at every font scale, steps through every value, and fails when a watched element's height, x or y at some
// width differs from its first value's at that width. The failure names the test id, the value, the width and the font scale.
export async function expectStableLayout(page: Page, opts: StableLayoutOptions): Promise<void> {
  const widths = opts.widths ?? defaultWidths;
  const fontScales = opts.fontScales ?? defaultFontScales;
  const keys = (testId: string) =>
    opts.movesInY?.includes(testId) ? (['height', 'x'] as const) : (['height', 'x', 'y'] as const);
  // A sweep draws the screen many times: give the test a budget for its size instead of the 30 s default.
  test.setTimeout(
    30_000 + fontScales.length * opts.values.length * (perValueMs + widths.length * perWidthMs),
  );
  let loaded = false;
  for (const fontScale of fontScales) {
    await test.step(`${opts.screen} at font scale ${fontScale}, ${widths.length} widths`, async () => {
      // The first value's box at each width, per test id.
      const first = new Map<string, Measure>();
      for (const value of opts.values) {
        const query = new URLSearchParams({
          screen: opts.screen,
          live: value,
          width: String(widths[0]),
          fontScale: String(fontScale),
        });
        if (loaded) await page.evaluate((search) => window.showScreen(search), query.toString());
        else await page.goto(`/?${query}`);
        loaded = true;
        await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
        const where = `at ${widths[0]} dp, font scale ${fontScale}, live "${value}"`;
        await settledBoxes(page, opts.screen, opts.watch, where);
        for (const reading of await readWidths(page, opts.watch, widths)) {
          const at = `at ${reading.width} dp, font scale ${fontScale}, live "${value}"`;
          for (const [i, testId] of opts.watch.entries()) {
            if (!reading.boxes[i])
              throw new Error(`${opts.screen}: "${testId}" is not drawn ${at}`);
          }
          if (!reading.settled) {
            throw new Error(
              `${opts.screen}: ${opts.watch.map((t) => `"${t}"`).join(', ')} never settled ${at}`,
            );
          }
          for (const [i, testId] of opts.watch.entries()) {
            const now = reading.boxes[i]!;
            const cell = `${testId}@${reading.width}`;
            const before = first.get(cell);
            if (!before) {
              first.set(cell, now);
              continue;
            }
            for (const key of keys(testId)) {
              if (Math.abs(now[key] - before[key]) > 0.5) {
                throw new Error(
                  `${opts.screen}: "${testId}" moved ${at}: ${key} ${now[key]} vs ${before[key]} at live "${opts.values[0]}"`,
                );
              }
            }
          }
        }
      }
    });
  }
}
