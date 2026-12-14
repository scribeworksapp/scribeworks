import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { ImproveTranscriptionSectionStory } from './ImproveTranscriptionSectionStory';

const joined = 'improve-transcription/improve-transcription.json';
const noAudio = 'improve-transcription/improve-transcription-no-audio.json';
const get = 'GET /api/settings/improve-transcription';
const put = 'PUT /api/settings/improve-transcription';

const notJoined = 'improve-transcription/improve-transcription-not-joined.json';
const off = 'improve-transcription/improve-transcription-off.json';

const calls = (page: Page) => page.evaluate(() => (window as unknown as { calls: string[] }).calls);
const puts = async (page: Page) => (await calls(page)).filter((c) => c.startsWith('PUT '));

test('ImproveTranscriptionSection_NotJoined_ShowsFivePointsAndOffSwitch', async ({ mount }) => {
  const component = await mount(<ImproveTranscriptionSectionStory routes={{ [get]: notJoined }} />);

  const points = component.getByTestId('improve-points').getByRole('listitem');
  await expect(points).toHaveCount(5);
  await expect(points.nth(0)).toContainText('You can correct words on the web');
  await expect(points.nth(4)).toContainText("Other people's voices are in your recordings too");
  const toggle = component.getByRole('switch', { name: 'Help improve transcription' });
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await expect(component).toContainText('Off. You can turn it off again at any time.');
});

test('ImproveTranscriptionSection_TurnOn_CallsPutOnlyAfterTurnOn', async ({ mount, page }) => {
  const component = await mount(
    <ImproveTranscriptionSectionStory routes={{ [get]: notJoined, [put]: joined }} />,
  );

  await component.getByRole('switch').click();
  const dialog = page.getByRole('dialog', { name: 'Help improve transcription' });
  await expect(dialog.getByRole('button', { name: 'Turn on' })).toBeVisible();
  expect(await puts(page)).toEqual([]);

  await dialog.getByRole('button', { name: 'Not now' }).click();
  await expect(dialog).toHaveCount(0);
  expect(await puts(page)).toEqual([]);

  await component.getByRole('switch').click();
  await page.getByRole('button', { name: 'Turn on' }).click();
  await expect(component.getByText('On since 13 Dec 2026')).toBeVisible();
  const sent = await puts(page);
  expect(sent).toHaveLength(1);
  expect(JSON.parse(sent[0].slice(`${put} `.length))).toEqual({ joined: true });
});

test('ImproveTranscriptionSection_Joined_ShowsSinceLabelAndHowToStart', async ({ mount }) => {
  const component = await mount(<ImproveTranscriptionSectionStory routes={{ [get]: joined }} />);

  await expect(component.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
  await expect(component).toContainText('On since 13 Dec 2026');
  await expect(component).toContainText(
    'To fix a word, open one of your recordings, select the word and choose Correct.',
  );
  await expect(component.getByTestId('improve-points')).toHaveCount(0);
});

test('ImproveTranscriptionSection_TurnOff_AsksFirst', async ({ mount, page }) => {
  const component = await mount(
    <ImproveTranscriptionSectionStory routes={{ [get]: joined, [put]: notJoined }} />,
  );

  await component.getByRole('switch').click();
  const dialog = page.getByRole('alertdialog', { name: 'Stop helping improve transcription?' });
  await expect(dialog).toContainText('The words you corrected stay corrected in your transcripts.');
  expect(await puts(page)).toEqual([]);

  await dialog.getByRole('button', { name: 'Keep it on' }).click();
  expect(await puts(page)).toEqual([]);
  await expect(component.getByRole('switch')).toHaveAttribute('aria-checked', 'true');

  await component.getByRole('switch').click();
  await page.getByRole('button', { name: 'Turn off' }).click();
  await expect(component.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
  const sent = await puts(page);
  expect(sent).toHaveLength(1);
  expect(JSON.parse(sent[0].slice(`${put} `.length))).toEqual({ joined: false });
});

test('ImproveTranscriptionSection_NoAudio_ExplainsAndDisablesSwitch', async ({ mount, page }) => {
  const component = await mount(<ImproveTranscriptionSectionStory routes={{ [get]: noAudio }} />);

  await expect(component.getByRole('switch')).toBeDisabled();
  await expect(component).toContainText(
    'Needs at least one recording with its audio on this server',
  );
  await expect(component).toContainText(
    'None of your recordings has audio here. On your phone, turn on Upload audio in Settings › Processing & upload.',
  );
  await expect(component.getByTestId('improve-points')).toHaveCount(0);
  expect(await puts(page)).toEqual([]);
});

test('ImproveTranscriptionSection_NoAudioConflict_ShowsNoAudioState', async ({ mount, page }) => {
  const component = await mount(
    <ImproveTranscriptionSectionStory
      routes={{
        [get]: notJoined,
        [put]: { status: 409, file: 'improve-transcription/error-no-audio-on-server.json' },
      }}
      afterPut={{ [get]: noAudio }}
    />,
  );

  await component.getByRole('switch').click();
  await page.getByRole('button', { name: 'Turn on' }).click();

  await expect(component.getByRole('switch')).toBeDisabled();
  await expect(component).toContainText(
    'Needs at least one recording with its audio on this server',
  );
  await expect(component).toContainText('None of your recordings has audio here.');
  await expect(component.getByRole('alert')).toHaveCount(0);
  await expect(page.getByText('no_audio_on_server')).toHaveCount(0);
});

test('ImproveTranscriptionSection_ServerSwitchOffConflict_ShowsNothing', async ({
  mount,
  page,
}) => {
  const component = await mount(
    <ImproveTranscriptionSectionStory
      routes={{
        [get]: notJoined,
        [put]: { status: 409, file: 'improve-transcription/error-improve-transcription-off.json' },
      }}
      afterPut={{ [get]: off }}
    />,
  );

  await component.getByRole('switch').click();
  await page.getByRole('button', { name: 'Turn on' }).click();

  await expect(page.getByRole('switch')).toHaveCount(0);
  await expect(page.getByText('Help improve transcription')).toHaveCount(0);
  await expect(page.getByText('improve_transcription_off')).toHaveCount(0);
});

test('ImproveTranscriptionSection_ShownFalse_RendersNothing', async ({ mount, page }) => {
  await mount(<ImproveTranscriptionSectionStory routes={{ [get]: off }} />);

  await expect(page.getByText('Loading…')).toHaveCount(0);
  await expect(page.getByRole('switch')).toHaveCount(0);
  await expect(page.getByText('Help improve transcription')).toHaveCount(0);
});

test('ImproveTranscriptionSection_OtherFailure_ShowsFixedSentence', async ({ mount, page }) => {
  const component = await mount(
    <ImproveTranscriptionSectionStory
      routes={{ [get]: notJoined, [put]: { status: 500, file: '__fixtures__/error-boom.json' } }}
    />,
  );

  await component.getByRole('switch').click();
  await page.getByRole('button', { name: 'Turn on' }).click();

  await expect(component.getByRole('alert')).toHaveText("Couldn't save. Try again.");
});
