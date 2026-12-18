import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { pushLive } from '../../../test-support/live';
import { CloudModelsStory } from './CloudModelsStory';
import { TranscriptionSectionStory } from './TranscriptionSectionStory';

const admin = '/api/admin/transcription';
const provider = '6f1d3c52-a8e4-4b0f-9a7d-2b6c1e5f4a30';
const gptRef = 'cloud/6f1d3c52a8e44b0f9a7d2b6c1e5f4a30/openai/gpt-4o-transcribe';
const whisperRef = 'cloud/6f1d3c52a8e44b0f9a7d2b6c1e5f4a30/openai/whisper-1';
const slowRoutes = { [`GET ${admin}/cloud/available`]: 'transcription/cloud-available.json' };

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

async function release(page: Page) {
  await page.waitForFunction(
    () => ((window as unknown as { held?: unknown[] }).held?.length ?? 0) > 0,
  );
  await page.evaluate(() => (window as unknown as { releaseHeld: () => void }).releaseHeld());
}

const row = (
  component: { getByTestId: (id: string) => ReturnType<Page['getByTestId']> },
  ref: string,
) => component.getByTestId(`cloud-model-${ref}`);

test('Switch_TurnOn_AsksFirstAndPutsOnlyAfterTheConfirm', async ({ mount, page }) => {
  const component = await mount(<CloudModelsStory start="off" />);
  const toggle = component.getByRole('switch', { name: 'Allow cloud speech models' });
  await expect(toggle).not.toBeChecked();

  await toggle.click();
  const dialog = page.getByRole('alertdialog', { name: 'Allow cloud speech models?' });
  await expect(dialog).toContainText(
    'send their meeting audio to that provider, which may keep it',
  );
  expect(await writes(page)).toEqual([]);
  await dialog.getByRole('button', { name: 'Allow' }).click();

  await expect(dialog).toHaveCount(0);
  await expect(toggle).toBeChecked();
  expect(await writes(page)).toEqual([`PUT ${admin}/cloud-allowed {"allowed":true}`]);
});

test('Switch_CancelTheConfirm_SendsNothing', async ({ mount, page }) => {
  const component = await mount(<CloudModelsStory start="off" />);
  const toggle = component.getByRole('switch', { name: 'Allow cloud speech models' });

  await toggle.click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await toggle.click();
  await page.keyboard.press('Escape');

  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(toggle).not.toBeChecked();
  expect(await writes(page)).toEqual([]);
});

test('Switch_TurnOff_PutsWithoutAsking', async ({ mount, page }) => {
  const component = await mount(<CloudModelsStory />);
  await intercept(page, {
    key: `PUT ${admin}/cloud-allowed`,
    edit: `v => ({ ...v, cloudAllowed: false, cloudNote: 'Off. No audio leaves this server.' })`,
  });
  const toggle = component.getByRole('switch', { name: 'Allow cloud speech models' });
  await expect(toggle).toBeChecked();

  await toggle.click();

  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(toggle).not.toBeChecked();
  await expect(component.getByText('Off. No audio leaves this server.')).toBeVisible();
  expect(await writes(page)).toEqual([`PUT ${admin}/cloud-allowed {"allowed":false}`]);
});

test('Switch_TurnedOffWithModelsLeft_KeepsTheListSoTheyCanBeTakenBack', async ({ mount }) => {
  const component = await mount(<CloudModelsStory start="off-with-models" />);

  await expect(row(component, whisperRef)).toBeVisible();
  await expect(row(component, whisperRef).getByRole('checkbox')).toBeEnabled();
  await expect(component.getByRole('button', { name: 'Add a cloud speech model' })).toHaveCount(0);
});

test('Switch_PutFails_TheDialogShowsAReadableErrorAndStaysOpen', async ({ mount, page }) => {
  const component = await mount(
    <CloudModelsStory start="off" routes={{ [`PUT ${admin}/cloud-allowed`]: { status: 500 } }} />,
  );

  await component.getByRole('switch', { name: 'Allow cloud speech models' }).click();
  await page.getByRole('button', { name: 'Allow', exact: true }).click();

  const dialog = page.getByRole('alertdialog');
  await expect(dialog.getByRole('alert')).toHaveText('That did not work. Try again.');
  await expect(dialog.getByRole('button', { name: 'Allow', exact: true })).toBeEnabled();
  await expect(component.getByRole('switch')).not.toBeChecked();

  // The old refusal goes while the next try runs.
  await intercept(page, { key: `PUT ${admin}/cloud-allowed`, hold: true });
  await dialog.getByRole('button', { name: 'Allow', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Allowing…' })).toBeVisible();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await release(page);
  await expect(dialog.getByRole('alert')).toHaveText('That did not work. Try again.');
});

test('Switch_WhileTheConfirmSaves_CannotBeDismissed', async ({ mount, page }) => {
  const component = await mount(<CloudModelsStory start="off" />);
  await intercept(page, { key: `PUT ${admin}/cloud-allowed`, hold: true });
  await component.getByRole('switch', { name: 'Allow cloud speech models' }).click();
  const dialog = page.getByRole('alertdialog');

  await dialog.getByRole('button', { name: 'Allow', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Allowing…' })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await release(page);

  await expect(dialog).toHaveCount(0);
});

test('Add_Dialog_TakesItsProvidersFromThePageAndAsksOnlyForTheModelList', async ({
  mount,
  page,
}) => {
  const component = await mount(<CloudModelsStory start="one-added" routes={slowRoutes} />);

  await component.getByRole('button', { name: 'Add a cloud speech model' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a cloud speech model' });
  await expect(dialog.getByRole('radio', { name: 'openai/whisper-1' })).toBeVisible();

  await expect(dialog.getByLabel('Provider').locator('option')).toHaveText([
    'OpenRouter · openrouter.ai',
  ]);
  expect(await calls(page)).toEqual([`GET ${admin}/cloud/available?providerId=${provider}`]);
});

test('Add_AvailableFails_ShowsTheErrorInTheDialogAndCanTryAgain', async ({ mount, page }) => {
  const component = await mount(
    <CloudModelsStory routes={{ [`GET ${admin}/cloud/available`]: { status: 502 } }} />,
  );

  await component.getByRole('button', { name: 'Add a cloud speech model' }).click();
  const dialog = page.getByRole('dialog');

  await expect(dialog.getByRole('alert')).toHaveText('That did not work. Try again.');
  await expect(dialog.getByRole('button', { name: 'Add model' })).toBeDisabled();
  await page.evaluate(() => {
    const inner = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      await inner(input, init);
      const model = { modelId: 'works-now', label: 'Works now', detailLabel: '', added: false };
      return new Response(JSON.stringify([{ ...model, priceLabel: null }]), {
        headers: { 'Content-Type': 'application/json' },
      });
    };
  });
  await dialog.getByRole('button', { name: 'Try again' }).click();

  await expect(dialog.getByRole('radio', { name: 'works-now' })).toBeVisible();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  expect(await calls(page)).toHaveLength(2);
});

test('Add_PickAModel_PostsTheProviderAndModelThenClosesAndShowsTheAnswer', async ({
  mount,
  page,
}) => {
  const component = await mount(<CloudModelsStory start="empty" routes={slowRoutes} />);
  await expect(component.getByTestId('cloud-models').locator('tbody tr')).toHaveCount(0);

  await component.getByRole('button', { name: 'Add a cloud speech model' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Add model' })).toBeDisabled();
  await dialog.getByRole('radio', { name: 'openai/whisper-1' }).check();
  await expect(dialog.getByText('$0.36 per hour')).toBeVisible();
  await dialog.getByRole('button', { name: 'Add model' }).click();

  await expect(dialog).toHaveCount(0);
  await expect(row(component, gptRef)).toBeVisible();
  expect(await writes(page)).toEqual([
    `POST ${admin}/cloud {"providerId":"${provider}","modelId":"openai/whisper-1"}`,
  ]);
});

test('Add_AModelAlreadyAdded_CannotBePicked', async ({ mount, page }) => {
  const component = await mount(<CloudModelsStory start="one-added" routes={slowRoutes} />);

  await component.getByRole('button', { name: 'Add a cloud speech model' }).click();
  const dialog = page.getByRole('dialog');

  await expect(dialog.getByRole('radio', { name: 'openai/gpt-4o-transcribe' })).toBeDisabled();
  await expect(dialog.getByText('Already added')).toBeVisible();
});

test('Add_Search_NarrowsTheList', async ({ mount, page }) => {
  const component = await mount(<CloudModelsStory routes={slowRoutes} />);
  await component.getByRole('button', { name: 'Add a cloud speech model' }).click();
  const dialog = page.getByRole('dialog');

  await dialog.getByRole('searchbox').fill('gpt');

  await expect(dialog.getByRole('radio')).toHaveCount(1);
  await dialog.getByRole('searchbox').fill('zzz');
  await expect(dialog.getByText('No model matches that search.')).toBeVisible();
});

test('Add_AChoiceTheSearchHides_CannotBeAddedUntilItShowsAgain', async ({ mount, page }) => {
  const component = await mount(<CloudModelsStory start="one-added" routes={slowRoutes} />);
  await component.getByRole('button', { name: 'Add a cloud speech model' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: 'openai/whisper-1' }).check();
  await expect(dialog.getByRole('button', { name: 'Add model' })).toBeEnabled();

  await dialog.getByRole('searchbox').fill('gpt');
  await expect(dialog.getByRole('button', { name: 'Add model' })).toBeDisabled();
  await dialog.getByRole('searchbox').fill('');

  await expect(dialog.getByRole('radio', { name: 'openai/whisper-1' })).toBeChecked();
  await expect(dialog.getByRole('button', { name: 'Add model' })).toBeEnabled();
});

test('Add_PostRefused_ShowsTheErrorAndKeepsTheChoice', async ({ mount, page }) => {
  const component = await mount(
    <CloudModelsStory
      start="one-added"
      routes={{ ...slowRoutes, [`POST ${admin}/cloud`]: { status: 500 } }}
    />,
  );
  await component.getByRole('button', { name: 'Add a cloud speech model' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: 'openai/whisper-1' }).check();

  await dialog.getByRole('button', { name: 'Add model' }).click();

  await expect(dialog.getByRole('alert')).toHaveText('That did not work. Try again.');
  await expect(dialog.getByRole('radio', { name: 'openai/whisper-1' })).toBeChecked();
});

test('Add_WithNoProviders_SaysWhereToAddOne', async ({ mount, page }) => {
  const component = await mount(<CloudModelsStory start="no-providers" />);

  await component.getByRole('button', { name: 'Add a cloud speech model' }).click();

  await expect(page.getByTestId('no-speech-providers')).toContainText('Settings › AI');
  await expect(page.getByRole('button', { name: 'Add model' })).toHaveCount(0);
  expect(await calls(page)).toEqual([]);
});

test('Offer_Click_PutsTheRefAndTheNewState', async ({ mount, page }) => {
  const component = await mount(<CloudModelsStory />);
  await intercept(page, {
    key: `PUT ${admin}/offer`,
    edit: `v => { v.cloudModels.find(x => x.modelId === 'openai/gpt-4o-transcribe').offered = true; return v; }`,
  });
  const box = component.getByRole('checkbox', { name: 'Offer GPT-4o Transcribe' });

  await box.click();

  await expect(box).toBeChecked();
  expect(await writes(page)).toEqual([`PUT ${admin}/offer {"ref":"${gptRef}","offered":true}`]);
});

test('Default_Pick_PutsTheRef', async ({ mount, page }) => {
  const component = await mount(<CloudModelsStory />);
  const radio = component.getByRole('radio', { name: 'Use Whisper as the default' });
  await expect(
    component.getByRole('radio', { name: 'Use GPT-4o Transcribe as the default' }),
  ).toBeDisabled();
  await intercept(page, {
    key: `PUT ${admin}/default`,
    edit: `v => { v.cloudModels.forEach(x => { x.isDefault = x.modelId === 'openai/whisper-1'; }); return v; }`,
  });

  await radio.click();

  await expect(radio).toBeChecked();
  expect(await writes(page)).toEqual([`PUT ${admin}/default {"ref":"${whisperRef}"}`]);
});

test('Write_WhileOneRuns_EveryControlOfTheCardIsDisabled', async ({ mount, page }) => {
  const component = await mount(<CloudModelsStory />);
  await intercept(page, { key: `PUT ${admin}/offer`, hold: true });

  await component.getByRole('checkbox', { name: 'Offer Whisper' }).click();

  await expect(component.getByRole('switch')).toBeDisabled();
  await expect(component.getByRole('checkbox', { name: 'Offer GPT-4o Transcribe' })).toBeDisabled();
  await expect(component.getByRole('button', { name: 'Remove Whisper' })).toBeDisabled();
  await expect(component.getByRole('button', { name: 'Add a cloud speech model' })).toBeDisabled();
  await release(page);
  await expect(component.getByRole('switch')).toBeEnabled();
});

test('Offer_Refused_ShowsTheMessageOnTheRow', async ({ mount }) => {
  const component = await mount(
    <CloudModelsStory routes={{ [`PUT ${admin}/offer`]: { status: 500 } }} />,
  );

  await component.getByRole('checkbox', { name: 'Offer GPT-4o Transcribe' }).click();

  await expect(row(component, gptRef).getByRole('alert')).toHaveText(
    'That did not work. Try again.',
  );
  await expect(
    component.getByRole('checkbox', { name: 'Offer GPT-4o Transcribe' }),
  ).not.toBeChecked();
});

test('Remove_Cancel_SendsNothing', async ({ mount, page }) => {
  const component = await mount(<CloudModelsStory />);

  await component.getByRole('button', { name: 'Remove Whisper' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Remove Whisper?' });
  await dialog.getByRole('button', { name: 'Keep it' }).click();

  await expect(dialog).toHaveCount(0);
  expect(await writes(page)).toEqual([]);
});

test('Remove_Confirm_DeletesByRefAndMovesFocusToTheHeading', async ({ mount, page }) => {
  const component = await mount(<CloudModelsStory />);
  await intercept(page, {
    key: `DELETE ${admin}/cloud`,
    edit: `v => ({ ...v, cloudModels: v.cloudModels.filter(x => x.modelId !== 'openai/whisper-1') })`,
    hold: true,
  });
  await component.getByRole('button', { name: 'Remove Whisper' }).click();
  const dialog = page.getByRole('alertdialog');

  await dialog.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Removing…' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await release(page);

  await expect(dialog).toHaveCount(0);
  await expect(row(component, whisperRef)).toHaveCount(0);
  await expect(component.getByRole('heading', { name: 'Cloud speech models' })).toBeFocused();
  expect(await writes(page)).toEqual([
    `DELETE ${admin}/cloud?ref=${encodeURIComponent(whisperRef)}`,
  ]);
});

test('Remove_Refused_ShowsTheMessageInTheDialogAndKeepsTheRow', async ({ mount, page }) => {
  const component = await mount(
    <CloudModelsStory routes={{ [`DELETE ${admin}/cloud`]: { status: 500 } }} />,
  );

  await component.getByRole('button', { name: 'Remove Whisper' }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();

  await expect(page.getByRole('alertdialog').getByRole('alert')).toHaveText(
    'That did not work. Try again.',
  );
  await expect(row(component, whisperRef)).toBeVisible();
});

test('Card_OnANarrowScreen_ScrollsTheTableNotThePage', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const component = await mount(<CloudModelsStory />);
  await expect(component.getByTestId('cloud-models')).toBeVisible();

  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(360);
  const table = component.getByTestId('cloud-models').locator('..');
  expect(await table.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
});

// The whole section, so another admin's change can arrive while a dialog is open.
const changeUnderneath = async (page: Page, edit: string) => {
  await intercept(page, { key: `GET ${admin}`, edit });
  await pushLive(page, { type: 'transcriptionChanged' });
};
const second = '0b9d7c11-3f52-4a68-8a1e-5d2f7c9b6e02';
const twoProviders = `v => ({ ...v, cloudModels: [], providers: [...v.providers, { id: '${second}', name: 'Second', kindLabel: 'Custom', host: 'second.example.test' }] })`;

test('Add_ChangingTheProviderWhileAListLoads_ShowsOnlyTheSecondList', async ({ mount, page }) => {
  const component = await mount(<TranscriptionSectionStory />);
  await changeUnderneath(page, twoProviders);
  await expect(component.getByTestId('cloud-models').locator('tbody tr')).toHaveCount(0);
  // The first provider's list is kept back until the second provider's has been shown.
  await page.evaluate(() => {
    const w = window as unknown as { held: (() => void)[] };
    const inner = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      const response = await inner(input, init);
      if (!url.includes('/cloud/available')) return response;
      const isSecond = url.includes('0b9d7c11');
      if (!isSecond) await new Promise<void>((done) => w.held.push(done));
      const modelId = isSecond ? 'from-second' : 'from-first';
      const rest = { label: modelId, detailLabel: '', priceLabel: null, added: false };
      return new Response(JSON.stringify([{ modelId, ...rest }]), {
        headers: { 'Content-Type': 'application/json' },
      });
    };
  });
  await component.getByRole('button', { name: 'Add a cloud speech model' }).click();
  const dialog = page.getByRole('dialog');

  await dialog.getByLabel('Provider').selectOption(second);
  await dialog.getByRole('radio', { name: 'from-second' }).check();
  await release(page);
  await page.evaluate(() => new Promise(requestAnimationFrame));

  await expect(dialog.getByRole('radio')).toHaveCount(1);
  await expect(dialog.getByRole('radio', { name: 'from-second' })).toBeChecked();
  await dialog.getByRole('button', { name: 'Add model' }).click();
  expect(await writes(page)).toEqual([
    `POST ${admin}/cloud {"providerId":"${second}","modelId":"from-second"}`,
  ]);
});

test('Add_TheChosenProviderIsRemovedElsewhere_FallsBackToTheFirstAndDropsTheChoice', async ({
  mount,
  page,
}) => {
  const component = await mount(<TranscriptionSectionStory />);
  await changeUnderneath(page, twoProviders);
  await expect(component.getByTestId('cloud-models').locator('tbody tr')).toHaveCount(0);
  await component.getByRole('button', { name: 'Add a cloud speech model' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Provider').selectOption(second);
  await dialog.getByRole('radio', { name: 'openai/whisper-1' }).check();

  await changeUnderneath(page, `v => ({ ...v, providers: v.providers.slice(0, 1) })`);

  await expect(dialog.getByLabel('Provider')).toHaveValue(provider);
  await expect(dialog.getByRole('radio', { name: 'openai/whisper-1' })).not.toBeChecked();
  await expect(dialog.getByRole('button', { name: 'Add model' })).toBeDisabled();
});

test('Add_AnotherAdminAddsTheChosenModel_CannotBeAddedAgain', async ({ mount, page }) => {
  const component = await mount(<TranscriptionSectionStory />);
  await changeUnderneath(page, `v => ({ ...v, cloudModels: [] })`);
  await expect(component.getByTestId('cloud-models').locator('tbody tr')).toHaveCount(0);
  await component.getByRole('button', { name: 'Add a cloud speech model' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: 'openai/whisper-1' }).check();

  await changeUnderneath(
    page,
    `v => ({ ...v, cloudModels: [{ ref: '${whisperRef}', providerId: '${provider}', providerName: 'OpenRouter', modelId: 'openai/whisper-1', modelLabel: 'Whisper', languagesLabel: '', priceLabel: null, offered: true, isDefault: false }] })`,
  );

  await expect(dialog.getByRole('radio', { name: 'openai/whisper-1' })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Add model' })).toBeDisabled();
});

test('Add_AProviderWithNoSpeechModels_SaysSo', async ({ mount, page }) => {
  const component = await mount(<CloudModelsStory routes={slowRoutes} />);
  await intercept(page, { key: `GET ${admin}/cloud/available`, edit: `() => []` });

  await component.getByRole('button', { name: 'Add a cloud speech model' }).click();

  await expect(
    page.getByRole('dialog').getByText('This provider lists no speech models.'),
  ).toBeVisible();
});

test('Dialogs_AnotherAdminTurnsTheSwitch_CloseAndKeepFocusOnTheCard', async ({ mount, page }) => {
  const component = await mount(<TranscriptionSectionStory />);
  await component.getByRole('button', { name: 'Add a cloud speech model' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();

  await changeUnderneath(page, `v => ({ ...v, cloudAllowed: false })`);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(component.getByRole('heading', { name: 'Cloud speech models' })).toBeFocused();

  const toggle = component.getByRole('switch', { name: 'Allow cloud speech models' });
  await toggle.click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await changeUnderneath(page, `v => ({ ...v, cloudAllowed: true })`);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(toggle).toBeFocused();
  expect(await writes(page)).toEqual([]);
});

test('Switch_TurnOffRefused_SaysSoAndStaysOn', async ({ mount }) => {
  const component = await mount(
    <CloudModelsStory routes={{ [`PUT ${admin}/cloud-allowed`]: { status: 500 } }} />,
  );
  const toggle = component.getByRole('switch', { name: 'Allow cloud speech models' });

  await toggle.click();

  await expect(component.getByRole('alert')).toHaveText('That did not work. Try again.');
  await expect(toggle).toBeChecked();
});

test('Default_AcrossTheTwoCards_OneIsSetAndARefusalPutsItBack', async ({ mount, page }) => {
  const component = await mount(
    <TranscriptionSectionStory routes={{ [`PUT ${admin}/default`]: { status: 500 } }} />,
  );
  const local = component.getByTestId('local-models').getByRole('radio').first();
  const cloud = component.getByRole('radio', { name: 'Use Whisper as the default' });
  await expect(local).toBeChecked();

  await cloud.click();
  await expect(row(component, whisperRef).getByRole('alert')).toBeVisible();
  await expect(local).toBeChecked();
  await expect(cloud).not.toBeChecked();

  // The arrow keys move through both cards, as in one group.
  await local.focus();
  await page.keyboard.press('ArrowDown');
  await expect.poll(async () => (await writes(page)).length).toBe(2);
  expect((await writes(page))[1]).toBe(`PUT ${admin}/default {"ref":"${whisperRef}"}`);
  await expect(cloud).toBeEnabled();
  await expect(local).toBeChecked();
});

test('Add_LongNamesOnANarrowScreen_StayInsideTheDialog', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const component = await mount(<TranscriptionSectionStory />);
  const long = 'verylongorganisationname/averylongmodelnamewithnobreaks'.repeat(2);
  await changeUnderneath(
    page,
    `v => ({ ...v, cloudModels: [], providers: v.providers.map(p => ({ ...p, name: 'A provider with a very long name indeed', host: 'a-very-long-host-name.example.test' })) })`,
  );
  await intercept(page, {
    key: `GET ${admin}/cloud/available`,
    edit: `v => v.map(m => ({ ...m, modelId: '${long}' + m.modelId, label: '${long}', priceLabel: '$0.36 / hour' }))`,
  });
  await component.getByRole('button', { name: 'Add a cloud speech model' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('radio').first()).toBeVisible();

  const wider = await dialog.evaluate(
    (d) =>
      [d, ...d.querySelectorAll('div')].filter((e) => e.scrollWidth > e.clientWidth + 1).length,
  );
  expect(wider).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});
