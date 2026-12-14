import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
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
  await expect(words.getByRole('row')).toHaveCount(7);
  await expect(words).not.toContainText('Seventh');
  const first = words.getByRole('row').nth(1);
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
  const component = await mount(<CorrectionsSectionStory routes={{ [get]: on, [put]: off }} />);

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
