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

const sharedOff = golden('admin-voice-view-shared-off');
const sharedOn = golden('admin-voice-view-shared-on');
const noShared = golden('admin-voice-view');
const placesOf = (view: View) => (view.shared as { places: string[] }).places;
const withShared = (view: View, patch: Record<string, unknown>): View => ({
  ...view,
  shared: { ...(view.shared as object), ...patch },
});

// Serves GET with view() and records each PUT to the shared route; answer decides the PUT's response.
async function serve(
  page: Page,
  view: () => View,
  answer: (body: Record<string, unknown>, route: Route) => Promise<void> | void = (_b, route) =>
    route.fulfill({ json: view() }),
) {
  const puts: Record<string, unknown>[] = [];
  await page.route('**/api/admin/voice-profiles', (route) => route.fulfill({ json: view() }));
  await page.route('**/api/admin/voice-profiles/shared', (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    puts.push(body);
    return answer(body, route);
  });
  return puts;
}

const card = (page: Page) => page.getByTestId('admin-shared-card');
const turnOn = (page: Page) => card(page).getByRole('switch', { name: 'Shared matching' });
const turnOff = (page: Page) =>
  card(page).getByRole('button', { name: 'Turn off shared matching', exact: true });
const ticks = (page: Page) => card(page).getByRole('checkbox');
const addBox = (page: Page) => card(page).getByLabel('Add a place', { exact: true });
const chip = (page: Page, place: string) => card(page).getByText(place, { exact: true });
const removeBtn = (page: Page, place: string) =>
  card(page).getByRole('button', { name: `Remove ${place}`, exact: true });

async function tickAll(page: Page, count = 4) {
  // all() doesn't wait, so wait for the card to load first.
  await expect(ticks(page)).toHaveCount(4);
  const boxes = await ticks(page).all();
  for (const box of boxes.slice(0, count)) await box.check();
}

test('AdminShared_WhenSharedIsNull_ShouldNotDrawTheCard', async ({ mount, page }) => {
  await serve(page, () => noShared);
  await mount(<AdminVoiceStory />);
  await expect(page.getByTestId('admin-voice-section')).toBeVisible();
  await expect(card(page)).toHaveCount(0);
});

test('AdminShared_TurnOn_ShouldWakeOnlyWithAllFourTicksAndSendPlacesAndChecklist', async ({
  mount,
  page,
}) => {
  let current = sharedOff;
  const puts = await serve(
    page,
    () => current,
    (_body, route) => {
      current = sharedOn;
      return route.fulfill({ json: sharedOn });
    },
  );
  await mount(<AdminVoiceStory />);

  await expect(turnOn(page)).toBeDisabled();
  await tickAll(page, 3);
  await expect(turnOn(page)).toBeDisabled();
  await ticks(page).nth(3).check();
  await expect(turnOn(page)).toBeEnabled();
  await turnOn(page).click();

  await expect(card(page)).toContainText('Turned on by Mara Okafor, Mon 21 Dec 2026');
  expect(puts).toEqual([{ enabled: true, places: placesOf(sharedOff), checklist: true }]);
});

test('AdminShared_LastTick_ShouldLinkToTheSharedMatchingPartOfTheLaw', async ({ mount, page }) => {
  await serve(page, () => sharedOff);
  await mount(<AdminVoiceStory />);
  const lawUrl = (sharedOff as { lawUrl: string }).lawUrl;
  await expect(
    card(page).getByRole('link', { name: 'Voice profiles and the law' }),
  ).toHaveAttribute('href', `${lawUrl}#shared-matching`);
});

test('AdminShared_Places_ShouldAddRemoveAndIgnoreARepeatAndKeepTheLastOne', async ({
  mount,
  page,
}) => {
  const puts = await serve(page, () => sharedOff);
  await mount(<AdminVoiceStory />);

  await addBox(page).fill('Singapore');
  await addBox(page).press('Enter');
  await expect(chip(page, 'Singapore')).toBeVisible();
  await addBox(page).fill('  singapore ');
  await addBox(page).press('Enter');
  await addBox(page).fill('TEXAS');
  await addBox(page).press('Enter');
  await expect(card(page).getByText('Singapore', { exact: true })).toHaveCount(1);
  await expect(card(page).getByText('Texas', { exact: true })).toHaveCount(1);
  await expect(addBox(page)).toHaveValue('');

  await removeBtn(page, 'Switzerland').click();
  await expect(chip(page, 'Switzerland')).toHaveCount(0);

  const removes = card(page).getByRole('button', { name: /^Remove / });
  while ((await removes.count()) > 0) await removes.first().click();
  await expect(card(page).getByText('Singapore', { exact: true })).toHaveCount(1);
  await expect(removes).toHaveCount(0);
  expect(puts).toEqual([]);
});

test('AdminShared_TurnOnAfterEditingPlaces_ShouldSendTheEditedList', async ({ mount, page }) => {
  const puts = await serve(page, () => sharedOff);
  await mount(<AdminVoiceStory />);
  await addBox(page).fill('Singapore');
  await addBox(page).press('Enter');
  await removeBtn(page, 'Colorado').click();
  await tickAll(page);
  await turnOn(page).click();
  await expect.poll(() => puts.length).toBe(1);
  expect(puts[0]).toEqual({
    enabled: true,
    places: [...placesOf(sharedOff).filter((p) => p !== 'Colorado'), 'Singapore'],
    checklist: true,
  });
});

test('AdminShared_WhenOn_ShouldShowFactsAndCountWithoutNames', async ({ mount, page }) => {
  await serve(page, () => sharedOn);
  await mount(<AdminVoiceStory />);
  await expect(card(page)).toContainText('Every recording on this server');
  await expect(card(page)).toContainText(placesOf(sharedOn).join(', '));
  await expect(card(page)).toContainText('Ticked by Mara Okafor, 21 Dec 2026');
  await expect(card(page)).toContainText('5 of the 9 people with a voice profile signed for this');
  await expect(card(page)).toContainText("This page doesn't say who.");
});

test('AdminShared_AddPlaceWhileOn_ShouldAskFirstAndCancelChangesNothing', async ({
  mount,
  page,
}) => {
  const puts = await serve(page, () => sharedOn);
  await mount(<AdminVoiceStory />);
  await card(page).getByRole('button', { name: 'Edit', exact: true }).click();
  await addBox(page).fill('Singapore');
  await addBox(page).press('Enter');

  const dialog = page.getByRole('alertdialog', { name: 'Add Singapore to the list?' });
  await expect(dialog).toContainText('People who sign from now on confirm the new list.');
  await expect(dialog).toContainText(
    "The 5 people who already signed aren't asked again, and are still named in colleagues' recordings even if they live in Singapore.",
  );
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(addBox(page)).toBeFocused();
  await expect(chip(page, 'Singapore')).toHaveCount(0);
  expect(puts).toEqual([]);
});

test('AdminShared_AddPlaceWhileOn_ShouldSendThePlacesOnConfirm', async ({ mount, page }) => {
  let current = sharedOn;
  const puts = await serve(
    page,
    () => current,
    (body, route) => {
      current = withShared(sharedOn, { places: body.places });
      return route.fulfill({ json: current });
    },
  );
  await mount(<AdminVoiceStory />);
  await card(page).getByRole('button', { name: 'Edit', exact: true }).click();
  await addBox(page).fill('Singapore');
  await addBox(page).press('Enter');
  await page.getByRole('button', { name: 'Add Singapore', exact: true }).click();

  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(chip(page, 'Singapore')).toBeVisible();
  expect(puts).toEqual([{ places: [...placesOf(sharedOn), 'Singapore'] }]);
});

test('AdminShared_RemovePlaceWhileOn_ShouldSaveAtOnce', async ({ mount, page }) => {
  let current = sharedOn;
  const puts = await serve(
    page,
    () => current,
    (body, route) => {
      current = withShared(sharedOn, { places: body.places });
      return route.fulfill({ json: current });
    },
  );
  await mount(<AdminVoiceStory />);
  await card(page).getByRole('button', { name: 'Edit', exact: true }).click();
  await removeBtn(page, 'Colorado').click();

  await expect(chip(page, 'Colorado')).toHaveCount(0);
  expect(puts).toEqual([{ places: placesOf(sharedOn).filter((p) => p !== 'Colorado') }]);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
});

test('AdminShared_TurnOff_ShouldAskThenSendEnabledFalseAndGiveFocusBack', async ({
  mount,
  page,
}) => {
  let current = sharedOn;
  const puts = await serve(
    page,
    () => current,
    (_body, route) => {
      current = sharedOff;
      return route.fulfill({ json: sharedOff });
    },
  );
  await mount(<AdminVoiceStory />);
  await turnOff(page).click();
  const dialog = page.getByRole('alertdialog', { name: 'Turn off shared matching?' });
  await expect(dialog).toContainText(
    "From now on, nobody is named in a colleague's recording. All 9 voice profiles stay and keep working in their owners' own recordings.",
  );
  await expect(dialog).toContainText(
    "The 5 people who signed keep their choice, so they're named again if you turn it back on.",
  );

  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(turnOff(page)).toBeFocused();
  expect(puts).toEqual([]);

  await turnOff(page).click();
  await dialog.getByRole('button', { name: 'Turn off', exact: true }).click();
  await expect(card(page)).toContainText('Off · People are named in their own recordings only.');
  expect(puts).toEqual([{ enabled: false }]);
  await expect(card(page).getByRole('heading', { name: 'Shared matching' })).toBeFocused();
  await expect(turnOn(page)).toBeDisabled();
});

test('AdminShared_TurnOffDialog_ShouldWriteZeroAndOneProperly', async ({ mount, page }) => {
  await serve(page, () => withShared(sharedOn, { signedCount: 0, profileCount: 0 }));
  await mount(<AdminVoiceStory />);
  await turnOff(page).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('There are no voice profiles yet.');
  await expect(dialog).toContainText('Nobody has signed for this yet.');
});

test('AdminShared_TurnOffDialog_ShouldWriteOnePersonAndOneProfile', async ({ mount, page }) => {
  await serve(page, () => withShared(sharedOn, { signedCount: 1, profileCount: 1 }));
  await mount(<AdminVoiceStory />);
  await turnOff(page).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText(
    "The 1 voice profile stays and keeps working in its owner's own recordings.",
  );
  await expect(dialog).toContainText('The 1 person who signed keeps their choice');
});

test('AdminShared_AddPlaceDialog_ShouldLeaveOutThePeopleSentenceWhenNobodySigned', async ({
  mount,
  page,
}) => {
  await serve(page, () => withShared(sharedOn, { signedCount: 0 }));
  await mount(<AdminVoiceStory />);
  await card(page).getByRole('button', { name: 'Edit', exact: true }).click();
  await addBox(page).fill('Singapore');
  await addBox(page).press('Enter');
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('People who sign from now on confirm the new list.');
  await expect(dialog).not.toContainText('already signed');
});

test('AdminShared_AddPlaceDialog_ShouldWriteOnePerson', async ({ mount, page }) => {
  await serve(page, () => withShared(sharedOn, { signedCount: 1 }));
  await mount(<AdminVoiceStory />);
  await card(page).getByRole('button', { name: 'Edit', exact: true }).click();
  await addBox(page).fill('Singapore');
  await addBox(page).press('Enter');
  await expect(page.getByRole('alertdialog')).toContainText(
    "The person who already signed isn't asked again",
  );
});

const lines: [number, string, string][] = [
  [400, 'checklist_required', 'Tick all four before you turn shared matching on.'],
  [
    400,
    'places_required',
    'Keep at least one place, and no more than 50 of up to 60 characters each.',
  ],
  [400, 'invalid_request', 'Check the places and try again.'],
  [
    409,
    'voice_profiles_off',
    'Voice profiles are off, so shared matching can only be changed once they are on.',
  ],
];

for (const [status, code, line] of lines) {
  test(`AdminShared_TurnOn_${code}_ShouldShowItsSentence`, async ({ mount, page }) => {
    await serve(
      page,
      () => sharedOff,
      (_b, route) => route.fulfill({ status, json: { error: code } }),
    );
    await mount(<AdminVoiceStory />);
    await tickAll(page);
    await turnOn(page).click();
    await expect(card(page).getByRole('alert')).toHaveText(line);
  });
}

test('AdminShared_UnknownFailure_ShouldShowTheFallbackSentence', async ({ mount, page }) => {
  await serve(
    page,
    () => sharedOff,
    (_b, route) => route.fulfill({ status: 500, body: 'boom' }),
  );
  await mount(<AdminVoiceStory />);
  await tickAll(page);
  await turnOn(page).click();
  await expect(card(page).getByRole('alert')).toHaveText("Couldn't save. Try again.");
});

test('AdminShared_RemoveWhileOnFails_ShouldShowTheSentenceInTheCard', async ({ mount, page }) => {
  await serve(
    page,
    () => sharedOn,
    (_b, route) => route.fulfill({ status: 400, json: { error: 'places_required' } }),
  );
  await mount(<AdminVoiceStory />);
  await card(page).getByRole('button', { name: 'Edit', exact: true }).click();
  await removeBtn(page, 'Colorado').click();
  await expect(card(page).getByRole('alert')).toContainText('Keep at least one place');
});

test('AdminShared_DialogError_ShouldBeAnnouncedInsideTheDialogAndKeepItOpen', async ({
  mount,
  page,
}) => {
  await serve(
    page,
    () => sharedOn,
    (_b, route) => route.fulfill({ status: 409, json: { error: 'voice_profiles_off' } }),
  );
  await mount(<AdminVoiceStory />);
  await turnOff(page).click();
  const dialog = page.getByRole('alertdialog');
  await dialog.getByRole('button', { name: 'Turn off', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Voice profiles are off');
});

test('AdminShared_WhenTheAnswerHasNoShared_ShouldDropTheCardAndItsOpenDialog', async ({
  mount,
  page,
}) => {
  await serve(
    page,
    () => sharedOn,
    (_b, route) => route.fulfill({ json: noShared }),
  );
  await mount(<AdminVoiceStory />);
  await card(page).getByRole('button', { name: 'Edit', exact: true }).click();
  await addBox(page).fill('Singapore');
  await addBox(page).press('Enter');
  await page.getByRole('button', { name: 'Add Singapore', exact: true }).click();
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
});
