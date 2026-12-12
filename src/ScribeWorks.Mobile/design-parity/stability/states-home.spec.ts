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
