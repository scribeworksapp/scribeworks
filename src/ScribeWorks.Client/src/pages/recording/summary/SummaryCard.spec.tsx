import { expect, test } from '@playwright/experimental-ct-react';
import { readFileSync } from 'node:fs';
import type { SummaryCard } from '../../../api/summaryTypes';
import type { RecordingPage } from '../../../api/recordingsTypes';
import { SummaryCardStory } from './SummaryCardStory';
import { SummaryDetails } from './SummaryDetails';
import { SummaryOwnersStory } from './SummaryOwnersStory';
import { summaryTestIds } from './testIds';

const load = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../../../../../contracts/summaries/${name}.json`, import.meta.url),
      'utf8',
    ),
  ) as SummaryCard;
const error = JSON.parse(
  readFileSync(
    new URL('../../../../../contracts/summaries/error-not-found.json', import.meta.url),
    'utf8',
  ),
) as { error: string };

const id = 'rec-1';
const summaryUrl = `**/api/recordings/${id}/summary`;

test('summary card: ready shows overview, sections and owners', async ({ mount }) => {
  const ready = load('summary-card-ready');
  const component = await mount(
    <SummaryCardStory initial={ready} recordingId={id} onSeek={() => undefined} />,
  );
  await expect(component.getByText(ready.overview!)).toBeVisible();
  for (const section of ready.sections)
    await expect(component.getByRole('heading', { name: section.heading })).toBeVisible();
  await expect(component.getByText('No owner said')).toBeVisible();
  await expect(component.getByText('Marco', { exact: true })).toBeVisible();
});

test('time link seeks the player', async ({ mount }) => {
  const ready = load('summary-card-ready');
  const first = ready.sections[0].items[0];
  const seeks: number[] = [];
  const component = await mount(
    <SummaryCardStory initial={ready} recordingId={id} onSeek={(ms) => seeks.push(ms)} />,
  );
  await component.getByRole('button', { name: first.atLabel! }).first().click();
  expect(seeks).toEqual([first.atMs]);
});

test('fold hides the body', async ({ mount }) => {
  const component = await mount(
    <SummaryCardStory
      initial={load('summary-card-ready')}
      recordingId={id}
      onSeek={() => undefined}
    />,
  );
  await expect(component.getByTestId(summaryTestIds.body)).toBeVisible();
  await component.getByRole('button', { name: 'Hide summary' }).click();
  await expect(component.getByTestId(summaryTestIds.body)).toHaveCount(0);
  await component.getByRole('button', { name: 'Show summary' }).click();
  await expect(component.getByTestId(summaryTestIds.body)).toBeVisible();
});

test('copy puts copyText on the clipboard', async ({ mount, page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const ready = load('summary-card-ready');
  const component = await mount(
    <SummaryCardStory initial={ready} recordingId={id} onSeek={() => undefined} />,
  );
  await component.getByRole('button', { name: 'Copy' }).click();
  await expect(component.getByRole('button', { name: 'Copied as Markdown' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(ready.copyText);
});

test("not set up: admin sees the button, member doesn't", async ({ mount }) => {
  const admin = load('summary-card-not-set-up');
  const adminView = await mount(
    <SummaryCardStory initial={admin} recordingId={id} onSeek={() => undefined} />,
  );
  const link = adminView.getByRole('link', { name: 'Set up summaries' });
  await expect(link).toHaveAttribute('href', '/settings/ai');
  await adminView.unmount();

  const member = await mount(
    <SummaryCardStory
      initial={{ ...admin, canSetUp: false }}
      recordingId={id}
      onSeek={() => undefined}
    />,
  );
  await expect(member.getByText(admin.stateDetail!)).toBeVisible();
  await expect(member.getByRole('link', { name: 'Set up summaries' })).toHaveCount(0);
});

test('not sure offers the top two', async ({ mount, page }) => {
  const notSure = load('summary-card-not-sure');
  const posted: unknown[] = [];
  await page.route(summaryUrl, (r) => {
    posted.push(r.request().postDataJSON());
    return r.fulfill({ status: 202, json: load('summary-card-running') });
  });
  const component = await mount(
    <SummaryCardStory initial={notSure} recordingId={id} onSeek={() => undefined} />,
  );
  await expect(component.getByText(notSure.notSure!.message)).toBeVisible();
  const [first, second] = notSure.notSure!.choices;
  await expect(component.getByRole('button', { name: first.label })).toBeVisible();
  await expect(component.getByRole('button', { name: second.label })).toBeVisible();
  await component.getByRole('button', { name: second.label }).click();
  await expect(component.getByText('Summarising part 3 of 5')).toBeVisible();
  expect(posted).toEqual([{ templateId: second.templateId }]);
});

test('failed shows the reason and Try again posts', async ({ mount, page }) => {
  const failed = load('summary-card-failed');
  let posts = 0;
  await page.route(summaryUrl, (r) => {
    posts += 1;
    return r.fulfill({ status: 202, json: load('summary-card-running') });
  });
  const component = await mount(
    <SummaryCardStory initial={failed} recordingId={id} onSeek={() => undefined} />,
  );
  await expect(component.getByText(failed.error!)).toBeVisible();
  await expect(component.getByRole('link', { name: 'Check Settings › AI' })).toHaveAttribute(
    'href',
    '/settings/ai',
  );
  await component.getByRole('button', { name: 'Try again' }).click();
  await expect(component.getByText('Summarising part 3 of 5')).toBeVisible();
  expect(posts).toBe(1);
});

test("summarise that returns 409 shows the server's words", async ({ mount, page }) => {
  const none = load('summary-card-none');
  await page.route(summaryUrl, (r) => r.fulfill({ status: 409, json: error }));
  const component = await mount(
    <SummaryCardStory initial={none} recordingId={id} onSeek={() => undefined} />,
  );
  await component.getByRole('button', { name: 'Summarise' }).click();
  await expect(component.getByRole('alert')).toHaveText(error.error);
});

test('summary card: tooShort offers Summarise anyway', async ({ mount }) => {
  const none = load('summary-card-none');
  const tooShort: SummaryCard = {
    ...none,
    state: 'tooShort',
    stateLabel: 'Too short',
    stateDetail: '38 words. The transcript says it all.',
  };
  const component = await mount(
    <SummaryCardStory initial={tooShort} recordingId={id} onSeek={() => undefined} />,
  );
  await expect(component.getByText('38 words. The transcript says it all.')).toBeVisible();
  await expect(component.getByRole('button', { name: 'Summarise anyway' })).toBeVisible();
});

const loadJson = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`../../../../../contracts/${name}.json`, import.meta.url), 'utf8'),
  );
const loadRecording = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`../../../../../contracts/${name}.json`, import.meta.url), 'utf8'),
  ) as RecordingPage;

test('owners golden: two columns, right-aligned times, owner chip with initials and tint', async ({
  mount,
}) => {
  const owners = load('summary-card-ready-owners');
  const component = await mount(
    <SummaryOwnersStory
      card={owners}
      recording={loadRecording('speakers/recording-page-speakers')}
    />,
  );
  const key = component.getByRole('region', { name: 'Key points' });
  const decisions = component.getByRole('region', { name: 'Decisions' });
  const keyBox = (await key.boundingBox())!;
  const decisionsBox = (await decisions.boundingBox())!;
  expect(decisionsBox.x).toBeGreaterThan(keyBox.x + keyBox.width - 1);
  expect(Math.abs(decisionsBox.y - keyBox.y)).toBeLessThan(2);
  const time = key.getByRole('button', { name: '04:12' });
  const timeBox = (await time.boundingBox())!;
  expect(timeBox.x + timeBox.width).toBeGreaterThan(keyBox.x + keyBox.width - 2);
  const chip = component.getByTestId('summary-owner-chip');
  await expect(chip).toContainText('Joel');
  const avatar = chip.getByRole('img', { name: 'Joel' });
  await expect(avatar).toHaveText('J');
  await expect(avatar).toHaveAttribute('data-tint', '1');
  await expect(component.getByText('No owner said')).toBeVisible();
  await expect(component.getByText(/not identified yet/)).toHaveCount(0);
});

test('an owner with no speaker id shows plain text, and no owner shows nothing', async ({
  mount,
}) => {
  const owners = load('summary-card-ready-owners');
  const actions = owners.sections[2];
  const plain: SummaryCard = {
    ...owners,
    sections: [
      owners.sections[0],
      {
        ...actions,
        items: [
          { ...actions.items[0], ownerSpeakerId: null },
          { ...actions.items[1], noOwnerSaid: false },
        ],
      },
    ],
  };
  const component = await mount(
    <SummaryOwnersStory
      card={plain}
      recording={loadRecording('speakers/recording-page-speakers')}
    />,
  );
  await expect(component.getByText('Joel', { exact: true })).toBeVisible();
  await expect(component.getByTestId('summary-owner-chip')).toHaveCount(0);
  await expect(component.getByText('No owner said')).toHaveCount(0);
});

test('without identified speakers the note says so, and without context the owner is plain text', async ({
  mount,
}) => {
  const owners = load('summary-card-ready-owners');
  const recording = loadRecording('speakers/recording-page-speakers');
  const unidentified = await mount(
    <SummaryOwnersStory
      card={owners}
      recording={{ ...recording, speakers: { ...recording.speakers, state: 'none', rows: [] } }}
    />,
  );
  await expect(unidentified.getByText(/Speakers are not identified yet/)).toBeVisible();
  await expect(unidentified.getByTestId('summary-owner-chip')).toHaveCount(0);
  await unidentified.unmount();
  const bare = await mount(
    <SummaryCardStory initial={owners} recordingId={id} onSeek={() => undefined} />,
  );
  await expect(bare.getByText('Joel', { exact: true })).toBeVisible();
});

test('the History hash opens History mode on a ready card', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}/summary/versions`, (r) =>
    r.fulfill({ json: loadJson('summaries/summary-versions') }),
  );
  const component = await mount(
    <SummaryCardStory
      initial={load('summary-card-ready')}
      recordingId={id}
      onSeek={() => undefined}
    />,
  );
  await expect(component.getByTestId(summaryTestIds.historyPanel)).toHaveCount(0);
  await page.evaluate(() => {
    window.location.hash = '#summary-history';
  });
  await expect(component.getByTestId(summaryTestIds.historyPanel)).toBeVisible();
});

test('the side panel History link opens History mode on the card, twice', async ({
  mount,
  page,
}) => {
  await page.route(`**/api/recordings/${id}/summary/versions`, (r) =>
    r.fulfill({ json: loadJson('summaries/summary-versions') }),
  );
  const ready = load('summary-card-ready');
  await mount(
    <>
      <SummaryCardStory initial={ready} recordingId={id} onSeek={() => undefined} />
      <SummaryDetails card={ready} />
    </>,
  );
  for (let round = 0; round < 2; round += 1) {
    await expect(page.getByTestId(summaryTestIds.historyPanel)).toHaveCount(0);
    await page.getByRole('link', { name: 'History' }).click();
    await expect(page.getByTestId(summaryTestIds.historyPanel)).toBeVisible();
    await page
      .getByTestId(summaryTestIds.historyPanel)
      .getByRole('button', { name: /Back|Close/ })
      .click();
  }
});

test('SummaryCard_WhenTranscriptChanged_ShowsNoticeWithRegenerate', async ({ mount, page }) => {
  const ready = load('summary-card-ready');
  const notice = 'You corrected the transcript after this summary was made.';
  let posts = 0;
  await page.route(summaryUrl, (route) => {
    if (route.request().method() === 'POST') posts++;
    return route.fulfill({ status: 202, json: { ...ready, transcriptChanged: false } });
  });
  const component = await mount(
    <SummaryCardStory
      initial={{ ...ready, transcriptChanged: true, editedLabel: null }}
      recordingId={id}
      onSeek={() => undefined}
    />,
  );
  await expect(component.getByText(notice)).toBeVisible();
  await component
    .getByTestId(summaryTestIds.transcriptChanged)
    .getByRole('button', { name: 'Regenerate' })
    .click();
  await expect(component.getByText(notice)).toHaveCount(0);
  expect(posts).toBe(1);
});

test('SummaryCard_WhenTranscriptUnchanged_HidesNotice', async ({ mount }) => {
  const component = await mount(
    <SummaryCardStory
      initial={{ ...load('summary-card-ready'), transcriptChanged: false }}
      recordingId={id}
      onSeek={() => undefined}
    />,
  );
  await expect(component.getByTestId(summaryTestIds.transcriptChanged)).toHaveCount(0);
});

test('SummaryCard_NoticeRegenerate_OverHandEditedSummary_AsksFirst', async ({ mount, page }) => {
  const ready = load('summary-card-ready');
  let posts = 0;
  await page.route(summaryUrl, (route) => {
    if (route.request().method() === 'POST') posts++;
    return route.fulfill({ status: 202, json: ready });
  });
  const component = await mount(
    <SummaryCardStory
      initial={{ ...ready, transcriptChanged: true, editedLabel: 'Edited by you' }}
      recordingId={id}
      onSeek={() => undefined}
    />,
  );
  await component
    .getByTestId(summaryTestIds.transcriptChanged)
    .getByRole('button', { name: 'Regenerate' })
    .click();
  await expect(page.getByRole('dialog', { name: 'Regenerate this summary?' })).toBeVisible();
  expect(posts).toBe(0);
});
