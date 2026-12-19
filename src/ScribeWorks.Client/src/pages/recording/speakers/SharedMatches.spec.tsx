import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright';
import type { RecordingPage, SpeakerRow } from '../../../api/recordingsTypes';
import { goldenFile, goldenRecordingId, type GoldenName } from './goldens';
import { SpeakersStory } from './SpeakersStory';
import { testIds } from './testIds';

function readGolden(name: GoldenName): RecordingPage {
  return JSON.parse(
    readFileSync(new URL(`../../../../../contracts/${goldenFile(name)}`, import.meta.url), 'utf8'),
  ) as RecordingPage;
}

const route = { hooksConfig: { route: `/recordings/${goldenRecordingId}` } };
const card = (component: Locator) => component.getByTestId(testIds.speakersCard);
const row = (component: Locator, id: string) =>
  card(component).locator(`[data-speaker-id="${id}"]`);
const named = (golden: RecordingPage, name: string) =>
  golden.speakers.rows.find((r) => r.name === name)!;

// The reply of the server after an undo: the row has no match and no name; the note is whatever the test gives.
function undone(golden: RecordingPage, id: string, note: string | null): RecordingPage {
  const view = structuredClone(golden);
  const target = view.speakers.rows.find((r) => r.id === id)!;
  Object.assign(target, {
    name: null,
    label: `Speaker ${target.number}`,
    initials: String(target.number),
    isYou: false,
    match: null,
    matchTip: null,
    unmatch: null,
    unmatchLabel: null,
  });
  view.speakers.matchNote = note;
  return view;
}

async function serve(
  page: Page,
  golden: RecordingPage,
  answer: RecordingPage | { status: number; error: string },
) {
  const posted: { id: string; body: string | null }[] = [];
  await page.route(`**/api/recordings/${goldenRecordingId}`, (r) =>
    r.request().method() === 'GET' ? r.fulfill({ json: golden }) : r.fallback(),
  );
  await page.route(`**/api/recordings/${goldenRecordingId}/speakers/*/unmatch`, (r) => {
    posted.push({ id: r.request().url().split('/').at(-2)!, body: r.request().postData() });
    return 'error' in answer
      ? r.fulfill({ status: answer.status, json: { error: answer.error } })
      : r.fulfill({ json: answer });
  });
  return posted;
}

const openMenu = async (component: Locator, speaker: SpeakerRow) => {
  await row(component, speaker.id)
    .getByRole('button', { name: `Actions for ${speaker.label}` })
    .click();
  return row(component, speaker.id).getByRole('menu', { name: /^Actions for/ });
};

test.describe('the tip on the chip', () => {
  test('Tip_OnOwnAndOnLenasChip_ShouldShowTheServersWordsOnHoverFocusAndEscape', async ({
    mount,
    page,
  }) => {
    const golden = readGolden('speakers-shared-owner');
    await serve(page, golden, { status: 500, error: 'unused' });
    const component = await mount(<SpeakersStory />, route);

    for (const [name, tip] of [
      ['Sam Lee', 'Recognised from your voice profile'],
      ['Lena Fischer', 'Recognised from Lena’s voice profile'.replace('’', "'")],
    ]) {
      const chip = row(component, named(golden, name).id).getByTestId(testIds.matchChip);
      await expect(chip).toHaveAttribute('title', tip);
      await chip.hover();
      await expect(page.getByRole('tooltip')).toHaveText(tip);
      await page.mouse.move(0, 0);
      await expect(page.getByRole('tooltip')).toHaveCount(0);
      await chip.focus();
      await expect(page.getByRole('tooltip')).toHaveText(tip);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('tooltip')).toHaveCount(0);
    }
  });

  test('Tip_OnAViewersCard_ShouldNameWhoseProfileItCameFrom', async ({ mount, page }) => {
    const golden = readGolden('speakers-shared-viewer');
    await serve(page, golden, { status: 500, error: 'unused' });
    const component = await mount(<SpeakersStory />, route);
    const chip = row(component, named(golden, 'Sam Lee').id).getByTestId(testIds.matchChip);

    await chip.focus();
    await expect(page.getByRole('tooltip')).toHaveText("Recognised from Sam's voice profile");
  });
});

test.describe('the note', () => {
  for (const [golden, text] of [
    [
      'speakers-shared-owner',
      'Matched names come from voice profiles: yours, and those of colleagues who signed for it. Names you give by hand are never changed.',
    ],
    ['speakers-shared-viewer', 'Matched names come from voice profiles.'],
    ['speakers-shared-named', "You're named here from your voice profile. Wrong? Not me"],
  ] as const) {
    test(`Note_On_${golden}_ShouldShowTheServersWords`, async ({ mount, page }) => {
      await serve(page, readGolden(golden), { status: 500, error: 'unused' });
      const component = await mount(<SpeakersStory />, route);

      await expect(component.getByTestId(testIds.matchNote)).toHaveText(text);
    });
  }

  test('Note_WhenTheServerSendsNone_ShouldShowTodaysSentence', async ({ mount, page }) => {
    const golden = readGolden('speakers-shared-owner');
    golden.speakers.matchNote = null;
    await serve(page, golden, { status: 500, error: 'unused' });
    const component = await mount(<SpeakersStory />, route);

    await expect(component.getByTestId(testIds.matchNote)).toHaveText(
      'Matched and "Is this you?" come from your voice profile. Names you give by hand are never changed.',
    );
  });

  test('Note_ForAnotherViewer_ShouldHaveNoNotMe', async ({ mount, page }) => {
    await serve(page, readGolden('speakers-shared-viewer'), { status: 500, error: 'unused' });
    const component = await mount(<SpeakersStory />, route);

    await expect(
      card(component).getByRole('button', { name: /Rename|Actions|Identify|Name|Not|Play/ }),
    ).toHaveCount(0);
    await expect(card(component).getByRole('menu')).toHaveCount(0);
  });
});

test.describe('Not <name> in the menu', () => {
  test('NotLena_ShouldPostUnmatchApplyTheReplyAndFocusTheHeading', async ({ mount, page }) => {
    const golden = readGolden('speakers-shared-owner');
    const lena = named(golden, 'Lena Fischer');
    const posted = await serve(page, golden, undone(golden, lena.id, null));
    const component = await mount(<SpeakersStory />, route);
    const menu = await openMenu(component, lena);

    expect(
      await menu
        .getByRole('menuitem')
        .evaluateAll((items) => items.map((i) => i.getAttribute('aria-label'))),
    ).toEqual([null, 'Not Lena Fischer']);
    await expect(menu.getByTestId(testIds.notMeMenuItem)).toContainText(
      'Unnames this speaker. Lena won’t be matched again in this recording.',
    );
    await menu.getByRole('menuitem', { name: 'Not Lena Fischer' }).click();

    await expect(menu).toHaveCount(0);
    await expect(row(component, lena.id).getByTestId(testIds.matchChip)).toHaveCount(0);
    await expect(row(component, lena.id)).toContainText('Speaker 3');
    expect(posted).toEqual([{ id: lena.id, body: null }]);
    await expect(card(component).getByRole('heading', { name: /^Speakers/ })).toBeFocused();
  });

  test('NotLena_WhenItFails_ShouldShowTheLineAndKeepTheMenuOpen', async ({ mount, page }) => {
    const golden = readGolden('speakers-shared-owner');
    const lena = named(golden, 'Lena Fischer');
    await serve(page, golden, { status: 409, error: 'speakers_busy' });
    const component = await mount(<SpeakersStory />, route);
    const menu = await openMenu(component, lena);

    await menu.getByRole('menuitem', { name: 'Not Lena Fischer' }).click();

    await expect(menu.getByRole('alert')).toHaveText(
      'Speakers are being identified. Try again when that’s done.',
    );
    await expect(menu.getByRole('menuitem', { name: 'Not Lena Fischer' })).toBeEnabled();
    await expect(row(component, lena.id).getByTestId(testIds.matchChip)).toHaveCount(1);
  });

  test('OwnNotMe_OnTheSharedGolden_ShouldKeepTodaysItemAndCall', async ({ mount, page }) => {
    const golden = readGolden('speakers-shared-owner');
    const sam = named(golden, 'Sam Lee');
    const calls: string[] = [];
    await page.route(`**/api/recordings/${goldenRecordingId}`, (r) =>
      r.request().method() === 'GET' ? r.fulfill({ json: golden }) : r.fallback(),
    );
    await page.route(`**/api/recordings/${goldenRecordingId}/speakers/*/me`, (r) => {
      calls.push(r.request().postData() ?? '');
      return r.fulfill({ json: undone(golden, sam.id, null) });
    });
    const component = await mount(<SpeakersStory />, route);
    const menu = await openMenu(component, sam);

    await expect(menu.getByTestId(testIds.notMeMenuItem)).toContainText(
      'It won’t be matched to you again in this recording.',
    );
    await menu.getByRole('menuitem', { name: 'Not me' }).click();

    await expect(menu).toHaveCount(0);
    expect(calls).toEqual(['{"isMe":false}']);
  });

  test('NotLena_OnALoneMatchedSpeaker_ShouldBeOffered', async ({ mount, page }) => {
    const golden = readGolden('speakers-shared-owner');
    const lena = named(golden, 'Lena Fischer');
    golden.speakers.rows = [lena];
    await serve(page, golden, { status: 500, error: 'unused' });
    const component = await mount(<SpeakersStory />, route);
    const menu = await openMenu(component, lena);

    await expect(menu.getByRole('menuitem')).toHaveCount(1);
    await expect(menu.getByRole('menuitem', { name: 'Not Lena Fischer' })).toBeVisible();
  });
});

test.describe('Not me as the named person', () => {
  test('NotMe_AsAViewer_ShouldPostUnmatchShowTheReplyAndFocusTheHeading', async ({
    mount,
    page,
  }) => {
    const golden = readGolden('speakers-shared-named');
    const lena = named(golden, 'Lena Fischer');
    const posted = await serve(
      page,
      golden,
      undone(golden, lena.id, 'Matched names come from voice profiles.'),
    );
    const component = await mount(<SpeakersStory />, route);

    await expect(card(component).getByRole('menu')).toHaveCount(0);
    await expect(card(component).getByRole('button', { name: /Rename|Actions/ })).toHaveCount(0);
    await card(component).getByRole('button', { name: 'Not me' }).click();

    await expect(row(component, lena.id)).toContainText('Speaker 3');
    await expect(row(component, lena.id).getByTestId(testIds.matchChip)).toHaveCount(0);
    await expect(component.getByTestId(testIds.matchNote)).toHaveText(
      'Matched names come from voice profiles.',
    );
    await expect(card(component).getByRole('button', { name: 'Not me' })).toHaveCount(0);
    expect(posted).toEqual([{ id: lena.id, body: null }]);
    await expect(card(component).getByRole('heading', { name: /^Speakers/ })).toBeFocused();
  });

  test('NotMe_WhenTheReplyHasNoNote_ShouldDropTheNotMeButton', async ({ mount, page }) => {
    const golden = readGolden('speakers-shared-named');
    const lena = named(golden, 'Lena Fischer');
    await serve(page, golden, undone(golden, lena.id, null));
    const component = await mount(<SpeakersStory />, route);

    await card(component).getByRole('button', { name: 'Not me' }).click();

    await expect(card(component).getByRole('button', { name: 'Not me' })).toHaveCount(0);
    await expect(card(component).getByRole('heading', { name: /^Speakers/ })).toBeFocused();
  });

  test('NotMe_WhenItFails_ShouldShowTheLineAndKeepTheButton', async ({ mount, page }) => {
    const golden = readGolden('speakers-shared-named');
    await serve(page, golden, { status: 404, error: 'not_found' });
    const component = await mount(<SpeakersStory />, route);
    const button = card(component).getByRole('button', { name: 'Not me' });

    await button.click();

    await expect(card(component).getByRole('alert')).toHaveText('Couldn’t save that. Try again.');
    await expect(button).toBeEnabled();
    await expect(
      row(component, named(golden, 'Lena Fischer').id).getByTestId(testIds.matchChip),
    ).toHaveCount(1);
  });
});
