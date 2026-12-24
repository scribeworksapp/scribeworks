import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { readFileSync } from 'node:fs';
import type { RecordingPage } from '../../../api/recordingsTypes';
import type { TagRow, TagView } from '../../../api/tagsTypes';
import { pushLive } from '../../../test-support/live';
import { RecordingPageStory } from '../../RecordingPageStory';

const read = (path: string) =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as never;
const golden = read('../../../../../contracts/recordings/recording-page.json') as RecordingPage;
const ready = read(
  '../../../../../contracts/summaries/summary-card-ready.json',
) as RecordingPage['summary'];
const running = read(
  '../../../../../contracts/summaries/summary-card-running.json',
) as RecordingPage['summary'];
const id = golden.id;
const route = { hooksConfig: { route: `/recordings/${id}` } };

const row = (
  n: number,
  name: string,
  description = 'When it applies.',
  colour = '#5562d6',
): TagRow => ({
  id: `tag-${n}`,
  name,
  description,
  colour,
  recordings: 1,
});
const rows = [
  row(1, 'Acme rollout'),
  row(2, 'Board'),
  row(3, 'Budget'),
  row(4, 'Learning', '', '#f4f4f4'),
];
const view = (r: TagRow): TagView => ({ id: r.id, name: r.name, colour: r.colour });

type Options = {
  tags?: TagView[] | null;
  state?: RecordingPage['summary'];
  list?: TagRow[] | 'fails';
  fullLabel?: string | null;
  // Answers for PUT and DELETE of a tag on the recording.
  refuse?: { status: number; message: string } | null;
  // Putting this tag id on fails after a delay, while any other goes through.
  slowFail?: { tagId: string; message: string };
};

type Calls = { list: number; calls: string[] };

async function setup(page: Page, o: Options = {}): Promise<Calls> {
  const seen: Calls = { list: 0, calls: [] };
  const card = { ...(o.state ?? ready), tags: o.tags === undefined ? [view(rows[0])] : o.tags };
  await page.route(`**/api/recordings/${id}`, (r) =>
    r.fulfill({ json: { ...golden, summary: card } }),
  );
  await page.route('**/api/tags', async (r) => {
    if (r.request().method() === 'POST') {
      const body = r.request().postDataJSON() as {
        name: string;
        description: string;
        colour: string;
      };
      seen.calls.push(`POST ${body.name}`);
      return r.fulfill({
        status: 201,
        json: { id: 'tag-new', ...body, recordings: 0 },
      });
    }
    seen.list++;
    if (o.list === 'fails') return r.fulfill({ status: 500, json: { error: 'no' } });
    const list = o.list ?? rows;
    return r.fulfill({
      json: { rows: list, countLabel: `${list.length} of 50 tags`, fullLabel: o.fullLabel ?? null },
    });
  });
  await page.route(`**/api/recordings/${id}/tags/*`, async (r) => {
    const method = r.request().method();
    const tag = r.request().url().split('/').pop();
    seen.calls.push(`${method} ${tag}`);
    if (method === 'PUT' && o.slowFail?.tagId === tag) {
      await new Promise((x) => setTimeout(x, 500));
      return r.fulfill({ status: 404, json: { error: o.slowFail?.message } });
    }
    if (o.refuse) return r.fulfill({ status: o.refuse.status, json: { error: o.refuse.message } });
    return r.fulfill({ status: 204, body: '' });
  });
  return seen;
}

test.beforeEach(async ({ page }) => {
  await page.route(`**/api/recordings/${id}/audio**`, (r) =>
    r.fulfill({ body: Buffer.alloc(100), contentType: 'audio/wav' }),
  );
});

const tagsRow = (page: Page) => page.getByTestId('recording-tags');
const chip = (page: Page, name: string) => tagsRow(page).locator('.tag-chip', { hasText: name });
const openPicker = async (page: Page) => {
  await tagsRow(page).getByRole('button', { name: 'Tag', exact: true }).click();
  await expect(page.getByRole('listbox')).toBeVisible();
};

test('ticking a tag puts it on at once, and unticking takes it off', async ({ mount, page }) => {
  const seen = await setup(page);
  await mount(<RecordingPageStory />, route);
  await openPicker(page);

  await page.getByRole('option', { name: /Board/ }).click();
  await expect(chip(page, 'Board')).toBeVisible();
  await expect(page.getByRole('option', { name: /Board/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.getByRole('option', { name: /Board/ }).click();
  await expect(chip(page, 'Board')).toHaveCount(0);
  expect(seen.calls).toEqual(['PUT tag-2', 'DELETE tag-2']);
  // Ticks show no toast.
  await expect(page.getByRole('status')).not.toContainText('Board');
});

test('removing a tag with its x takes it off, and Undo puts it back', async ({ mount, page }) => {
  const seen = await setup(page, { tags: [view(rows[0]), view(rows[2])] });
  await mount(<RecordingPageStory />, route);

  await page.getByRole('button', { name: 'Remove Budget' }).click();
  await expect(chip(page, 'Budget')).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText('Removed Budget.');
  await expect(tagsRow(page).getByRole('button', { name: 'Tag', exact: true })).toBeFocused();

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(chip(page, 'Budget')).toBeVisible();
  expect(seen.calls).toEqual(['DELETE tag-3', 'PUT tag-3']);
});

test('a change the server refuses goes back, with a message', async ({ mount, page }) => {
  await setup(page, { refuse: { status: 404, message: 'That tag isn’t on your list.' } });
  await mount(<RecordingPageStory />, route);
  await openPicker(page);

  await page.getByRole('option', { name: /Board/ }).click();
  await expect(page.getByRole('status')).toContainText('That tag isn’t on your list.');
  await expect(chip(page, 'Board')).toHaveCount(0);
});

test('two quick ticks both stay', async ({ mount, page }) => {
  const seen = await setup(page, { slowFail: { tagId: 'tag-2', message: 'Board was refused.' } });
  await mount(<RecordingPageStory />, route);
  await openPicker(page);

  await page.getByRole('option', { name: /Board/ }).click();
  await page.getByRole('option', { name: /Budget/ }).click();
  await expect(chip(page, 'Board')).toBeVisible();
  await expect(chip(page, 'Budget')).toBeVisible();
  // Board's refusal arrives after Budget was put on; only Board goes back.
  await expect(page.getByRole('status')).toContainText('Board was refused.');
  await expect.poll(() => seen.calls).toEqual(['PUT tag-2', 'PUT tag-3']);
  await expect(chip(page, 'Board')).toHaveCount(0);
  await expect(chip(page, 'Budget')).toBeVisible();
  await expect(chip(page, 'Acme rollout')).toBeVisible();
});

test('clicking an option keeps focus in the picker, so Escape goes back to + Tag', async ({
  mount,
  page,
}) => {
  await setup(page);
  await mount(<RecordingPageStory />, route);
  await openPicker(page);

  await page.getByRole('option', { name: /Board/ }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(tagsRow(page).getByRole('button', { name: 'Tag', exact: true })).toBeFocused();
});

test('closing the Add a tag dialog closes the picker and focuses + Tag', async ({
  mount,
  page,
}) => {
  await setup(page);
  await mount(<RecordingPageStory />, route);
  await openPicker(page);

  await page.getByRole('combobox').fill('Globex');
  await page.getByRole('option', { name: 'New tag “Globex”' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(tagsRow(page).getByRole('button', { name: 'Tag', exact: true })).toBeFocused();
});

test('a new tag the recording refuses stays on the list, with a message', async ({
  mount,
  page,
}) => {
  const seen = await setup(page, {
    refuse: { status: 404, message: 'No such recording.' },
  });
  await mount(<RecordingPageStory />, route);
  await openPicker(page);

  await page.getByRole('combobox').fill('Globex');
  await page.getByRole('option', { name: 'New tag “Globex”' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Add tag' }).click();

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText('couldn’t put it on this recording');
  await expect(chip(page, 'Globex')).toHaveCount(0);
  expect(seen.calls).toEqual(['POST Globex', 'PUT tag-new']);
  expect(seen.list).toBe(2);
});

test('making a new tag puts it on the list and on the recording', async ({ mount, page }) => {
  const seen = await setup(page);
  await mount(<RecordingPageStory />, route);
  await openPicker(page);

  await page.getByRole('combobox').fill('Globex');
  await page.getByRole('option', { name: 'New tag “Globex”' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Name')).toHaveValue('Globex');
  await expect(dialog).toContainText('It goes on your list and on this recording.');
  await dialog.getByRole('button', { name: 'Add tag' }).click();

  await expect(chip(page, 'Globex')).toBeVisible();
  await expect(page.getByRole('status')).toContainText(
    'Added Globex to your tags and to this recording.',
  );
  expect(seen.calls).toEqual(['POST Globex', 'PUT tag-new']);
  expect(seen.list).toBe(2);
});

test('the picker works with the keyboard alone', async ({ mount, page }) => {
  await setup(page);
  await mount(<RecordingPageStory />, route);
  const plus = tagsRow(page).getByRole('button', { name: 'Tag', exact: true });
  await plus.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('combobox')).toBeFocused();

  await page.keyboard.type('b');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(chip(page, 'Budget')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(plus).toBeFocused();
});

test('at 50 tags the picker says why there is no new tag', async ({ mount, page }) => {
  const full = 'You have 50 tags, the most you can have. Delete one to add another.';
  await setup(page, { fullLabel: full });
  await mount(<RecordingPageStory />, route);
  await openPicker(page);

  await page.getByRole('combobox').fill('Globex');
  await expect(page.getByText(full)).toBeVisible();
  await expect(page.getByRole('option', { name: /New tag/ })).toHaveCount(0);
});

test("a viewer sees no tags and the page doesn't ask for the list", async ({ mount, page }) => {
  const seen = await setup(page, { tags: null });
  await page.route(`**/api/recordings/${id}`, (r) =>
    r.fulfill({
      json: {
        ...golden,
        access: 'viewer',
        ownerName: 'Sam Lee',
        summary: { ...ready, tags: null },
      },
    }),
  );
  const component = await mount(<RecordingPageStory />, route);

  await expect(component.getByRole('heading', { name: golden.title })).toBeVisible();
  await expect(tagsRow(page)).toHaveCount(0);
  expect(seen.list).toBe(0);
});

test('with no tags in the list the page looks as it does today', async ({ mount, page }) => {
  await setup(page, { tags: [], list: [] });
  const component = await mount(<RecordingPageStory />, route);

  await expect(component.getByRole('heading', { name: golden.title })).toBeVisible();
  await expect(tagsRow(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Tag', exact: true })).toHaveCount(0);
});

test('tags show on a recording too short for a summary', async ({ mount, page }) => {
  await setup(page, { state: { ...ready, state: 'tooShort' } as never });
  await mount(<RecordingPageStory />, route);

  await expect(chip(page, 'Acme rollout')).toBeVisible();
  await expect(tagsRow(page).getByRole('button', { name: 'Tag', exact: true })).toBeVisible();
});

test('a list that cannot be read shows the tags with no x and no Tag button', async ({
  mount,
  page,
}) => {
  await setup(page, { list: 'fails' });
  await mount(<RecordingPageStory />, route);

  await expect(chip(page, 'Acme rollout')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove Acme rollout' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Tag', exact: true })).toHaveCount(0);
});

test('tags that arrive with a finished summary replace the ones shown', async ({ mount, page }) => {
  // The summary is still being written; its poll brings the finished card with the model's tags.
  await setup(page, { state: running });
  await page.route(`**/api/recordings/${id}/summary`, (r) =>
    r.fulfill({ json: { ...ready, tags: [view(rows[1])] } }),
  );
  await mount(<RecordingPageStory />, route);
  await expect(chip(page, 'Acme rollout')).toBeVisible();

  await expect(chip(page, 'Board')).toBeVisible({ timeout: 10000 });
  await expect(chip(page, 'Acme rollout')).toHaveCount(0);
});

test('a live re-read brings the tags that were saved', async ({ mount, page }) => {
  await setup(page);
  await mount(<RecordingPageStory />, route);
  await expect(chip(page, 'Acme rollout')).toBeVisible();

  await page.unroute(`**/api/recordings/${id}`);
  await page.route(`**/api/recordings/${id}`, (r) =>
    r.fulfill({ json: { ...golden, summary: { ...ready, tags: [view(rows[1])] } } }),
  );
  await pushLive(page, { type: 'recordingChanged', recordingId: id } as never);

  await expect(chip(page, 'Board')).toBeVisible();
  await expect(chip(page, 'Acme rollout')).toHaveCount(0);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`tags shots (${scheme})`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await setup(page, { tags: [view(rows[0]), view(rows[2])] });
    await mount(<RecordingPageStory />, route);
    const strip = tagsRow(page);
    await expect(strip.getByText('Budget')).toBeVisible();
    await expect(strip).toHaveScreenshot(`tags-row-${scheme}.png`);

    await openPicker(page);
    await expect(page.getByText('No description, by hand only')).toBeVisible();
    const top = (await strip.boundingBox())!;
    const popover = (await page.getByRole('listbox').locator('..').boundingBox())!;
    const clip = {
      x: top.x,
      y: top.y,
      width: Math.max(top.width, popover.width),
      height: popover.y + popover.height - top.y,
    };
    await expect(page).toHaveScreenshot(`tags-picker-${scheme}.png`, { clip });
  });

  test(`tags empty row shot (${scheme})`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await setup(page, { tags: [] });
    await mount(<RecordingPageStory />, route);
    await expect(tagsRow(page).getByRole('button', { name: 'Tag', exact: true })).toBeVisible();
    await expect(tagsRow(page)).toHaveScreenshot(`tags-empty-${scheme}.png`);
  });
}
