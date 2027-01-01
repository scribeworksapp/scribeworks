import { expect, test } from '@playwright/experimental-ct-react';
import type { MountResult } from '@playwright/experimental-ct-react';
import { readFileSync } from 'node:fs';
import type { Locator, Page } from 'playwright';
import { BackupsSectionStory } from './BackupsSectionStory';

const golden = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`../../../../../contracts/backups/${name}.json`, import.meta.url), 'utf8'),
  ) as Record<string, string>;
const previewRefused = golden('preview-refused');
const folderRequest = golden('settings-request');
const s3Request = golden('settings-request-s3');
const errorField = golden('error-field');
const testFailed = golden('test-failed');
const testOk = golden('test-ok');
const testRequest = golden('test-request');

const admin = '/api/admin/backups';
const SAVE = `PUT ${admin}/settings`;
const TEST = `POST ${admin}/test`;
const PREVIEW = `GET ${admin}/schedule-preview`;
const NOT_SET_UP = 'backups/page-not-set-up.json';

const calls = (page: Page) => page.evaluate(() => (window as unknown as { calls: string[] }).calls);
const release = (page: Page) =>
  page.evaluate(() => (window as unknown as { release: () => void }).release());

// The bodies sent to one route, in order.
const bodies = async (page: Page, route: string) =>
  (await calls(page))
    .filter((call) => call.startsWith(`${route} `))
    .map((call) => JSON.parse(call.slice(route.length + 1)) as unknown);

const box = (component: MountResult, name: string) =>
  component.getByRole('textbox', { name, exact: true });
const save = (component: MountResult) => component.getByRole('button', { name: 'Save' });
const backUpNow = (component: MountResult) =>
  component.getByRole('button', { name: 'Back up now' });

// A clock that moves only when the spec says so.
async function stopClock(page: Page) {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
}

test('Save_FolderFromNothing_SendsTheWholeShape', async ({ mount, page }) => {
  const component = await mount(<BackupsSectionStory reads={[NOT_SET_UP]} />);
  await expect(component.getByText('Not saved yet')).toBeVisible();
  await expect(component.getByText(/Write the passphrase down/)).toBeVisible();

  await box(component, 'Folder path').fill('/mnt/share/scribeworks-backups');
  await box(component, 'Passphrase').fill('correct horse battery staple');
  await box(component, 'Type it again').fill('correct horse battery staple');
  await save(component).click();

  await expect.poll(() => bodies(page, SAVE)).toEqual([folderRequest]);
  // The page now shows what the server answered, with nothing left to type.
  await expect(component.getByText('Saved 30 Dec 2026, 09:12 UTC')).toBeVisible();
  await expect(component.getByText('Passphrase 2 is in use.')).toBeVisible();
  await expect(box(component, 'Bucket')).toHaveValue('acme-backups');
  await component.getByRole('button', { name: 'Change passphrase' }).click();
  await expect(box(component, 'New passphrase')).toHaveValue('');
  await expect(box(component, 'Type it again')).toHaveValue('');
});

test('Save_S3WithTheSavedSecret_SendsTheShapeWithNoSecrets', async ({ mount, page }) => {
  const component = await mount(<BackupsSectionStory />);
  await expect(box(component, 'Secret key')).toHaveAttribute(
    'placeholder',
    'Saved. Type to replace it.',
  );

  await save(component).click();

  await expect.poll(() => bodies(page, SAVE)).toEqual([{ ...s3Request, secretKey: null }]);
});

test('Save_EmptyFields_AreSentAsNull', async ({ mount, page }) => {
  const component = await mount(<BackupsSectionStory />);

  await box(component, 'Region').fill('');
  await component.getByRole('spinbutton', { name: 'Backups to keep' }).fill('');
  await save(component).click();

  await expect
    .poll(() => bodies(page, SAVE))
    .toEqual([{ ...s3Request, secretKey: null, region: null, keepCount: null }]);
});

test('Save_FieldRefused_ShowsItUnderTheFieldAndFocusesIt', async ({ mount }) => {
  const component = await mount(
    <BackupsSectionStory
      reads={[NOT_SET_UP]}
      routes={{ [SAVE]: { status: 400, file: 'backups/error-field.json' } }}
    />,
  );
  const folder = box(component, 'Folder path');
  await folder.fill('/data/blobs/backups');

  await save(component).click();

  await expect(folder).toBeFocused();
  await expect(folder).toHaveAttribute('aria-invalid', 'true');
  await expect(folder).toHaveAccessibleDescription(new RegExp(errorField.error));
  await expect(component.getByText(errorField.error)).toHaveCount(1);
  await expect(folder).toHaveValue('/data/blobs/backups');
  await expect(component.getByText('Unsaved changes')).toBeVisible();
  await folder.fill('/mnt/share/b');
  await expect(component.getByText(errorField.error)).toHaveCount(0);
});

test('Save_RefusedWithoutAField_SaysSoBesideSave', async ({ mount }) => {
  const component = await mount(
    <BackupsSectionStory routes={{ [SAVE]: { status: 409, file: 'backups/error-busy.json' } }} />,
  );
  await box(component, 'Bucket').fill('other');

  await save(component).click();

  await expect(component.getByRole('alert')).toHaveText('A backup is already running.');
  await expect(box(component, 'Bucket')).toHaveValue('other');
});

test('TestConnection_Typed_SendsItAndShowsTheAnswerUntilEdited', async ({ mount, page }) => {
  const component = await mount(<BackupsSectionStory />);
  await box(component, 'Secret key').fill('example-secret-key');

  await component.getByRole('button', { name: 'Test connection' }).click();

  await expect(component.getByText(testOk.message)).toHaveClass(/text-ok/);
  expect(await bodies(page, TEST)).toEqual([testRequest]);
  await box(component, 'Bucket').fill('other');
  await expect(component.getByText(testOk.message)).toHaveCount(0);
});

test('TestConnection_Failed_ShowsTheMessageInRed', async ({ mount }) => {
  const component = await mount(
    <BackupsSectionStory routes={{ [TEST]: 'backups/test-failed.json' }} />,
  );

  await component.getByRole('button', { name: 'Test connection' }).click();

  await expect(component.getByText(testFailed.message)).toHaveClass(/text-danger/);
});

test('Times_Changed_AsksAfterAPauseAndDropsALateAnswer', async ({ mount, page }) => {
  await stopClock(page);
  const component = await mount(<BackupsSectionStory />);
  const times = box(component, 'Times (cron, UTC)');
  await expect(times).toHaveValue('0 2 * * *');
  // The first preview is held until the spec lets it go; the second answers at once.
  await page.evaluate((refused) => {
    const held = window as unknown as { releasePreview: () => void; previews: number };
    held.previews = 0;
    const stubbed = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      if (!String(input).includes('schedule-preview')) return stubbed(input, init);
      if (held.previews++ > 0) return stubbed(input, init);
      return new Promise<Response>((resolve) => {
        held.releasePreview = () => resolve(Response.json(refused));
      });
    };
  }, previewRefused);
  const previews = () => page.evaluate(() => (window as unknown as { previews: number }).previews);

  await times.fill('*/10 * * * *');
  expect(await previews()).toBe(0);
  await page.clock.runFor(500);
  await expect.poll(previews).toBe(1);
  await component.getByRole('button', { name: 'Every 6 hours' }).click();
  await expect(times).toHaveValue('0 */6 * * *');
  await page.clock.runFor(500);
  await expect.poll(previews).toBe(2);
  await page.evaluate(() => (window as unknown as { releasePreview: () => void }).releasePreview());
  await page.waitForTimeout(200);

  await expect(component.getByText(previewRefused.error)).toHaveCount(0);
  await expect(component.getByRole('list', { name: 'Next backups' })).toBeVisible();
});

test('Schedule_SwitchedOff_HasNoNextBackups', async ({ mount, page }) => {
  const component = await mount(<BackupsSectionStory />);
  await expect(component.getByRole('list', { name: 'Next backups' })).toBeVisible();

  await component.getByRole('switch', { name: 'Schedule' }).click();

  await expect(component.getByText('None.')).toBeVisible();
  await expect(component.getByText(/^Off\./)).toBeVisible();
  await save(component).click();
  await expect
    .poll(() => bodies(page, SAVE))
    .toEqual([{ ...s3Request, secretKey: null, enabled: false }]);
});

test('Times_Refused_ShowsTheServerReasonUnderTheField', async ({ mount }) => {
  const component = await mount(
    <BackupsSectionStory routes={{ [PREVIEW]: 'backups/preview-refused.json' }} />,
  );
  const times = box(component, 'Times (cron, UTC)');

  await times.fill('*/10 * * * *');

  await expect(times).toHaveAccessibleDescription(previewRefused.error);
  await expect(component.getByText('None.')).toBeVisible();
});

test('Passphrases_Different_BlockSave', async ({ mount, page }) => {
  const component = await mount(<BackupsSectionStory />);
  await component.getByRole('button', { name: 'Change passphrase' }).click();
  await expect(component.getByText(/Keep passphrase 2 as well/)).toBeVisible();

  await box(component, 'New passphrase').fill('one long passphrase');
  await expect(save(component)).toBeDisabled();
  await box(component, 'Type it again').fill('another one');
  await box(component, 'Type it again').press('Tab');
  await expect(component.getByText('The two passphrases are not the same.')).toBeVisible();
  await box(component, 'Type it again').press('Enter');
  expect(await bodies(page, SAVE)).toEqual([]);

  await component.getByRole('button', { name: 'Keep the current one' }).click();
  await expect(component.getByText('Passphrase 2 is in use.')).toBeVisible();
  await expect(save(component)).toBeEnabled();
  await expect(component.getByText('Saved 30 Dec 2026, 09:12 UTC')).toBeVisible();
});

test('Unreadable_Page_AsksForThePassphraseAndTheSecretAgain', async ({ mount }) => {
  const component = await mount(<BackupsSectionStory reads={['backups/page-unreadable.json']} />);

  await expect(component.getByText(/Write the passphrase down/)).toBeVisible();
  await expect(box(component, 'Passphrase')).toBeVisible();
  await expect(box(component, 'Secret key')).toHaveAttribute('placeholder', 'Enter it again');
});

test('Typing_ReReadWhileRunning_IsKept', async ({ mount, page }) => {
  await stopClock(page);
  const component = await mount(<BackupsSectionStory reads={['backups/page-running.json']} />);
  const folder = box(component, 'Folder path');

  await folder.fill('/typed');
  await page.clock.runFor(3000);
  await expect.poll(() => calls(page)).toHaveLength(2);
  await page.waitForTimeout(200);

  await expect(folder).toHaveValue('/typed');
  await expect(component.getByText('Unsaved changes')).toBeVisible();
});

test('Save_SlowReReadAnswersAfter_KeepsTheSavedView', async ({ mount, page }) => {
  await stopClock(page);
  const component = await mount(
    <BackupsSectionStory reads={['backups/page-running.json']} holdRead={1} />,
  );
  const pill = component.getByTestId('backups-pill');
  await expect(pill).toHaveText('Backing up now');
  await page.clock.runFor(3000);
  await expect.poll(() => calls(page)).toHaveLength(2);

  await save(component).click();
  await expect(pill).toHaveText('Healthy');
  await release(page);
  await page.waitForTimeout(200);

  await expect(pill).toHaveText('Healthy');
});

test('BackUpNow_UnsavedTyping_IsOffUntilTypedBack', async ({ mount }) => {
  const component = await mount(<BackupsSectionStory />);
  await expect(backUpNow(component)).toBeEnabled();

  await box(component, 'Bucket').fill('other');
  await expect(backUpNow(component)).toBeDisabled();
  await box(component, 'Bucket').fill('acme-backups');

  await expect(backUpNow(component)).toBeEnabled();
});

test('BackUpNow_Busy_ReadsThePageAgainAndForgetsTheMessageWhenDone', async ({ mount, page }) => {
  await stopClock(page);
  const component = await mount(
    <BackupsSectionStory
      reads={['backups/page.json', 'backups/page-running.json', 'backups/page.json']}
      routes={{ [`POST ${admin}/run`]: { status: 409, file: 'backups/error-busy.json' } }}
    />,
  );

  await backUpNow(component).click();

  await expect(component.getByTestId('backups-pill')).toHaveText('Backing up now');
  await expect(component.getByRole('alert')).toHaveText('A backup is already running.');
  await expect(backUpNow(component)).toBeDisabled();
  await page.clock.runFor(3000);
  await expect(component.getByTestId('backups-pill')).toHaveText('Healthy');
  await expect(component.getByRole('alert')).toHaveCount(0);
});

test('History_And_Status_AreNamedForScreenReaders', async ({ mount }) => {
  const component = await mount(<BackupsSectionStory />);

  await expect(component.getByRole('table', { name: 'History' })).toBeVisible();
  await expect(component.getByRole('columnheader', { name: 'Audio copied' })).toHaveAttribute(
    'scope',
    'col',
  );
  await expect(component.getByRole('status').filter({ hasText: 'Last backup' })).toBeVisible();
});

test('Form_Keyboard_ChoosesTypesAndSaves', async ({ mount, page }) => {
  const component = await mount(<BackupsSectionStory />);
  await component.getByRole('radio', { name: 'S3 bucket' }).focus();

  await page.keyboard.press('ArrowRight');
  await expect(component.getByRole('radio', { name: 'Folder' })).toBeChecked();
  await page.keyboard.press('Tab');
  await expect(box(component, 'Folder path')).toBeFocused();
  await page.keyboard.type('/mnt/share/b');
  await component.getByRole('switch', { name: 'Schedule' }).focus();
  await page.keyboard.press('Space');
  await component.getByRole('checkbox', { name: 'Copy audio recordings' }).focus();
  await page.keyboard.press('Space');
  await component.getByRole('spinbutton', { name: 'Backups to keep' }).focus();
  await page.keyboard.press('Enter');

  await expect
    .poll(() => bodies(page, SAVE))
    .toEqual([
      {
        ...folderRequest,
        folderPath: '/mnt/share/b',
        enabled: false,
        includeAudio: false,
        passphrase: null,
      },
    ]);
});

test('Audio_NotInAFolder_HasNoCheckbox', async ({ mount }) => {
  const component = await mount(
    <BackupsSectionStory reads={['backups/page-s3-audio-failed.json']} />,
  );

  await expect(component.getByRole('switch', { name: 'Schedule' })).toBeVisible();
  await expect(component.getByRole('checkbox', { name: 'Copy audio recordings' })).toHaveCount(0);
});

for (const width of [390, 888]) {
  test(`Form_Width${width}_NeverScrollsSideways`, async ({ mount, page }) => {
    await page.setViewportSize({ width, height: 844 });
    const component = await mount(<BackupsSectionStory />);
    await expect(box(component, 'Bucket')).toBeVisible();

    const bucket = (await box(component, 'Bucket').boundingBox())!;
    const prefix = (await box(component, 'Folder in the bucket').boundingBox())!;

    expect(prefix.y > bucket.y).toBe(width < 640);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  });
}

// Keeps the answer to the first request of a route back until the spec calls window.answer().
async function holdAnswer(page: Page, route: string, instead?: { status: number; body: object }) {
  await page.evaluate(
    ([route, instead]) => {
      const held = window as unknown as { answer: () => void };
      const stubbed = globalThis.fetch;
      let first = true;
      globalThis.fetch = (input, init) => {
        const answer = stubbed(input, init);
        if (!first || `${init?.method ?? 'GET'} ${String(input)}` !== route) return answer;
        first = false;
        return new Promise<Response>((resolve) => {
          held.answer = () =>
            instead
              ? resolve(Response.json(instead.body, { status: instead.status }))
              : void answer.then(resolve);
        });
      };
    },
    [route, instead] as const,
  );
}

const answer = (page: Page) =>
  page.evaluate(() => (window as unknown as { answer: () => void }).answer());

test('Provider_Left_TakesItsFieldErrorWithIt_Folder', async ({ mount }) => {
  const component = await mount(
    <BackupsSectionStory
      reads={[NOT_SET_UP]}
      routes={{ [SAVE]: { status: 400, file: 'backups/error-field.json' } }}
    />,
  );
  await save(component).click();
  await expect(component.getByText(errorField.error)).toBeVisible();

  await component.getByRole('radio', { name: 'S3 bucket' }).check();

  await expect(component.getByText(errorField.error)).toHaveCount(0);
});

test('Provider_Left_TakesItsFieldErrorWithIt_S3', async ({ mount, page }) => {
  const component = await mount(<BackupsSectionStory />);
  await holdAnswer(page, SAVE, {
    status: 400,
    body: { error: 'No such bucket.', field: 'bucket' },
  });
  await save(component).click();
  await answer(page);
  await expect(component.getByText('No such bucket.')).toBeVisible();

  await component.getByRole('radio', { name: 'Folder' }).check();

  await expect(component.getByText('No such bucket.')).toHaveCount(0);
});

test('Save_Running_KeepsTheFormOffAndGivesTheFocusBack', async ({ mount, page }) => {
  const component = await mount(<BackupsSectionStory />);
  await holdAnswer(page, SAVE);
  const keep = component.getByRole('spinbutton', { name: 'Backups to keep' });
  await keep.fill('15');
  await keep.press('Enter');

  await expect(keep).toBeDisabled();
  await expect(box(component, 'Bucket')).toBeDisabled();
  await expect(component.getByRole('switch', { name: 'Schedule' })).toBeDisabled();
  await expect(save(component)).toBeDisabled();
  await expect(component.getByRole('status').filter({ hasText: 'Saving' })).toBeVisible();
  await answer(page);

  await expect(keep).toBeEnabled();
  await expect(keep).toBeFocused();
  await expect(component.getByRole('status').filter({ hasText: 'Saved 30 Dec' })).toBeVisible();
});

test('TestConnection_AnswerAfterAnEdit_IsDropped', async ({ mount, page }) => {
  const component = await mount(<BackupsSectionStory />);
  await holdAnswer(page, TEST);
  await component.getByRole('button', { name: 'Test connection' }).click();

  await box(component, 'Bucket').fill('other');
  await answer(page);
  await page.waitForTimeout(200);

  await expect(component.getByText(testOk.message)).toHaveCount(0);
});

test('Save_PassphraseRefused_OpensItsFieldsAndFocusesIt', async ({ mount, page }) => {
  const component = await mount(<BackupsSectionStory />);
  await holdAnswer(page, SAVE, {
    status: 400,
    body: { error: 'Enter a passphrase.', field: 'passphrase' },
  });
  await save(component).click();
  await answer(page);

  await expect(box(component, 'New passphrase')).toBeFocused();
  await expect(box(component, 'New passphrase')).toHaveAccessibleDescription('Enter a passphrase.');
});

test('Passphrase_ChangeAndKeep_MoveTheFocus', async ({ mount }) => {
  const component = await mount(<BackupsSectionStory />);

  await component.getByRole('button', { name: 'Change passphrase' }).click();
  await expect(box(component, 'New passphrase')).toBeFocused();
  await component.getByRole('button', { name: 'Keep the current one' }).click();

  await expect(component.getByRole('button', { name: 'Change passphrase' })).toBeFocused();
});

test('Passphrases_StillBeingTyped_AreNotCalledDifferent', async ({ mount }) => {
  const component = await mount(<BackupsSectionStory reads={[NOT_SET_UP]} />);
  const message = component.getByText('The two passphrases are not the same.');
  await box(component, 'Passphrase').fill('abcdefgh');

  await box(component, 'Type it again').fill('abc');
  await expect(save(component)).toBeDisabled();
  await expect(message).toHaveCount(0);
  await box(component, 'Type it again').fill('abcdefgX');

  await expect(message).toBeVisible();
});

test('Times_PreviewFails_TheOldWordsAndDatesGo', async ({ mount }) => {
  const component = await mount(<BackupsSectionStory routes={{ [PREVIEW]: { status: 500 } }} />);
  await expect(component.getByText('At 02:00', { exact: true })).toBeVisible();

  await component.getByRole('button', { name: 'Sundays at 02:00' }).click();

  await expect(box(component, 'Times (cron, UTC)')).toHaveValue('0 2 * * 0');
  await expect(component.getByText('At 02:00', { exact: true })).toHaveCount(0);
  await expect(component.getByRole('list', { name: 'Next backups' })).toHaveCount(0);
  await expect(component.getByText('None.')).toHaveCount(0);
});

test('Secrets_AreNeverFilledInByTheBrowser', async ({ mount }) => {
  const component = await mount(<BackupsSectionStory reads={['backups/page-unreadable.json']} />);

  for (const name of ['Secret key', 'Passphrase', 'Type it again'])
    await expect(box(component, name)).toHaveAttribute('autocomplete', 'new-password');
});

test('Save_KeepCountNotWhole_IsSentAsNull', async ({ mount, page }) => {
  const component = await mount(<BackupsSectionStory />);

  await component.getByRole('spinbutton', { name: 'Backups to keep' }).fill('1.5');
  await save(component).click();

  await expect
    .poll(() => bodies(page, SAVE))
    .toEqual([{ ...s3Request, secretKey: null, keepCount: null }]);
});

test('Columns_NarrowPageInAWideWindow_Stack', async ({ mount, page }) => {
  await page.setViewportSize({ width: 900, height: 844 });
  const component = await mount(
    <div style={{ width: 600 }}>
      <BackupsSectionStory />
    </div>,
  );
  await expect(box(component, 'Bucket')).toBeVisible();

  const top = async (locator: Locator) => (await locator.boundingBox())!.y;

  expect(await top(box(component, 'Folder in the bucket'))).toBeGreaterThan(
    await top(box(component, 'Bucket')),
  );
  const row = component.getByTestId('backups-coverage').getByRole('listitem').first();
  expect(await top(row.getByText('Included', { exact: true }))).toBeGreaterThan(
    (await top(row.getByText('Database', { exact: true }))) + 10,
  );
});
