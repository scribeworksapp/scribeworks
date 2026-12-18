import { readFileSync } from 'node:fs';
import type { Page } from 'playwright';
import type { RecordingPage } from '../../api/recordingsTypes';

export type ServerState = 'running' | 'queued' | 'failed' | 'done';

export const serverGolden = (state: ServerState) =>
  JSON.parse(
    readFileSync(
      new URL(
        `../../../../contracts/recordings/recording-page-server-${state}.json`,
        import.meta.url,
      ),
      'utf8',
    ),
  ) as RecordingPage;

export const noneGolden = JSON.parse(
  readFileSync(
    new URL('../../../../contracts/recordings/recording-page.json', import.meta.url),
    'utf8',
  ),
) as RecordingPage;

export const routeFor = (page: RecordingPage) => ({
  hooksConfig: { route: `/recordings/${page.id}` },
});

// Answers the page's GETs with the current answer, which a test can change with answer(), and counts them. After hold() a
// GET is counted and never answered.
export async function serveRecording(page: Page, id: string, first: RecordingPage) {
  let current = first;
  let held = false;
  const served = {
    count: 0,
    answer: (next: RecordingPage) => {
      current = next;
    },
    hold: () => {
      held = true;
    },
  };
  // A player that can't load its audio makes the page read again, which would add to the count.
  await page.route(`**/api/recordings/${id}/audio**`, () => undefined);
  await page.route(`**/api/recordings/${id}`, (r) => {
    if (r.request().method() !== 'GET') return r.fallback();
    served.count += 1;
    if (held) return undefined;
    return r.fulfill({ json: current });
  });
  return served;
}

// Answers POST /api/recordings/{id}/transcription and keeps the bodies it was sent. With hold, the answer waits for
// release().
export async function serveRetry(
  page: Page,
  id: string,
  answer: { status: number; json: unknown },
  hold = false,
) {
  const sent: unknown[] = [];
  let release: () => void = () => undefined;
  const gate = hold ? new Promise<void>((done) => (release = done)) : Promise.resolve();
  await page.route(`**/api/recordings/${id}/transcription`, async (r) => {
    sent.push(r.request().postDataJSON());
    await gate;
    return r.fulfill(answer);
  });
  return { sent, release: () => release() };
}
