import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import { AdminVoiceStory } from './AdminVoiceStory';

type Page = Parameters<Parameters<typeof test>[2]>[0]['page'];
type Route = Parameters<Parameters<Page['route']>[1]>[0];
type View = Record<string, unknown>;

const golden = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../../../../../contracts/voice-profiles/${name}.json`, import.meta.url),
      'utf8',
    ),
  ) as View;

const off = golden('admin-voice-view');
const keysMissing = golden('admin-voice-view-keys-missing');
const unreadable = golden('admin-voice-view-unreadable');
const on: View = { ...unreadable, unreadableLabel: null };
// The view the server answers with after a PUT body: the new link and months, the checklist stays the list of labels.
const applied = (body: Record<string, unknown>): View => ({
  ...on,
  ...(body.policyUrl ? { policyUrl: body.policyUrl } : {}),
  ...(body.unusedMonths ? { unusedMonths: body.unusedMonths } : {}),
});
const URL_ = 'https://scribe.example.com/retention-policy';

// Serves GET with view() and records each PUT body; answer decides the PUT's response.
async function serve(
  page: Page,
  view: () => View,
  answer: (body: Record<string, unknown>, route: Route) => Promise<void> | void = (_b, route) =>
    route.fulfill({ json: view() }),
) {
  const puts: Record<string, unknown>[] = [];
  await page.route('**/api/admin/voice-profiles', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: view() });
    const body = route.request().postDataJSON() as Record<string, unknown>;
    puts.push(body);
    return answer(body, route);
  });
  return puts;
}

const link = (page: Page) => page.getByLabel('Retention policy link (required)', { exact: true });
const turnOn = (page: Page) => page.getByRole('switch', { name: 'Voice profiles', exact: true });
const pill = (page: Page) => page.getByTestId('switch-pill');
const ticks = (page: Page) => page.getByRole('checkbox');

async function fillAndTick(page: Page) {
  await link(page).fill(URL_);
  for (const box of await ticks(page).all()) await box.check();
}

test('Admin_TurnOn_ShouldStayDisabledUntilUrlAndAllTicks', async ({ mount, page }) => {
  await serve(page, () => off);
  await mount(<AdminVoiceStory />);

  await expect(
    page.getByText('Nobody can make or use a voice profile.', { exact: true }),
  ).toBeVisible();
  await expect(turnOn(page)).toBeDisabled();
  await link(page).fill(URL_);
  await expect(turnOn(page)).toBeDisabled();
  const boxes = await ticks(page).all();
  await boxes[0].check();
  await boxes[1].check();
  await expect(turnOn(page)).toBeDisabled();
  await boxes[2].check();
  await expect(turnOn(page)).toBeEnabled();
  await link(page).fill('');
  await expect(turnOn(page)).toBeDisabled();
});

test('Admin_TurnOn_ShouldSendUrlChecklistAndMonths', async ({ mount, page }) => {
  let current = off;
  const puts = await serve(
    page,
    () => current,
    (_body, route) => {
      current = on;
      return route.fulfill({ json: on });
    },
  );
  await mount(<AdminVoiceStory />);

  await fillAndTick(page);
  await page.getByLabel('Delete a profile after', { exact: true }).fill('6');
  await turnOn(page).click();

  await expect(
    page.getByText('Turned on by Mara Okafor, Sat 6 Dec 2026', { exact: false }),
  ).toBeVisible();
  expect(puts).toEqual([{ enabled: true, policyUrl: URL_, checklist: true, unusedMonths: 6 }]);
});

test('Admin_WhenKeyStoreNotReady_ShouldShowWhyAndKeepTurnOnDisabled', async ({ mount, page }) => {
  await serve(page, () => keysMissing);
  await mount(<AdminVoiceStory />);

  await expect(page.getByTestId('voice-keys-off')).toContainText(
    keysMissing.keyStoreLabel as string,
  );
  await fillAndTick(page);
  await expect(turnOn(page)).toBeDisabled();
});

test('Admin_WhenTurnOnAnswersVoiceKeysMissing_ShouldShowTheRefusal', async ({ mount, page }) => {
  let current = off;
  const puts = await serve(
    page,
    () => current,
    (_body, route) => {
      current = keysMissing;
      return route.fulfill({ status: 409, json: { error: 'voice_keys_missing' } });
    },
  );
  await mount(<AdminVoiceStory />);

  await fillAndTick(page);
  await turnOn(page).click();

  await expect(page.getByTestId('voice-keys-off')).toContainText(
    keysMissing.keyStoreLabel as string,
  );
  await expect(turnOn(page)).toBeDisabled();
  expect(puts).toHaveLength(1);
});

const lines: [string, string][] = [
  ['policy_url_required', 'Add the link to your published retention policy.'],
  ['checklist_required', 'Tick all three before you turn voice profiles on.'],
  ['confirm_required', 'Type DELETE to confirm.'],
  ['invalid_request', 'Check the link and the months (1–24).'],
];

test('Admin_TurnOn_ErrorCodes_ShouldShowTheirLines', async ({ mount, page }) => {
  let code = '';
  await serve(
    page,
    () => off,
    (_body, route) => route.fulfill({ status: 400, json: { error: code } }),
  );
  await mount(<AdminVoiceStory />);
  await fillAndTick(page);

  for (const [next, line] of lines) {
    code = next;
    await turnOn(page).click();
    await expect(page.getByRole('alert')).toHaveText(line);
    await expect(link(page)).toHaveValue(URL_);
    await expect(ticks(page).first()).toBeChecked();
  }
});

test('Admin_WhenOn_ShouldShowTurnedOnChecklistAndCountAsGiven', async ({ mount, page }) => {
  await serve(page, () => on);
  await mount(<AdminVoiceStory />);

  await expect(pill(page)).toHaveText('On');
  await expect(page.getByText(on.turnedOnLabel as string, { exact: true })).toBeVisible();
  await expect(link(page)).toHaveValue(URL_);
  await expect(
    page.getByText('Changing it asks everyone to sign again.', { exact: false }),
  ).toBeVisible();
  await expect(page.getByText(`Operator checklist · ${on.checklistLabel as string}`)).toBeVisible();
  for (const box of await ticks(page).all()) await expect(box).toBeChecked();
  await expect(page.getByText('4 people have a voice profile', { exact: true })).toBeVisible();
  await expect(page.getByText("You can't see who.", { exact: false })).toBeVisible();
  await expect(
    page.getByText("You run this server, so you're responsible for this data."),
  ).toBeVisible();
  // One in the third tick, one after the footer line.
  const laws = page.getByRole('link', { name: 'Voice profiles and the law', exact: true });
  await expect(laws).toHaveCount(2);
  for (const law of await laws.all())
    await expect(law).toHaveAttribute('href', on.lawUrl as string);
  await expect(page.getByTestId('voice-unreadable')).toHaveCount(0);
});

test('Admin_WhenUnreadable_ShouldShowTheCountAndTheFix', async ({ mount, page }) => {
  await serve(page, () => unreadable);
  await mount(<AdminVoiceStory />);

  const note = page.getByTestId('voice-unreadable');
  await expect(note).toContainText("2 voice prints can't be read");
  await expect(note).toContainText(
    'Check that every instance uses the same S3 bucket or SCRIBEWORKS_VOICE_KEYS_DIR folder. People with an unreadable print are asked to make it again.',
  );
});

test('Admin_WhenOn_NewUrl_ShouldNeedTheTicksAgainAndSendThem', async ({ mount, page }) => {
  const puts = await serve(
    page,
    () => on,
    (body, route) => route.fulfill({ json: applied(body) }),
  );
  await mount(<AdminVoiceStory />);

  await link(page).fill('https://scribe.example.com/new-policy');
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  const dialog = page.getByRole('alertdialog', { name: 'Change the retention policy link?' });
  await expect(dialog).toContainText(
    'All 4 people with a voice profile must sign the consent again',
  );
  const change = dialog.getByRole('button', { name: 'Change the link', exact: true });
  await expect(change).toBeDisabled();
  const boxes = await dialog.getByRole('checkbox').all();
  expect(boxes).toHaveLength(3);
  for (const box of boxes) {
    await expect(change).toBeDisabled();
    await box.check();
  }
  await expect(change).toBeEnabled();
  await change.click();

  await expect(dialog).toHaveCount(0);
  expect(puts).toEqual([{ policyUrl: 'https://scribe.example.com/new-policy', checklist: true }]);
});

test('Admin_WhenOn_NewUrlAndMonths_ShouldSendTheUrlFirstThenTheMonths', async ({ mount, page }) => {
  const puts = await serve(
    page,
    () => on,
    (body, route) => route.fulfill({ json: applied(body) }),
  );
  await mount(<AdminVoiceStory />);

  await link(page).fill('https://scribe.example.com/new-policy');
  await page.getByLabel('Delete a profile after', { exact: true }).fill('6');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const dialog = page.getByRole('alertdialog');
  for (const box of await dialog.getByRole('checkbox').all()) await box.check();
  await dialog.getByRole('button', { name: 'Change the link', exact: true }).click();

  await expect(dialog).toHaveCount(0);
  await expect.poll(() => puts.length).toBe(2);
  expect(puts).toEqual([
    { policyUrl: 'https://scribe.example.com/new-policy', checklist: true },
    { unusedMonths: 6 },
  ]);
});

test('Admin_WhenOn_Months_ShouldSaveOnlyTheMonths', async ({ mount, page }) => {
  const puts = await serve(
    page,
    () => on,
    (body, route) => route.fulfill({ json: applied(body) }),
  );
  await mount(<AdminVoiceStory />);

  const save = page.getByRole('button', { name: 'Save', exact: true });
  await expect(save).toBeDisabled();
  await page.getByLabel('Delete a profile after', { exact: true }).fill('6');
  await save.click();

  await expect(page.getByLabel('Delete a profile after', { exact: true })).toHaveValue('6');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  expect(puts).toEqual([{ unusedMonths: 6 }]);
});

test('Admin_TurnOff_ShouldNeedDeleteTypedAndSendIt', async ({ mount, page }) => {
  let current = on;
  const puts = await serve(
    page,
    () => current,
    (_body, route) => {
      current = off;
      return route.fulfill({ json: off });
    },
  );
  await mount(<AdminVoiceStory />);

  await page
    .getByRole('button', { name: 'Turn off and delete all voice prints', exact: true })
    .click();

  const dialog = page.getByRole('alertdialog', { name: 'Turn off and delete all voice prints?' });
  await expect(dialog).toContainText('Deletes all 4 voice prints from the server now');
  const confirm = dialog.getByRole('button', {
    name: 'Turn off and delete all voice prints',
    exact: true,
  });
  const typed = dialog.getByLabel('Type DELETE to confirm', { exact: true });
  await expect(confirm).toBeDisabled();
  await typed.fill('delete');
  await expect(confirm).toBeDisabled();
  await typed.fill('DELETE');
  await expect(confirm).toBeEnabled();
  await confirm.click();

  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByText('Nobody can make or use a voice profile.', { exact: true }),
  ).toBeVisible();
  expect(puts).toEqual([{ enabled: false, confirm: 'DELETE' }]);
});

test('Admin_TurnOff_Cancel_ShouldSendNothing', async ({ mount, page }) => {
  const puts = await serve(page, () => on);
  await mount(<AdminVoiceStory />);

  await page
    .getByRole('button', { name: 'Turn off and delete all voice prints', exact: true })
    .click();
  const dialog = page.getByRole('alertdialog');
  await dialog.getByLabel('Type DELETE to confirm', { exact: true }).fill('DELETE');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();

  await expect(dialog).toHaveCount(0);
  await expect(pill(page)).toHaveText('On');
  expect(puts).toEqual([]);
});

test('Admin_WhenSaveFails_ShouldShowTheErrorAndKeepTheForm', async ({ mount, page }) => {
  await serve(
    page,
    () => on,
    (_body, route) => route.fulfill({ status: 500, json: { error: 'server_error' } }),
  );
  await mount(<AdminVoiceStory />);

  await page.getByLabel('Delete a profile after', { exact: true }).fill('6');
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  await expect(page.getByRole('alert')).toHaveText("Couldn't save. Try again.");
  await expect(page.getByLabel('Delete a profile after', { exact: true })).toHaveValue('6');
});

test('Admin_WhenLoadFails_ShouldOfferTryAgain', async ({ mount, page }) => {
  let calls = 0;
  await page.route('**/api/admin/voice-profiles', (route) => {
    calls += 1;
    return calls === 1
      ? route.fulfill({ status: 500, json: { error: 'server_error' } })
      : route.fulfill({ json: off });
  });
  await mount(<AdminVoiceStory />);

  await expect(page.getByTestId('admin-voice-section')).toBeAttached();
  await expect(page.getByRole('alert')).toHaveText("Couldn't load voice profiles.");
  await page.getByRole('button', { name: 'Try again', exact: true }).click();

  await expect(turnOn(page)).toBeVisible();
  await expect(page.getByTestId('admin-voice-section')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('Admin_WhenOn_NewUrlAndMonths_ShouldKeepTheTypedMonthsIfTheMonthsSaveFails', async ({
  mount,
  page,
}) => {
  await serve(
    page,
    () => on,
    (body, route) =>
      body.unusedMonths
        ? route.fulfill({ status: 500, json: { error: 'server_error' } })
        : route.fulfill({ json: applied(body) }),
  );
  await mount(<AdminVoiceStory />);

  await link(page).fill('https://scribe.example.com/new-policy');
  await page.getByLabel('Delete a profile after', { exact: true }).fill('6');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const dialog = page.getByRole('alertdialog');
  for (const box of await dialog.getByRole('checkbox').all()) await box.check();
  await dialog.getByRole('button', { name: 'Change the link', exact: true }).click();

  await expect(page.getByRole('alert')).toHaveText("Couldn't save. Try again.");
  await expect(page.getByLabel('Delete a profile after', { exact: true })).toHaveValue('6');
});
