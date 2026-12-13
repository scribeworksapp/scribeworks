import { expect, test } from '@playwright/test';
import { expectStableLayout } from '../stability';
import { chipRunStates, chipStates, preStates, recordStates } from './states-record';

const watch = [
  'record-status-row',
  'record-clock',
  'record-meter',
  'record-source',
  'record-controls',
  'record-main',
];

// Every block of the Record screen keeps its place from READY to RECORDING, PAUSED, resumed and saving.
test('stab-states-record-plain: nothing moves between states', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-states-record-plain',
    values: recordStates,
    watch,
  });
});

// With chips, the chips area is drawn before the tap too and keeps its place and size from ready to saving.
test('stab-states-record-chips: nothing moves from ready to saving', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-states-record-chips',
    values: chipRunStates,
    watch: [...watch, 'record-languages-area'],
  });
});

// A language picked before Record changes the chip only, and Record then moves nothing.
test('stab-states-record-chips: picking a language before Record moves nothing', async ({
  page,
}) => {
  await expectStableLayout(page, {
    screen: 'stab-states-record-chips',
    values: preStates,
    watch: [...watch, 'record-languages-area'],
  });
});

// Notifications refused: the banner is there before the tap, so nothing moves when recording starts.
test('stab-states-record-chips-banner: the banner and the chips move nothing', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-states-record-chips-banner',
    values: chipRunStates,
    watch: [...watch, 'record-languages-area', 'record-cards-off'],
  });
});

test('stab-states-record-plain-banner: the banner moves nothing', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-states-record-plain-banner',
    values: recordStates,
    watch: [...watch, 'record-cards-off'],
  });
});

// Tapping a language swaps the hint under the chips for the "from" note: same height. Not swept: a phone past its first
// three recordings has no hint to swap, and a note about any language or two changes wraps at 360 dp x1.3 (both reported).
test('stab-states-record-chips: tapping a language moves nothing', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-states-record-chips',
    values: chipStates,
    watch: [...watch, 'record-languages-area'],
  });
});

// The sweeps reach each state: a word only that state shows.
test('the sweeps reach every state', async ({ page }) => {
  test.setTimeout(90_000);
  const open = (screen: string, live: string) =>
    page.goto(`/?screen=${screen}&live=${live}&width=412&fontScale=1`);
  const status = page.getByTestId('record-status-row');
  const states: [string, RegExp][] = [
    ['ready', /READY/],
    ['starting', /READY/],
    ['recording', /RECORDING/],
    ['paused', /PAUSED/],
    ['resumed', /RECORDING/],
    ['saving', /RECORDING/],
  ];
  for (const [live, word] of states) {
    await open('stab-states-record-plain', live);
    await expect(status, live).toContainText(word);
  }
  await open('stab-states-record-plain', 'paused');
  await expect(page.getByLabel('Resume')).toBeVisible();
  await open('stab-states-record-plain', 'ready');
  await expect(page.getByLabel('Pause')).toHaveCount(0);
  await open('stab-states-record-plain', 'starting');
  await expect(page.getByLabel('Record', { exact: true })).toBeDisabled();
  await open('stab-states-record-plain', 'saving');
  await expect(page.getByLabel('Stop', { exact: true })).toBeDisabled();
  await open('stab-states-record-chips', 'chip-on');
  await expect(page.getByTestId('record-languages-from')).toContainText('Japanese');
  await open('stab-states-record-chips', 'chip-off');
  await expect(page.getByTestId('record-languages-from')).toContainText('Any language');
  // Before Record: the chips and a hint that is true then; a pick shows on the chip and Record carries it on.
  // A ticked chip is filled with the ink colour, an unticked one with the panel colour.
  const ja = page.getByTestId('record-languages-ja');
  const fill = () => ja.evaluate((el) => getComputedStyle(el).backgroundColor);
  const en = page.getByTestId('record-languages-en');
  const ink = () => en.evaluate((el) => getComputedStyle(el).backgroundColor);
  const filled = async () => expect.poll(async () => (await fill()) === (await ink())).toBe(true);
  await open('stab-states-record-chips', 'ready');
  await expect(page.getByTestId('record-languages-area')).toContainText(
    'Tap to change them for this recording.',
  );
  expect(await fill()).not.toBe(await ink());
  await open('stab-states-record-chips', 'pre-on');
  await filled();
  await expect(page.getByLabel('Pause')).toHaveCount(0);
  await open('stab-states-record-chips', 'pre-run');
  await expect(page.getByLabel('Pause')).toBeVisible();
  await filled();
  await expect(page.getByTestId('record-languages-area')).toContainText('It applies from now on.');
  // The banner is drawn before the tap, and the system's question comes first when notifications were never asked for.
  await open('stab-states-record-plain-banner', 'ready');
  await expect(page.getByTestId('record-cards-off')).toBeVisible();
  await open('stab-states-record-blocks', 'asking');
  await expect(page.getByLabel('Pause')).toBeVisible();
  await expect(page.getByTestId('record-cards-off')).toBeVisible();
  await open('stab-states-record-blocks', 'ready');
  await expect(page.getByTestId('record-cards-off')).toHaveCount(0);
});

// "Bookmark" turns into "Bookmarked" for a moment: its column keeps its box, and so does everything else.
for (const [width, fontScale] of [
  [412, 1],
  [360, 1.3],
]) {
  test(`bookmarking moves nothing at ${width} dp x${fontScale}`, async ({ page }) => {
    await page.goto(
      `/?screen=stab-states-record-plain&live=recording&width=${width}&fontScale=${fontScale}`,
    );
    const ids = ['record-side-right', 'record-controls', 'record-main', 'record-meter'];
    await expect(page.getByTestId('record-side-right')).toContainText('Bookmark');
    await page.waitForTimeout(500);
    const read = async () =>
      Promise.all(ids.map(async (id) => (await page.getByTestId(id).boundingBox())!));
    const before = await read();
    await page.getByLabel('Bookmark', { exact: true }).click();
    await expect(page.getByText('Bookmarked', { exact: true })).toBeVisible();
    expect(await read()).toEqual(before);
  });
}

// The voice profile's reading view: one part, through the phases of reading it aloud (the bar of speech is there from
// the second part on).
test('stab-states-record-read: a part keeps its place while it is read', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-states-record-read',
    values: ['ready:2', 'recording:2', 'sending:2', 'notice:2', 'problem:2'],
    watch: ['read-passage', 'read-bar-label', 'read-record'],
  });
});

// From part to part. The bar's label gains a digit ("9 of 30 s" to "18 of 30 s"): it keeps its width, so the bar keeps its
// length. Not swept: the passage's height, since the three passages wrap to two or three lines (reported); so the label
// moves in y, and the passage and bar row are left out.
test('stab-states-record-read: the parts keep the button and the bar', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-states-record-read',
    values: ['ready:2', 'ready:3', 'creating:3', 'retryCreate:3'],
    watch: ['read-record', 'read-bar-label'],
    movesInY: ['read-bar-label'],
  });
  await expectStableLayout(page, {
    screen: 'stab-states-record-read',
    values: ['ready:1', 'recording:1', 'sending:1', 'ready:2'],
    watch: ['read-record'],
  });
});

// Test it: ready, recording and sending keep the panel and what is under it (the result and the problem line come whole,
// reported).
test('stab-states-record-testit: the panel keeps its place while a clip is taken', async ({
  page,
}) => {
  await expectStableLayout(page, {
    screen: 'stab-states-record-testit',
    values: ['idle', 'recording', 'sending'],
    watch: ['test-it-panel', 'test-it-button', 'test-it-after'],
    movesInY: [],
  });
});

// The sweeps reach the states of the voice views: a text only that state shows.
test('the voice sweeps reach their states', async ({ page }) => {
  const open = (screen: string, live: string) =>
    page.goto(`/?screen=${screen}&live=${live}&width=412&fontScale=1`);
  for (const [live, text] of [
    ['ready:2', 'Part 2 of 3'],
    ['recording:2', 'Moves on by itself'],
    ['sending:2', 'Sending'],
    ['notice:2', "Part 2 wasn't kept"],
    ['creating:3', 'Making your profile'],
    ['retryCreate:3', 'Try again'],
  ]) {
    await open('stab-states-record-read', live);
    await expect(page.getByText(text).first(), live).toBeVisible();
  }
  await open('stab-states-record-read', 'ready:3');
  await expect(page.getByTestId('read-bar-label')).toContainText('18 of 30 s');
  for (const [live, text] of [
    ['recording', 'Stop'],
    ['sending', 'Checking'],
    ['strong', 'That sounds like you'],
  ]) {
    await open('stab-states-record-testit', live);
    await expect(page.getByTestId('test-it-panel'), live).toContainText(text);
  }
});

// Settings' Voice profile row, before the page loads, when loading failed, and in each state of the page: the row and the
// speaker models row under it keep their place.
test('stab-states-record-voice-row: the row keeps its size in every state', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-states-record-voice-row',
    values: ['loading', 'error', 'ready', 'none', 'off', 'needs-consent', 'needs-remake'],
    watch: ['voice-profile-row', 'speaker-models-row'],
  });
  await page.goto('/?screen=stab-states-record-voice-row&live=needs-consent&width=412&fontScale=1');
  await expect(page.getByTestId('voice-profile-row')).toContainText('Sign again');
  await page.goto('/?screen=stab-states-record-voice-row&live=loading&width=412&fontScale=1');
  await expect(page.getByTestId('voice-profile-row')).not.toContainText('On');
});

// Connect a recorder: the line under "Find it" says the same number of lines while looking and when nothing was found.
test('stab-states-record-plaud: looking and none found take the same room', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-states-record-plaud',
    values: ['scanning', 'none'],
    watch: ['step-find'],
  });
  const status = (live: string) =>
    page
      .goto(`/?screen=stab-states-record-plaud&live=${live}&width=412&fontScale=1`)
      .then(() => page.getByTestId('step-find-status'));
  await expect(await status('none')).toHaveText('No recorder found. Wake it and try again.');
  await expect(await status('scanning')).toHaveText('Looking for a recorder nearby\u2026');
});

// The steps as a recorder is found, picked, asked for its unlock and connected: "Find it" keeps its size as it turns from
// current to done, and "Check it" keeps its size from picked on (steps 3 and 4 come and go whole; reported).
test('stab-states-record-plaud: the steps keep their size as they turn', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-states-record-plaud',
    values: ['found', 'picked', 'asking', 'connected'],
    watch: ['step-find'],
  });
  await expectStableLayout(page, {
    screen: 'stab-states-record-plaud',
    values: ['picked', 'asking', 'connected'],
    watch: ['step-find', 'step-check'],
  });
  const open = (live: string) =>
    page.goto(`/?screen=stab-states-record-plaud&live=${live}&width=412&fontScale=1`);
  await open('found');
  await expect(page.getByTestId('found-p1')).toBeVisible();
  await expect(page.getByTestId('step-check')).toHaveCount(0);
  await open('picked');
  await expect(page.getByTestId('step-check')).toBeVisible();
  await expect(page.getByLabel('Recorder account email')).toHaveCount(0);
  await open('asking');
  await expect(page.getByLabel('Recorder account email')).toBeVisible();
  await open('connected');
  await expect(page.getByText('is connected')).toBeVisible();
  await expect(page.getByTestId('step-unlock')).toHaveCount(0);
});

// The sign-in form: empty, an address typed, and a sign-in waiting for the server.
test('stab-states-record-signin: typing an address and signing in move nothing', async ({
  page,
}) => {
  await expectStableLayout(page, {
    screen: 'stab-states-record-signin',
    values: ['idle', 'typed', 'busy'],
    watch: ['sign-in-server-input', 'sign-in-google', 'sign-in-self-host'],
  });
  const button = page.getByTestId('sign-in-google');
  const open = (live: string) =>
    page.goto(`/?screen=stab-states-record-signin&live=${live}&width=412&fontScale=1`);
  await open('idle');
  await expect(button).toBeDisabled();
  await open('typed');
  await expect(button).toBeEnabled();
  await open('busy');
  await expect(page.getByTestId('sign-in-google-spinner')).toBeVisible();
});

// The sign-in steps as the screen shows them: the phone key running, then all done (the name and email come with the
// last step and may wrap; reported). A failed step is not drawn by the screen, and its "Failed" wraps the longest heading at
// 360 dp x1.3 (reported), so it is swept only where it fits.
test('stab-states-record-finishing: the steps keep their place as they turn', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-states-record-finishing',
    values: ['ddrw', 'dddd', 'rwww', 'drww', 'dddr', 'dfww', 'fwww'],
    watch: ['finishing-wrap', 'finishing-note', 'finishing-after'],
  });
  await page.goto('/?screen=stab-states-record-finishing&live=dddd&width=412&fontScale=1');
  await expect(page.getByTestId('finishing-step-ready-done')).toBeVisible();
  await page.goto('/?screen=stab-states-record-finishing&live=dfww&width=412&fontScale=1');
  await expect(page.getByText('Signed in · Failed')).toBeVisible();
});
