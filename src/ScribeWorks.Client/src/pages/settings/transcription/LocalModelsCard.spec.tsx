import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { pushLive } from '../../../test-support/live';
import { TranscriptionSectionStory } from './TranscriptionSectionStory';

const admin = '/api/admin/transcription';
const parakeet = 'parakeet-tdt-0.6b-v3-int8';
const bigWhisper = 'whisper-large-v3-int8';

const calls = (page: Page) => page.evaluate(() => (window as unknown as { calls: string[] }).calls);
const writes = async (page: Page) => (await calls(page)).filter((c) => !c.startsWith('GET'));

type Rule = { key: string; edit?: string; hold?: boolean };

// Wraps the story's stubbed fetch. A rule matches "METHOD path". `edit` is the source of a function that changes the
// golden answer; `hold` keeps the answer back until window.releaseHeld() is called.
async function intercept(page: Page, rule: Rule) {
  await page.evaluate((r) => {
    const w = window as unknown as { releaseHeld?: () => void; held?: (() => void)[] };
    w.held ??= [];
    w.releaseHeld ??= () => w.held?.splice(0).forEach((f) => f());
    const inner = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const response = await inner(input, init);
      const url = new URL(typeof input === 'string' ? input : (input as Request).url, 'http://x');
      if (`${(init?.method ?? 'GET').toUpperCase()} ${url.pathname}` !== r.key) return response;
      let out = response;
      if (r.edit) {
        const body = (await response.json()) as unknown;
        const edited = (new Function(`return (${r.edit})`)() as (v: unknown) => unknown)(body);
        out = new Response(JSON.stringify(edited), {
          status: response.status,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (r.hold) await new Promise<void>((done) => w.held?.push(done));
      return out;
    };
  }, rule);
}

// Waits until a held answer has reached the hold, then lets it through.
async function release(page: Page) {
  await page.waitForFunction(
    () => ((window as unknown as { held?: unknown[] }).held?.length ?? 0) > 0,
  );
  await page.evaluate(() => (window as unknown as { releaseHeld: () => void }).releaseHeld());
}

const row = (
  component: { getByTestId: (id: string) => ReturnType<Page['getByTestId']> },
  id: string,
) => component.getByTestId(`local-model-${id}`);

test('Switch_Click_PutsAndShowsTheServersAnswer', async ({ mount, page }) => {
  const component = await mount(<TranscriptionSectionStory />);
  const toggle = component.getByRole('switch', { name: 'Server transcription' });
  await expect(toggle).toBeChecked();
  await intercept(page, {
    key: `PUT ${admin}/enabled`,
    edit: `v => ({ ...v, enabled: false, enabledNote: 'Off. Phones show no server choice.' })`,
    hold: true,
  });

  await toggle.click();
  await expect(toggle).toBeDisabled();
  await expect(component.getByText('Saving…')).toBeVisible();
  await release(page);

  await expect(toggle).not.toBeChecked();
  await expect(toggle).toBeEnabled();
  await expect(component.getByText('Off. Phones show no server choice.')).toBeVisible();
  expect(await writes(page)).toEqual([`PUT ${admin}/enabled {"enabled":false}`]);
});

test('Switch_PutFails_ShowsAReadableErrorAndKeepsTheState', async ({ mount }) => {
  const component = await mount(
    <TranscriptionSectionStory routes={{ [`PUT ${admin}/enabled`]: { status: 500 } }} />,
  );
  const toggle = component.getByRole('switch', { name: 'Server transcription' });

  await toggle.click();

  await expect(component.getByRole('alert')).toHaveText('That did not work. Try again.');
  await expect(toggle).toBeChecked();
  await expect(toggle).toBeEnabled();
});

test('Stats_ComeFromTheServer', async ({ mount }) => {
  const component = await mount(<TranscriptionSectionStory />);
  const stats = component.getByTestId('transcription-stats');
  await expect(stats).toContainText('Running: 1');
  await expect(stats).toContainText('Waiting: 2');
  await expect(stats).toContainText('Last 7 days: 14 recordings · 9 h 20 min of audio');
  await expect(stats).toContainText('Failed: 0');
});

test('Download_Click_ShowsStartingThenAPercent', async ({ mount, page }) => {
  const component = await mount(
    <TranscriptionSectionStory
      routes={{
        [`POST ${admin}/local/${bigWhisper}/download`]: {
          status: 202,
          file: 'transcription/admin.json',
        },
      }}
    />,
  );
  const target = row(component, bigWhisper);
  await intercept(page, {
    key: `POST ${admin}/local/${bigWhisper}/download`,
    edit: `v => { const m = v.localModels.find(x => x.id === '${bigWhisper}'); m.place = 'downloading'; m.progressPct = 42; return v; }`,
    hold: true,
  });

  await target.getByRole('button', { name: `Download Whisper large-v3 · int8` }).click();
  await expect(target.getByRole('button', { name: /Download/ })).toBeDisabled();
  await expect(target.getByText('Starting…')).toBeVisible();
  await release(page);

  await expect(target.getByTestId('download-percent')).toHaveText('42%');
  await expect(target.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '42');
});

test('Download_Fails_ShowsTheErrorInTheRowAndAllowsAnotherTry', async ({ mount }) => {
  const component = await mount(
    <TranscriptionSectionStory
      routes={{ [`POST ${admin}/local/${bigWhisper}/download`]: { status: 500 } }}
    />,
  );
  const target = row(component, bigWhisper);

  await target.getByRole('button', { name: 'Download Whisper large-v3 · int8' }).click();

  await expect(target.getByRole('alert')).toHaveText('That did not work. Try again.');
  await expect(target.getByRole('button', { name: /Download/ })).toBeEnabled();
});

test('GreyedRow_CheckboxIsDisabledWithTheReason', async ({ mount }) => {
  const component = await mount(
    <TranscriptionSectionStory
      routes={{ [`GET ${admin}`]: 'transcription/admin-small-server.json' }}
    />,
  );
  const checkbox = component.getByRole('checkbox', { name: 'Offer Whisper large-v3 · int8' });

  await expect(checkbox).toBeDisabled();
  await expect(checkbox).toHaveAccessibleDescription('Needs 3.5 GB; this server has 1.5 GB.');
  await expect(component.getByTestId('transcription-memory')).toHaveText('1.5 GB on this server');
  await expect(component.getByText('This server has no model bucket')).toBeVisible();
});

test('Offer_Click_PutsTheRefAndTheNewState', async ({ mount, page }) => {
  const component = await mount(<TranscriptionSectionStory />);
  await intercept(page, {
    key: `PUT ${admin}/offer`,
    edit: `v => { v.localModels.find(x => x.id === '${parakeet}').offered = true; return v; }`,
  });
  const checkbox = component.getByRole('checkbox', { name: 'Offer Parakeet TDT 0.6B v3 · int8' });

  await checkbox.click();

  await expect(checkbox).toBeChecked();
  expect(await writes(page)).toEqual([
    `PUT ${admin}/offer {"ref":"local/${parakeet}","offered":true}`,
  ]);
});

test('Default_Pick_PutsTheRef', async ({ mount, page }) => {
  const component = await mount(<TranscriptionSectionStory />);
  const radio = component.getByRole('radio', {
    name: 'Use Parakeet TDT 0.6B v3 · int8 as the default',
  });
  await expect(radio).toBeDisabled();
  await intercept(page, {
    key: `PUT ${admin}/offer`,
    edit: `v => { v.localModels.find(x => x.id === '${parakeet}').offered = true; return v; }`,
  });
  await intercept(page, {
    key: `PUT ${admin}/default`,
    edit: `v => { v.localModels.forEach(x => { x.isDefault = x.id === '${parakeet}'; }); return v; }`,
  });
  await component.getByRole('checkbox', { name: 'Offer Parakeet TDT 0.6B v3 · int8' }).click();
  await expect(radio).toBeEnabled();

  await radio.click();

  await expect(radio).toBeChecked();
  await expect(
    component.getByRole('radio', { name: 'Use Whisper large-v3-turbo · int8 as the default' }),
  ).not.toBeChecked();
  expect((await writes(page)).at(-1)).toBe(`PUT ${admin}/default {"ref":"local/${parakeet}"}`);
});

test('Remove_Cancel_SendsNothing', async ({ mount, page }) => {
  const component = await mount(<TranscriptionSectionStory />);

  await component.getByRole('button', { name: 'Remove Parakeet TDT 0.6B v3 · int8' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Remove Parakeet TDT 0.6B v3 · int8?' });
  await expect(dialog).toContainText(
    'People who picked it get the default from their next recording.',
  );
  await dialog.getByRole('button', { name: 'Keep it' }).click();

  await expect(dialog).toHaveCount(0);
  expect(await writes(page)).toEqual([]);
});

test('Remove_WhileAModelDownloads_IsNotOnItsRow', async ({ mount }) => {
  const component = await mount(<TranscriptionSectionStory />);

  await expect(row(component, 'cohere-transcribe-v1-int8').getByRole('progressbar')).toBeVisible();
  await expect(row(component, 'cohere-transcribe-v1-int8').getByRole('button')).toHaveCount(0);
  await expect(row(component, parakeet).getByRole('button', { name: /^Remove/ })).toBeVisible();
});

test('Remove_Confirm_DeletesAndShowsTheServersAnswer', async ({ mount, page }) => {
  const component = await mount(
    <TranscriptionSectionStory
      routes={{ [`DELETE ${admin}/local/${parakeet}`]: 'transcription/admin.json' }}
    />,
  );
  await intercept(page, {
    key: `DELETE ${admin}/local/${parakeet}`,
    edit: `v => { const m = v.localModels.find(x => x.id === '${parakeet}'); m.place = 'not_downloaded'; return v; }`,
    hold: true,
  });
  await component.getByRole('button', { name: 'Remove Parakeet TDT 0.6B v3 · int8' }).click();
  const dialog = page.getByRole('alertdialog');

  await dialog.getByRole('button', { name: 'Remove' }).click();
  await expect(dialog.getByRole('button', { name: 'Removing…' })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Keep it' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await release(page);

  await expect(dialog).toHaveCount(0);
  await expect(
    component.getByRole('button', { name: 'Remove Parakeet TDT 0.6B v3 · int8' }),
  ).toHaveCount(0);
  await expect(
    component.getByRole('button', { name: 'Download Parakeet TDT 0.6B v3 · int8' }),
  ).toBeVisible();
  await expect(component.getByRole('heading', { name: 'Models on this server' })).toBeFocused();
  expect(await writes(page)).toEqual([`DELETE ${admin}/local/${parakeet}`]);
});

test('Remove_AnotherAdminRemovesItFirst_ClosesTheDialog', async ({ mount, page }) => {
  const component = await mount(<TranscriptionSectionStory />);
  await component.getByRole('button', { name: 'Remove Parakeet TDT 0.6B v3 · int8' }).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await intercept(page, {
    key: `GET ${admin}`,
    edit: `v => { v.localModels.find(x => x.id === '${parakeet}').place = 'not_downloaded'; return v; }`,
  });

  await pushLive(page, { type: 'transcriptionChanged' });

  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(component.getByRole('heading', { name: 'Models on this server' })).toBeFocused();
  expect(await writes(page)).toEqual([]);
});

test('Write_OnOneRow_DisablesTheOtherRows', async ({ mount, page }) => {
  const component = await mount(<TranscriptionSectionStory />);
  const download = component.getByRole('button', { name: 'Download Whisper large-v3 · int8' });
  await expect(download).toBeEnabled();
  await intercept(page, { key: `PUT ${admin}/offer`, hold: true });

  await component.getByRole('checkbox', { name: 'Offer Parakeet TDT 0.6B v3 · int8' }).click();
  await expect(download).toBeDisabled();
  await release(page);

  await expect(download).toBeEnabled();
});

test('OfferedModel_OnAServerNowTooSmall_CanStillBeTakenBack', async ({ mount, page }) => {
  const component = await mount(<TranscriptionSectionStory />);
  await intercept(page, {
    key: `GET ${admin}`,
    edit: `v => { Object.assign(v.localModels.find(x => x.id === '${parakeet}'), { offered: true, canOffer: false, greyedReason: 'Needs more memory' }); return v; }`,
  });
  await pushLive(page, { type: 'transcriptionChanged' });
  await expect(row(component, parakeet).getByText('Needs more memory')).toBeVisible();

  await component.getByRole('checkbox', { name: 'Offer Parakeet TDT 0.6B v3 · int8' }).click();

  await expect
    .poll(() => writes(page))
    .toEqual([`PUT ${admin}/offer {"ref":"local/${parakeet}","offered":false}`]);
});

test('Card_OnANarrowScreen_ScrollsTheTableNotThePage', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const component = await mount(<TranscriptionSectionStory />);
  await expect(component.getByTestId('local-models')).toBeVisible();

  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(360);
  const table = component.getByTestId('local-models').locator('..');
  expect(await table.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
});

test('Remove_ModelInUse_ShowsTheMessageAndLeavesTheRow', async ({ mount, page }) => {
  const component = await mount(
    <TranscriptionSectionStory
      routes={{
        [`DELETE ${admin}/local/${parakeet}`]: {
          status: 409,
          file: 'transcription/error-model-in-use.json',
        },
      }}
    />,
  );

  await component.getByRole('button', { name: 'Remove Parakeet TDT 0.6B v3 · int8' }).click();
  const dialog = page.getByRole('alertdialog');
  await dialog.getByRole('button', { name: 'Remove' }).click();

  await expect(dialog.getByRole('alert')).toContainText('being transcribed with this model');
  await expect(dialog.getByRole('button', { name: 'Remove' })).toBeEnabled();
  await dialog.getByRole('button', { name: 'Keep it' }).click();
  await expect(row(component, parakeet).getByText('In the bucket')).toBeVisible();
});

test('Offer_NotDownloaded_ShowsTheMessageAndLeavesTheRow', async ({ mount }) => {
  const component = await mount(
    <TranscriptionSectionStory
      routes={{
        [`PUT ${admin}/offer`]: { status: 409, file: 'transcription/error-not-downloaded.json' },
      }}
    />,
  );
  const checkbox = component.getByRole('checkbox', { name: 'Offer Whisper large-v3 · int8' });

  await checkbox.click();

  await expect(row(component, bigWhisper).getByRole('alert')).toContainText(
    'not on the server yet',
  );
  await expect(checkbox).not.toBeChecked();
  await expect(checkbox).toBeEnabled();
});

test('Section_ReadStillOnItsWayWhenAWriteAnswers_KeepsTheWrite', async ({ mount, page }) => {
  const component = await mount(<TranscriptionSectionStory />);
  const toggle = component.getByRole('switch', { name: 'Server transcription' });
  await expect(toggle).toBeChecked();
  // The page read that a transcriptionChanged event starts answers late, with the old view.
  await intercept(page, { key: `GET ${admin}`, hold: true });
  await pushLive(page, { type: 'transcriptionChanged' });
  await expect.poll(async () => (await calls(page)).length).toBe(2);
  await page.evaluate(() => {
    const inner = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const response = await inner(input, init);
      if (init?.method !== 'PUT' || !String(input).endsWith('/enabled')) return response;
      const body = (await response.json()) as Record<string, unknown>;
      return new Response(
        JSON.stringify({ ...body, enabled: false, memoryLabel: 'Newer than the read' }),
        {
          headers: { 'Content-Type': 'application/json' },
        },
      );
    };
  });

  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await release(page);
  await page.waitForTimeout(200);

  await expect(toggle).not.toBeChecked();
  await expect(component.getByTestId('transcription-memory')).toHaveText('Newer than the read');
});
