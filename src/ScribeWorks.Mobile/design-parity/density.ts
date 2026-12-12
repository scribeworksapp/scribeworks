import type { Page } from '@playwright/test';

// How many elements whose test id starts with `testIdPrefix` sit wholly inside the screen area: the phone's frame minus
// the static nav bar and tab bar (chrome.tsx marks the area `parity-content`). A parity task counts rows above the fold
// with it: `countVisible(page, 'recording-row-')`.
export async function countVisible(page: Page, testIdPrefix: string): Promise<number> {
  return page.evaluate((prefix) => {
    const area =
      document.querySelector('[data-testid="parity-content"]') ??
      document.querySelector('[data-testid="phone"]')!;
    const frame = area.getBoundingClientRect();
    return [...document.querySelectorAll(`[data-testid^="${prefix}"]`)].filter((element) => {
      const box = element.getBoundingClientRect();
      return (
        box.width > 0 &&
        box.height > 0 &&
        box.top >= frame.top &&
        box.bottom <= frame.bottom &&
        box.left >= frame.left &&
        box.right <= frame.right
      );
    }).length;
  }, testIdPrefix);
}
