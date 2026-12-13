import { expect, test } from '@playwright/test';
import { expectStableLayout } from '../stability';

test('recorder card keeps its height from nearby to copying to done', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-states-home-recorder-card',
    values: ['nearby', 'nearby-nobattery', 'copying:0', 'copying:0.33', 'copying:1', 'done'],
    watch: ['device-card-p1', 'device-meta-p1', 'recording-row-rec-1'],
  });
  // The sweep reaches the states: the pill and the bar are there while copying and gone otherwise.
  const open = async (live: string) => {
    await page.goto(`/?screen=stab-states-home-recorder-card&live=${encodeURIComponent(live)}`);
    await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
  };
  await open('copying:0.33');
  await expect(page.getByTestId('device-card-p1')).toContainText('Copying 33%');
  await expect(page.getByTestId('device-card-p1').getByRole('progressbar')).toHaveCount(1);
  await open('nearby');
  await expect(page.getByTestId('device-card-p1').getByRole('progressbar')).toHaveCount(0);
  await open('done');
  await expect(page.getByTestId('device-meta-p1')).toContainText('0 new recordings');
  await open('nearby-nobattery');
  await expect(page.getByTestId('device-meta-p1')).toContainText('3 new recordings');
  await expect(page.getByTestId('device-meta-p1')).not.toContainText('battery 64%');
});

const stages = [
  'copying',
  'queued',
  'diarizing',
  'transcribing',
  'paused_battery',
  'paused_hot',
  'transcribed',
  'uploading',
  'waiting_network',
  'waiting_approval',
  'uploaded',
  'failed',
];

const rowSweep = (values: string[]) => ({
  screen: 'stab-states-home-row-stages',
  values,
  watch: ['recording-row-rec-1', 'recording-title-rec-1', 'recording-row-rec-2'],
  widths: [360, 412],
  fontScales: [1, 1.3],
});

test('a recording row keeps its height through every stage with an error', async ({ page }) => {
  await expectStableLayout(
    page,
    rowSweep([
      'copying',
      ...stages.map((s) => `${s}+error`),
      'failed+uploaderror',
      'queued+model',
      'transcribing+model',
    ]),
  );
});

test('a recording row keeps its height through every stage, started from the lock screen', async ({
  page,
}) => {
  await expectStableLayout(
    page,
    rowSweep(['copying', ...stages.map((s) => `${s}+lock`), 'transcribing+lock+model']),
  );
});

test('a recording row keeps its height through every stage, plain', async ({ page }) => {
  await expectStableLayout(page, rowSweep(stages));
});

// The sweep reaches the states: the pill shows the word of its state.
test('the stage sweep reaches its states', async ({ page }) => {
  for (const [live, text] of [
    ['transcribing+model', 'Waiting for model'],
    ['failed+error', 'Failed'],
    ['failed+uploaderror', 'Upload failed'],
    ['paused_hot', 'Paused · phone hot'],
    ['waiting_approval', 'Waiting for approval'],
  ]) {
    await page.goto(`/?screen=stab-states-home-row-stages&live=${encodeURIComponent(live)}`);
    await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
    await expect(page.getByTestId('recording-row-rec-1')).toContainText(text);
  }
  await page.goto('/?screen=stab-states-home-row-stages&live=uploaded%2Block');
  await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
  await expect(page.getByTestId('recording-row-rec-1')).toContainText('Lock screen');
});

// The recorder's own screen. The bar under a row moves with the copy: next, copying, copied.
test('device rows keep their height whether next, copying or copied', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-states-home-device-rows',
    values: ['next', 'copying:0', 'copying:0.5', 'copying:1', 'copied'],
    watch: ['device-row-1', 'device-row-2', 'device-row-3', 'device-list'],
  });
  await page.goto('/?screen=stab-states-home-device-rows&live=copying%3A0.5');
  await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
  await expect(page.getByTestId('device-row-1')).toContainText('Copying 50%');
  await page.goto('/?screen=stab-states-home-device-rows&live=copied');
  await expect(page.getByTestId('copied-pill').first()).toBeVisible();
});

// The facts line fills as the recorder answers: nothing, nearby, battery, storage, firmware.
test('the facts line holds as battery, storage and firmware arrive', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-states-home-device-facts',
    values: ['none', 'nearby', 'battery', 'storage', 'firmware', 'away'],
    watch: ['device-facts', 'device-list'],
  });
  // Each state is reached: the text only that state shows (none shows neither the pill nor a fact).
  for (const [live, shows, hides] of [
    ['none', '', 'Nearby'],
    ['nearby', 'Nearby', 'Battery 100%'],
    ['battery', 'Battery 100%', 'Storage'],
    ['storage', 'Storage 100% used', 'fw 1.7.123'],
    ['firmware', 'fw 1.7.123', ''],
    ['away', 'Storage 100% used', 'Nearby'],
  ]) {
    await page.goto(`/?screen=stab-states-home-device-facts&live=${live}`);
    await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
    const facts = page.getByTestId('device-facts');
    if (shows) await expect(facts).toContainText(shows);
    else await expect(facts).toHaveText(/^\u200b?$/);
    if (hides) await expect(facts).not.toContainText(hides);
  }
});

// Not allowed stacks the status over Open settings and is up to 4 dp taller (276 vs 274 at 360 dp), which is reported, not
// swept: the person leaves the app to change it.
test('permission rows keep their height from Allow to Allowed', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-states-home-permissions',
    values: ['ask', 'allowed'],
    watch: ['section-settings-permissions', 'below'],
  });
  await page.goto('/?screen=stab-states-home-permissions&live=denied');
  await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
  await expect(page.getByTestId('permission-open-settings-microphone')).toBeVisible();
  await page.goto('/?screen=stab-states-home-permissions&live=ask');
  await expect(page.getByTestId('permission-allow-microphone')).toBeVisible();
});

const reaches = async (page: import('@playwright/test').Page, screen: string, live: string) => {
  await page.goto(`/?screen=${screen}&live=${encodeURIComponent(live)}`);
  await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
};

// Settings blocks that change in place.
test('the Agents row is as tall failed as loaded', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-states-home-agents',
    values: ['loaded', 'none', 'failed'],
    watch: ['section-settings-agents', 'section-settings-integrations'],
  });
  await reaches(page, 'stab-states-home-agents', 'failed');
  await expect(page.getByTestId('section-settings-agents')).toContainText("Couldn't load agents");
  await reaches(page, 'stab-states-home-agents', 'none');
  await expect(page.getByTestId('section-settings-agents')).toContainText('No agents connected');
  await reaches(page, 'stab-states-home-agents', 'loaded');
  await expect(page.getByTestId('section-settings-agents')).toContainText('Claude used today');
});

test('the Settings list keeps its rows while the summaries load', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-states-home-group-list',
    values: ['loading', 'loaded'],
    watch: [
      'settings-group-recording',
      'settings-group-processing',
      'settings-group-connections',
      'settings-about-card',
    ],
  });
  await reaches(page, 'stab-states-home-group-list', 'loaded');
  await expect(page.getByTestId('settings-group-connections-summary')).toContainText('agents');
  await reaches(page, 'stab-states-home-group-list', 'loading');
  await expect(page.getByTestId('settings-group-connections-summary')).toHaveText(/^\u200b?$/);
});

test('the Default mode row holds as the mode changes', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-states-home-cleanup',
    values: ['verbatim', 'light', 'polished'],
    watch: ['section-settings-cleanup'],
  });
  await reaches(page, 'stab-states-home-cleanup', 'polished');
  await expect(page.getByTestId('section-settings-cleanup')).toContainText('Polished');
});

test('the lock-screen start rows hold as the tile is added', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-states-home-lock-start',
    values: ['notadded', 'added', 'unsupported'],
    watch: ['lock-start-tile', 'lock-start-side-key'],
  });
  await reaches(page, 'stab-states-home-lock-start', 'added');
  await expect(page.getByTestId('lock-start-tile')).toContainText('Added');
  await reaches(page, 'stab-states-home-lock-start', 'unsupported');
  await expect(page.getByTestId('lock-start-tile')).toContainText('Quick Settings edit screen');
  await reaches(page, 'stab-states-home-lock-start', 'notadded');
  await expect(page.getByTestId('lock-start-tile')).toContainText('Not in Quick Settings yet');
});

test('the lock-screen card row holds as its pill arrives', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-states-home-lock-card',
    values: ['pending', 'on', 'off'],
    watch: ['section-settings-recording'],
  });
  await reaches(page, 'stab-states-home-lock-card', 'off');
  await expect(page.getByTestId('section-settings-recording')).toContainText('are off');
  await reaches(page, 'stab-states-home-lock-card', 'on');
  await expect(page.getByTestId('section-settings-recording')).toContainText('are on');
});

test('the account blocks hold as the person is pending, a member or an admin', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-states-home-account',
    values: ['member', 'admin', 'pending', 'busy'],
    watch: ['section-settings-account', 'account-sign-out', 'account-role', 'account-shared'],
  });
  await reaches(page, 'stab-states-home-account', 'pending');
  await expect(page.getByTestId('section-settings-account')).toContainText('Waiting for approval');
  await reaches(page, 'stab-states-home-account', 'admin');
  await expect(page.getByTestId('account-role')).toContainText('Admin');
  await reaches(page, 'stab-states-home-account', 'busy');
  await expect(page.getByTestId('account-sign-out').getByRole('progressbar')).toHaveCount(1);
  await expectStableLayout(page, {
    screen: 'stab-states-home-account-card',
    values: ['member', 'admin', 'pending'],
    watch: ['settings-account-card', 'settings-group-recording'],
  });
  await reaches(page, 'stab-states-home-account-card', 'pending');
  await expect(page.getByTestId('settings-account-card')).toContainText('Waiting for approval');
});

test('the Vocabulary row and the processing rows hold as their values arrive', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-states-home-vocabulary-row',
    values: ['loading', 'loaded'],
    watch: ['vocabulary-row'],
  });
  await reaches(page, 'stab-states-home-vocabulary-row', 'loaded');
  await expect(page.getByTestId('vocabulary-row')).toContainText('synced');
  await reaches(page, 'stab-states-home-vocabulary-row', 'loading');
  await expect(page.getByTestId('vocabulary-row')).toContainText('Names and terms you use');
  await expectStableLayout(page, {
    screen: 'stab-states-home-processing',
    values: ['keep7', 'keep0', 'custom', 'off', 'locked'],
    watch: ['section-settings-upload', 'section-settings-locked-sync'],
  });
  await reaches(page, 'stab-states-home-processing', 'custom');
  await expect(page.getByTestId('section-settings-upload')).toContainText('Custom');
});

test('Who can join and the AI provider form hold as their state changes', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-states-home-who-can-join',
    values: ['approval', 'invite'],
    watch: ['section-settings-who-can-join', 'below'],
  });
  await reaches(page, 'stab-states-home-who-can-join', 'invite');
  await expect(page.getByTestId('radio-invite_only-on')).toHaveCount(1);
  await expectStableLayout(page, {
    screen: 'stab-states-home-ai-setup',
    values: ['idle', 'busy'],
    watch: ['ai-provider-setup', 'below'],
  });
  await reaches(page, 'stab-states-home-ai-setup', 'busy');
  await expect(page.getByTestId('ai-provider-setup').getByRole('progressbar')).toHaveCount(1);
});

test('the recorder card holds its place and height whether the recorder is near or away', async ({
  page,
}) => {
  await expectStableLayout(page, {
    screen: 'stab-states-home-recorder-away',
    values: ['away', 'away-nocopy', 'nearby', 'copying:0.3', 'copying:1'],
    watch: ['device-card-p1', 'device-meta-p1', 'recording-row-rec-1'],
  });
  // Two paired recorders: the cards keep their order and heights whichever is in range.
  await expectStableLayout(page, {
    screen: 'stab-states-home-recorder-away',
    values: ['two-away', 'two-p1', 'two-p2'],
    watch: ['device-card-p1', 'device-card-p2', 'recording-row-rec-1'],
  });
  // An unpaired recorder in range is a card of its own after the paired one; the paired card stays put.
  await expectStableLayout(page, {
    screen: 'stab-states-home-recorder-away',
    values: ['away', 'unpaired'],
    watch: ['device-card-p1'],
  });
  // Each state is reached: the text only that state shows.
  await reaches(page, 'stab-states-home-recorder-away', 'away');
  await expect(page.getByTestId('device-card-p1')).toContainText('Voice recorder');
  await expect(page.getByTestId('device-card-p1')).not.toContainText('nearby recordings');
  await expect(page.getByTestId('device-meta-p1')).toHaveText(
    "Not nearby · copies when it's in range",
  );
  await expect(page.getByTestId('device-card-p1').getByRole('progressbar')).toHaveCount(0);
  await reaches(page, 'stab-states-home-recorder-away', 'away-nocopy');
  await expect(page.getByTestId('device-meta-p1')).toHaveText('Not nearby');
  await reaches(page, 'stab-states-home-recorder-away', 'nearby');
  await expect(page.getByTestId('device-card-p1')).toContainText('Voice recorder nearby');
  await expect(page.getByTestId('device-meta-p1')).toContainText('3 new recordings');
  await reaches(page, 'stab-states-home-recorder-away', 'two-p2');
  await expect(page.getByTestId('device-card-p2')).toContainText('Desk recorder nearby');
  await expect(page.getByTestId('device-meta-p1')).toHaveText(
    "Not nearby · copies when it's in range",
  );
  await reaches(page, 'stab-states-home-recorder-away', 'unpaired');
  await expect(page.getByTestId('device-card-z9')).toContainText('Other recorder nearby');
});

test('the vocabulary status line has its place from loading to synced to failed', async ({
  page,
}) => {
  await expectStableLayout(page, {
    screen: 'stab-states-home-vocabulary',
    values: ['loading', 'synced', 'syncing', 'failed'],
    watch: ['vocabulary-filters', 'vocabulary-synced'],
  });
  await expectStableLayout(page, {
    screen: 'stab-states-home-vocabulary',
    values: ['synced', 'syncing', 'failed'],
    watch: ['vocabulary-filters', 'vocabulary-synced', 'vocabulary-rows'],
  });
  await reaches(page, 'stab-states-home-vocabulary', 'synced');
  await expect(page.getByTestId('vocabulary-synced')).toContainText('Synced');
  await reaches(page, 'stab-states-home-vocabulary', 'failed');
  await expect(page.getByTestId('vocabulary-synced')).toContainText("Couldn't reach the server");
  await reaches(page, 'stab-states-home-vocabulary', 'loading');
  await expect(page.getByTestId('vocabulary-synced')).not.toContainText('Synced');
});

test('the This phone row is as tall before the read as after it, and when it fails', async ({
  page,
}) => {
  await expectStableLayout(page, {
    screen: 'stab-states-home-this-phone',
    values: ['loading', 'loaded', 'proxy', 'failed', 'offline'],
    watch: [
      'section-settings-account',
      'account-this-phone',
      'account-sign-out',
      'account-role',
      'account-shared',
    ],
  });
  await reaches(page, 'stab-states-home-this-phone', 'loading');
  await expect(page.getByTestId('account-this-phone')).toContainText('This phone');
  await expect(page.getByTestId('account-this-phone')).not.toContainText('Pixel 8');
  await reaches(page, 'stab-states-home-this-phone', 'loaded');
  await expect(page.getByTestId('account-this-phone')).toContainText('Pixel 8');
  await expect(page.getByTestId('account-this-phone')).toContainText('Its own key since 5 Dec');
  await reaches(page, 'stab-states-home-this-phone', 'failed');
  await expect(page.getByTestId('account-this-phone')).toContainText("Couldn't load details");
  await reaches(page, 'stab-states-home-this-phone', 'offline');
  await expect(page.getByTestId('account-this-phone')).toContainText("Couldn't load details");
});
