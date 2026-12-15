import { expect, test } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright';
import { CorrectionsSectionStory } from './CorrectionsSectionStory';

const get = 'GET /api/admin/corrections';
const put = 'PUT /api/admin/corrections/settings';
const sixWords = '__fixtures__/corrections-page-six-words.json';
const off = 'admin-corrections/corrections-page-off.json';
const on = 'admin-corrections/corrections-page.json';
const nobody = '__fixtures__/corrections-page-nobody.json';
const noCorrections = '__fixtures__/corrections-page-no-corrections.json';

const calls = (page: Page) => page.evaluate(() => (window as unknown as { calls: string[] }).calls);
const puts = async (page: Page) => (await calls(page)).filter((c) => c.startsWith('PUT '));

test('CorrectionsSection_ShowsFiguresFromView', async ({ mount }) => {
  const component = await mount(<CorrectionsSectionStory routes={{ [get]: sixWords }} />);

  await expect(component).toContainText('4 of 11 people have joined');
  await expect(component).toContainText('Speech model misheard');
  await expect(component).toContainText('67% of 318 corrections');
  await expect(component).toContainText('16%, not counted as mistakes');
  const words = component.getByTestId('corrections-words');
  await expect(words).toContainText('First 6 of 48');
  await expect(words.getByRole('rowheader')).toHaveCount(6);
  await expect(words).not.toContainText('Seventh');
  const first = words.getByRole('row', { name: /kubectl/ });
  await expect(first).toContainText('cube control 14');
  await expect(first).toContainText('cube cuttle 5');
  await expect(first).toContainText('queue control 3');
  await expect(component.getByTestId('corrections-model')).toContainText('whisper-small');
  await expect(component.getByTestId('corrections-model')).toContainText('3.5');
  await expect(component.getByTestId('corrections-language')).toContainText('English');
  await expect(component).toContainText('Both tables count only words the speech model misheard.');
  const recordings = component.getByTestId('corrections-recordings');
  await expect(recordings).toContainText('Dev Patel');
  await expect(recordings.getByRole('link')).toHaveCount(0);
});

test('CorrectionsSection_NobodyJoined_ShowsJoinHint', async ({ mount }) => {
  const component = await mount(<CorrectionsSectionStory routes={{ [get]: nobody }} />);

  await expect(component).toContainText('Nobody has joined yet');
  await expect(component).toContainText(
    'People join in their own Settings, under “Improve transcription”, or while setting up the phone app. Their corrections show up here.',
  );
  await expect(component.getByTestId('corrections-words')).toHaveCount(0);
});

test('CorrectionsSection_NoCorrections_ShowsWaitingHint', async ({ mount }) => {
  const component = await mount(<CorrectionsSectionStory routes={{ [get]: noCorrections }} />);

  await expect(component).toContainText('No corrections yet');
  await expect(component).toContainText(
    '4 people have joined. When they fix a word in a transcript, it shows up here.',
  );
});

test('CorrectionsSection_TurnOff_AsksFirst', async ({ mount, page }) => {
  const component = await mount(
    <CorrectionsSectionStory
      routes={{ [get]: on, [put]: off }}
      afterPut={[{ [get]: off, [put]: off }]}
    />,
  );

  await component.getByRole('switch').click();
  const dialog = page.getByRole('alertdialog', { name: 'Turn off for everyone on this server?' });
  await expect(dialog).toContainText('The 4 people who joined can no longer correct words.');
  await expect(dialog).toContainText('If you turn it back on, they count again.');
  expect(await puts(page)).toEqual([]);

  await dialog.getByRole('button', { name: 'Keep it on' }).click();
  expect(await puts(page)).toEqual([]);

  await component.getByRole('switch').click();
  await page.getByRole('button', { name: 'Turn off' }).click();
  await expect(component.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
  await expect(component.getByRole('switch')).toBeFocused();
  const sent = await puts(page);
  expect(sent).toHaveLength(1);
  expect(JSON.parse(sent[0].slice(`${put} `.length))).toEqual({ enabled: false });
});

test('CorrectionsSection_Off_ShowsOffState', async ({ mount }) => {
  const component = await mount(<CorrectionsSectionStory routes={{ [get]: off }} />);

  await expect(component.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
  await expect(component).toContainText('Off since 13 Dec 2026');
  await expect(component).toContainText('Joining is off for this server');
  await expect(component).toContainText(
    'Nobody can correct words, and nobody sees Help improve transcription. The 4 people who joined count again if you turn it back on.',
  );
  await expect(component.getByTestId('corrections-words')).toHaveCount(0);
});

test('CorrectionsSection_AddToServerVocabulary_OpensFormFilledIn', async ({ mount, page }) => {
  const component = await mount(
    <CorrectionsSectionStory
      routes={{
        [get]: sixWords,
        'GET /api/vocabulary/affected': 'vocabulary/affected.json',
        'POST /api/vocabulary': { status: 201, file: 'vocabulary/add-result.json' },
      }}
    />,
  );

  await component
    .getByTestId('corrections-words')
    .getByRole('button', { name: 'Add to server vocabulary' })
    .first()
    .click();
  const dialog = page.getByRole('dialog', { name: 'Add to server vocabulary' });
  await expect(dialog.getByLabel('Write as')).toHaveValue('kubectl');
  await expect(dialog.getByLabel('Heard as')).toHaveValue(
    'cube control, cube cuttle, queue control',
  );

  await dialog.getByRole('button', { name: 'Add word' }).click();
  await expect(dialog).toHaveCount(0);
  const posts = (await calls(page)).filter((c) => c.startsWith('POST '));
  expect(posts).toHaveLength(1);
  const body = JSON.parse(posts[0].slice('POST /api/vocabulary '.length));
  expect(body).toMatchObject({
    list: 'server',
    writeAs: 'kubectl',
    heardAs: ['cube control', 'cube cuttle', 'queue control'],
  });
});

test('CorrectionsSection_InServerVocabulary_ShowsLabelNotButton', async ({ mount }) => {
  const component = await mount(<CorrectionsSectionStory routes={{ [get]: sixWords }} />);

  const postgres = component.getByRole('row', { name: /Postgres/ });
  await expect(postgres).toContainText('In server vocabulary');
  await expect(postgres.getByRole('button')).toHaveCount(0);
  const kubectl = component.getByRole('row', { name: /kubectl/ });
  await expect(kubectl.getByRole('button', { name: 'Add to server vocabulary' })).toBeVisible();
});

const days90 = 'GET /api/admin/corrections?days=90';
const days30 = 'GET /api/admin/corrections?days=30';
const days365 = 'GET /api/admin/corrections?days=365';
const reads = async (page: Page) => (await calls(page)).filter((c) => c.startsWith('GET '));

test('CorrectionsSection_Period_SendsDaysForEachChoice', async ({ mount, page }) => {
  const component = await mount(
    <CorrectionsSectionStory
      routes={{ [days90]: sixWords, [days30]: on, [days365]: noCorrections }}
    />,
  );

  await expect(component.getByTestId('corrections-words')).toContainText('First 6 of 48');
  await component.getByLabel('Period').selectOption({ label: 'Last 30 days' });
  await expect(component.getByTestId('corrections-words')).toContainText('First 1 of 48');
  await component.getByLabel('Period').selectOption({ label: 'Last 12 months' });
  await expect(component).toContainText('No corrections yet');
  expect(await reads(page)).toEqual([
    'GET /api/admin/corrections?days=90',
    'GET /api/admin/corrections?days=30',
    'GET /api/admin/corrections?days=365',
  ]);
});

test('CorrectionsSection_SwitchOffAndOn_KeepsThePeriod', async ({ mount, page }) => {
  const component = await mount(
    <CorrectionsSectionStory
      routes={{ [days90]: sixWords, [days30]: on, [put]: off }}
      afterPut={[
        { [days30]: off, [put]: sixWords },
        { [days30]: on, [put]: sixWords },
      ]}
    />,
  );

  await component.getByLabel('Period').selectOption({ label: 'Last 30 days' });
  await expect(component.getByTestId('corrections-words')).toContainText('First 1 of 48');
  await component.getByRole('switch').click();
  await page.getByRole('button', { name: 'Turn off' }).click();
  await expect(component).toContainText('Joining is off for this server');

  await component.getByRole('switch').click();
  await expect(component.getByTestId('corrections-words')).toContainText('First 1 of 48');
  await expect(component.getByLabel('Period')).toHaveValue('30');
  const all = await calls(page);
  expect(all.filter((c) => c.startsWith('PUT '))).toHaveLength(2);
  expect(all.at(-1)).toBe('GET /api/admin/corrections?days=30');
});

test('CorrectionsSection_SavedButReadFailed_ShowsSwitchAsSavedAndALoadError', async ({ mount }) => {
  const component = await mount(
    <CorrectionsSectionStory
      routes={{ [get]: on, [put]: off }}
      afterPut={[{ [get]: { status: 500 }, [put]: off }]}
    />,
  );

  await component.getByRole('switch').click();
  await component.page().getByRole('button', { name: 'Turn off' }).click();
  await expect(component.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
  await expect(component.getByRole('alert')).toHaveText("Couldn't load this. Try again.");
  await expect(component).not.toContainText("Couldn't save");
});

test('CorrectionsSection_SlowReadBeforeSwitch_DoesNotOverwriteIt', async ({ mount, page }) => {
  const component = await mount(
    <CorrectionsSectionStory
      routes={{ [days90]: on, [days30]: on, [put]: off }}
      afterPut={[{ [days30]: off, [put]: off }]}
      slowFirst={{ [days30]: 800 }}
    />,
  );

  await expect(component.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
  await component.getByLabel('Period').selectOption({ label: 'Last 30 days' });
  await component.getByRole('switch').click();
  await page.getByRole('button', { name: 'Turn off' }).click();
  await expect(component.getByRole('switch')).toHaveAttribute('aria-checked', 'false');

  await page.waitForTimeout(1200);
  await expect(component.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
  await expect(component).toContainText('Joining is off for this server');
});

test('CorrectionsSection_OnePersonOfOne_SaysPerson', async ({ mount }) => {
  const component = await mount(
    <CorrectionsSectionStory routes={{ [get]: '__fixtures__/corrections-page-one-person.json' }} />,
  );

  await expect(component).toContainText('1 of 1 person has joined');
  await expect(component).toContainText('Words changed by the 1 person who joined');
});

test('CorrectionsSection_OnlyFormattingCorrections_LeavesOutEmptyPanels', async ({ mount }) => {
  const component = await mount(
    <CorrectionsSectionStory routes={{ [get]: '__fixtures__/corrections-page-no-words.json' }} />,
  );

  await expect(component).toContainText('Only punctuation or capitals');
  await expect(component.getByTestId('corrections-words')).toHaveCount(0);
  await expect(component.getByTestId('corrections-model')).toHaveCount(0);
  await expect(component.getByTestId('corrections-language')).toHaveCount(0);
});

test('CorrectionsSection_Switch_AnnouncesItsStatus', async ({ mount }) => {
  const component = await mount(<CorrectionsSectionStory routes={{ [get]: on }} />);

  await expect(component.getByRole('switch')).toHaveAccessibleDescription(
    '4 of 11 people have joined',
  );
});

test('CorrectionsSection_Off_WithNoLabel_ShowsNoStatusLine', async ({ mount }) => {
  const component = await mount(
    <CorrectionsSectionStory
      routes={{ [get]: '__fixtures__/corrections-page-off-no-label.json' }}
    />,
  );

  await expect(component.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
  await expect(component.getByRole('switch')).toHaveAccessibleDescription('');
  await expect(component).not.toContainText(/Off since/);
  await expect(component.getByText('Off', { exact: true })).toHaveCount(0);
});

const exportLink = (component: Locator) => component.getByRole('link', { name: 'Export .zip' });

test('CorrectionsSection_WhenExportHasLines_ShowsExportPanel', async ({ mount }) => {
  const component = await mount(<CorrectionsSectionStory routes={{ [get]: on }} />);

  const panel = component.getByTestId('corrections-export');
  await expect(panel).toContainText('Export for testing and training');
  await expect(panel).toContainText('187 corrected lines · 19 min of audio · 4 people');
  await expect(panel).toContainText(
    "Each line has its audio, the words as first written, the corrected words, the language and the speech model. The file has people's voices in it, so keep it somewhere safe.",
  );
  await expect(exportLink(component)).toHaveAttribute(
    'href',
    '/api/admin/corrections/export?days=90',
  );
  await expect(exportLink(component)).toHaveAttribute('download', '');
});

test('CorrectionsSection_WhenPeriodChanges_ExportLinkFollows', async ({ mount }) => {
  const component = await mount(
    <CorrectionsSectionStory routes={{ [days90]: on, [days30]: on }} />,
  );

  await component.getByLabel('Period').selectOption({ label: 'Last 30 days' });
  await expect(exportLink(component)).toHaveAttribute(
    'href',
    '/api/admin/corrections/export?days=30',
  );
});

test('CorrectionsSection_WhenNoExportLines_HidesExportPanel', async ({ mount }) => {
  const component = await mount(<CorrectionsSectionStory routes={{ [get]: sixWords }} />);

  await expect(component).toContainText('Speech model misheard');
  await expect(component.getByTestId('corrections-export')).toHaveCount(0);
});

test('CorrectionsSection_WhenOff_HidesExportPanel', async ({ mount }) => {
  const component = await mount(<CorrectionsSectionStory routes={{ [get]: off }} />);

  await expect(component).toContainText('Joining is off for this server');
  await expect(component.getByTestId('corrections-export')).toHaveCount(0);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`corrections export panel (${scheme})`, async ({ mount, page }) => {
    await page.setViewportSize({ width: 1100, height: 900 });
    await page.emulateMedia({ colorScheme: scheme });
    const component = await mount(<CorrectionsSectionStory routes={{ [get]: on }} />);
    const panel = component.getByTestId('corrections-export');
    await expect(panel).toBeVisible();
    await expect(panel).toHaveScreenshot(`corrections-export-${scheme}.png`);
  });
}

test('CorrectionsSection_WhenExportDownloaded_ReadsThePageAgain', async ({ mount, page }) => {
  await page.route('**/api/admin/corrections/export*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/zip', body: '' }),
  );
  const component = await mount(<CorrectionsSectionStory routes={{ [get]: on }} afterPut={[]} />);

  await exportLink(component).click();

  await expect.poll(async () => (await reads(page)).length).toBe(2);
});
