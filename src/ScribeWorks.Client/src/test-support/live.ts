import type { LiveEvent } from '@scribeworks/core';
import type { Page } from 'playwright';

// Drive the fake live connection a story put on window.__live (LiveStoryHost) from a Playwright component test.

export async function pushLive(page: Page, event: LiveEvent): Promise<void> {
  await page.evaluate((e) => window.__live!.deliver(e), event);
}

export async function goLive(page: Page): Promise<void> {
  await page.evaluate(() => window.__live!.goLive());
}

export async function dropLive(page: Page): Promise<void> {
  await page.evaluate(() => window.__live!.drop());
}
