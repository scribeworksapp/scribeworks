import type { LiveEvent } from '@scribeworks/core';
import type { Page } from 'playwright';

// Drive the fake live connection a story put on window.__live (LiveStoryHost) from a Playwright component test.
// LiveStoryHost puts it there in an effect, after mount() returns, so each helper waits for it first.

async function connection(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__live !== undefined);
}

export async function pushLive(page: Page, event: LiveEvent): Promise<void> {
  await connection(page);
  await page.evaluate((e) => window.__live!.deliver(e), event);
}

export async function goLive(page: Page): Promise<void> {
  await connection(page);
  await page.evaluate(() => window.__live!.goLive());
}

export async function dropLive(page: Page): Promise<void> {
  await connection(page);
  await page.evaluate(() => window.__live!.drop());
}
