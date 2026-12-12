import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import type { RecordingPage } from '../../../api/recordingsTypes';
import { goldenFile, goldenRecordingId, type GoldenName } from '../speakers/goldens';
import { SpeakersStory } from '../speakers/SpeakersStory';
import { testIds } from '../speakers/testIds';
import { withCleanText } from './cleanFixtures';

const route = { hooksConfig: { route: `/recordings/${goldenRecordingId}` } };

const read = (name: GoldenName) =>
  JSON.parse(
    readFileSync(new URL(`../../../../../contracts/${goldenFile(name)}`, import.meta.url), 'utf8'),
  ) as RecordingPage;

async function serve(page: Page, view: RecordingPage) {
  await page.route(`**/api/recordings/${goldenRecordingId}`, (r) =>
    r.request().method() === 'GET' ? r.fulfill({ json: view }) : r.fallback(),
  );
}

test('Clean shows a header per turn and breaks a paragraph where the speaker changes', async ({
  mount,
  page,
}) => {
  const view = withCleanText(read('speakers'));
  await serve(page, view);
  const component = await mount(<SpeakersStory />, route);

  const turns: (string | null)[] = [];
  for (const s of view.segments) if (turns.at(-1) !== s.speakerId) turns.push(s.speakerId);
  const headers = component.getByTestId(testIds.turnHeader);
  await expect(headers).toHaveCount(turns.length);
  for (const [i, id] of turns.entries()) {
    const row = view.speakers.rows.find((r) => r.id === id)!;
    await expect(headers.nth(i)).toHaveAttribute('data-speaker-id', row.id);
    await expect(headers.nth(i)).toContainText(row.label);
  }
  // The fixture starts a paragraph only every third line; every turn still starts its own.
  const paragraphs = component.getByTestId('cleanup-paragraph');
  expect(await paragraphs.count()).toBeGreaterThanOrEqual(turns.length);
  const first = view.segments[1]; // Mara's first line is not a paragraph start in the fixture
  const sentence = component.getByTestId('cleanup-sentence').filter({ hasText: first.text });
  await expect(sentence.locator('xpath=..')).not.toContainText(view.segments[0].text);
});

test('Clean: an unnamed speaker opens the naming dialog for the owner, a viewer sees plain text', async ({
  mount,
  page,
}) => {
  const view = withCleanText(read('speakers'));
  const unnamed = view.speakers.rows.find((r) => r.name === null)!;
  await serve(page, view);
  const component = await mount(<SpeakersStory />, route);
  const header = component.getByTestId(testIds.turnHeader).filter({ hasText: unnamed.label });
  await header.getByRole('button', { name: unnamed.label }).click();
  await expect(component.getByTestId(testIds.nameDialog)).toHaveAttribute(
    'data-speaker-id',
    unnamed.id,
  );
  await component.unmount();

  await page.unroute(`**/api/recordings/${goldenRecordingId}`);
  await serve(page, { ...view, access: 'viewer' });
  const viewer = await mount(<SpeakersStory />, route);
  const plain = viewer.getByTestId(testIds.turnHeader).filter({ hasText: unnamed.label });
  await expect(plain).toBeVisible();
  await expect(plain.getByRole('button', { name: unnamed.label })).toHaveCount(0);
});

for (const name of ['one-speaker', 'none'] as const) {
  test(`Clean with ${name === 'none' ? 'no speakers' : 'one speaker'} shows no turn headers`, async ({
    mount,
    page,
  }) => {
    await serve(page, withCleanText(read(name)));
    const component = await mount(<SpeakersStory />, route);
    await expect(component.getByTestId('cleanup-paragraph').first()).toBeVisible();
    await expect(component.getByTestId(testIds.turnHeader)).toHaveCount(0);
  });
}
