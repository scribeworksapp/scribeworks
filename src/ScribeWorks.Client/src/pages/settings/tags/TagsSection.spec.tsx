import { expect, test } from '@playwright/experimental-ct-react';
import { SUGGESTED_TAG_COLOURS } from '@scribeworks/core';
import type { Page } from 'playwright';
import { TagsSectionStory } from './TagsSectionStory';

const list = 'GET /api/tags';
const calls = (page: Page) => page.evaluate(() => (window as unknown as { calls: string[] }).calls);
const bodyOf = (call: string) => JSON.parse(call.replace(/^\w+ \S+ /, ''));

const row = (id: string, name: string, recordings: number, description = 'When it applies.') => ({
  id,
  name,
  description,
  colour: '#c23a9b',
  recordings,
});
const page1 = (rows: ReturnType<typeof row>[], fullLabel: string | null = null) => ({
  rows,
  countLabel: `${rows.length} of 50 tags`,
  fullLabel,
});

test('adds the first tag and shows it in the list', async ({ mount, page }) => {
  const added = {
    ...row('t1', 'Hiring', 0, 'Interviews and job ads.'),
    colour: SUGGESTED_TAG_COLOURS[0].hex,
  };
  const component = await mount(
    <TagsSectionStory
      routes={{}}
      inline={{
        [list]: [
          { status: 200, body: page1([]) },
          { status: 200, body: page1([added]) },
        ],
        'POST /api/tags': { status: 201, body: added },
      }}
    />,
  );
  await expect(component.getByText('No tags yet')).toBeVisible();
  await component.getByRole('button', { name: 'Add your first tag' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a tag' });
  await dialog.getByLabel('Name').fill('Hiring');
  await dialog.getByLabel('When does it apply?').fill('Interviews and job ads.');
  await dialog.getByRole('button', { name: 'Add tag' }).click();

  const post = (await calls(page)).find((c) => c.startsWith('POST'));
  expect(bodyOf(post!)).toMatchObject({
    name: 'Hiring',
    description: 'Interviews and job ads.',
    colour: SUGGESTED_TAG_COLOURS[0].hex,
  });
  await expect(page.getByRole('status')).toContainText('Hiring added.');
  await expect(component.getByTestId('tag-row')).toHaveCount(1);
  await expect(component.getByTestId('tag-row')).toContainText('Hiring');
  await expect(component.getByText('No tags yet')).toHaveCount(0);
  await expect(component.getByRole('heading', { name: 'Tags', level: 2 })).toBeFocused();
});

test("edits a tag's name, colour and description", async ({ mount, page }) => {
  const component = await mount(
    <TagsSectionStory
      routes={{}}
      inline={{
        [list]: { status: 200, body: page1([row('t1', 'Hiring', 14), row('t2', 'Board', 4)]) },
        'PUT /api/tags/t1': { status: 200, body: row('t1', 'Recruiting', 14) },
      }}
    />,
  );
  await component.getByRole('button', { name: 'Edit Hiring' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit Hiring' });
  await expect(
    dialog.getByText('The new name and colour show on the 14 recordings that have this tag.'),
  ).toBeVisible();
  await dialog.getByLabel('Name').fill('Recruiting');
  await dialog.getByLabel('Colour code').fill('1d76db');
  await dialog.getByLabel('When does it apply?').fill('Interviews.');
  await dialog.getByRole('button', { name: 'Save tag' }).click();

  const put = (await calls(page)).find((c) => c.startsWith('PUT'));
  expect(bodyOf(put!)).toEqual({
    name: 'Recruiting',
    description: 'Interviews.',
    colour: '#1d76db',
  });
  await expect(page.getByRole('status')).toContainText('Recruiting saved.');
});

test('the edit note says 1 recording, and nothing for 0', async ({ mount, page }) => {
  const component = await mount(
    <TagsSectionStory
      routes={{}}
      inline={{
        [list]: { status: 200, body: page1([row('t1', 'Hiring', 1), row('t2', 'Board', 0)]) },
      }}
    />,
  );
  await component.getByRole('button', { name: 'Edit Hiring' }).click();
  await expect(
    page.getByText('The new name and colour show on the 1 recording that has this tag.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await component.getByRole('button', { name: 'Edit Board' }).click();
  await expect(page.getByText(/The new name and colour show/)).toHaveCount(0);
});

test('a taken name stays in the dialog with the message', async ({ mount, page }) => {
  const component = await mount(
    <TagsSectionStory
      routes={{ [list]: 'tags/tags-page.json' }}
      inline={{
        'POST /api/tags': {
          status: 400,
          body: { error: 'You already have a tag called Hiring.', field: 'name' },
        },
      }}
    />,
  );
  await component.getByRole('button', { name: 'Add tag' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a tag' });
  await dialog.getByLabel('Name').fill('hiring');
  await dialog.getByRole('button', { name: 'Add tag' }).click();

  await expect(dialog.getByText('You already have a tag called Hiring.')).toBeVisible();
  await expect(dialog.getByLabel('Name')).toHaveAttribute('aria-invalid', 'true');
});

for (const [count, text] of [
  [
    14,
    'It comes off the 14 recordings that have it, and new summaries stop using it. The recordings and their summaries stay as they are.',
  ],
  [
    1,
    'It comes off the 1 recording that has it, and new summaries stop using it. The recordings and their summaries stay as they are.',
  ],
  [0, 'No recordings have it. New summaries stop using it.'],
] as const) {
  test(`deletes a tag after saying how many recordings lose it (${count})`, async ({
    mount,
    page,
  }) => {
    const component = await mount(
      <TagsSectionStory
        routes={{}}
        inline={{
          [list]: [
            { status: 200, body: page1([row('t1', 'Hiring', count)]) },
            { status: 200, body: page1([]) },
          ],
          'DELETE /api/tags/t1': { status: 204 },
        }}
      />,
    );
    await component.getByRole('button', { name: 'Delete Hiring' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Delete Hiring?' });
    await expect(dialog.getByText(text)).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await dialog.getByRole('button', { name: 'Delete tag' }).click();

    await expect(page.getByRole('status')).toContainText('Hiring deleted.');
    await expect(component.getByRole('heading', { name: 'Tags', level: 2 })).toBeFocused();
    expect((await calls(page)).some((c) => c.startsWith('DELETE /api/tags/t1'))).toBe(true);
  });
}

test('at 50 tags there is no adding, and the page says why', async ({ mount }) => {
  const full = 'You have 50 tags, the most you can have. Delete one to add another.';
  const rows = Array.from({ length: 50 }, (_, i) => row(`t${i}`, `Tag ${i}`, 0));
  const component = await mount(
    <TagsSectionStory routes={{}} inline={{ [list]: { status: 200, body: page1(rows, full) } }} />,
  );
  await expect(component.getByRole('button', { name: 'Add tag' })).toBeDisabled();
  await expect(component.getByText(full)).toBeVisible();
  await expect(component.getByText('50 of 50 tags')).toBeVisible();
});

test('a 409 from another tab shows the same message in the dialog', async ({ mount, page }) => {
  const full = 'You have 50 tags, the most you can have. Delete one to add another.';
  const component = await mount(
    <TagsSectionStory
      routes={{ [list]: 'tags/tags-page.json' }}
      inline={{ 'POST /api/tags': { status: 409, body: { error: full } } }}
    />,
  );
  await component.getByRole('button', { name: 'Add tag' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a tag' });
  await dialog.getByLabel('Name').fill('One more');
  await dialog.getByRole('button', { name: 'Add tag' }).click();
  await expect(dialog.getByText(full)).toBeVisible();
});

test('the recordings count opens the filtered list', async ({ mount }) => {
  const component = await mount(
    <TagsSectionStory
      routes={{}}
      inline={{
        [list]: { status: 200, body: page1([row('t1', 'Hiring', 14), row('t2', 'Board', 0)]) },
      }}
    />,
  );
  await expect(component.getByRole('link', { name: /14/ })).toHaveAttribute('href', '/?tag=t1');
  await expect(component.getByRole('link', { name: /0/ })).toHaveCount(0);
});

test('says that server webhooks get the tags', async ({ mount }) => {
  const component = await mount(<TagsSectionStory routes={{ [list]: 'tags/tags-page.json' }} />);
  await expect(
    component.getByText(
      'Only you see your tags in ScribeWorks. Webhooks an admin sets up for the server get them too.',
    ),
  ).toBeVisible();
});

test('a failed read can be tried again', async ({ mount, page }) => {
  const component = await mount(
    <TagsSectionStory
      routes={{}}
      inline={{
        [list]: [
          { status: 500, body: { error: 'x' } },
          { status: 200, body: page1([row('t1', 'Hiring', 14), row('t2', 'Board', 4)]) },
        ],
      }}
    />,
  );
  await expect(component.getByTestId('tags-error')).toBeVisible();
  await component.getByRole('button', { name: 'Retry' }).click();
  await expect(component.getByTestId('tag-row')).toHaveCount(2);
  await expect(component.getByTestId('tags-error')).toHaveCount(0);
  expect((await calls(page)).filter((c) => c === 'GET /api/tags')).toHaveLength(2);
});

test('a failed reload shows the error above the table, with Retry', async ({ mount }) => {
  const component = await mount(
    <TagsSectionStory
      routes={{}}
      inline={{
        [list]: [
          { status: 200, body: page1([row('t1', 'Hiring', 14)]) },
          { status: 500, body: { error: 'x' } },
          { status: 200, body: page1([row('t1', 'Hiring', 14)]) },
        ],
        'DELETE /api/tags/t2': { status: 204 },
        'PUT /api/tags/t1': { status: 200, body: row('t1', 'Hiring', 14) },
      }}
    />,
  );
  await component.getByRole('button', { name: 'Edit Hiring' }).click();
  await component.page().getByRole('button', { name: 'Save tag' }).click();
  await expect(component.getByTestId('tags-error')).toBeVisible();
  await expect(component.getByTestId('tag-row')).toHaveCount(1);
  await component.getByRole('button', { name: 'Retry' }).click();
  await expect(component.getByTestId('tags-error')).toHaveCount(0);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`w1-tags (${scheme})`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const component = await mount(<TagsSectionStory routes={{ [list]: 'tags/tags-page.json' }} />);
    await expect(component.getByTestId('tag-row')).toHaveCount(9);
    await expect(component).toHaveScreenshot(`w1-tags-${scheme}.png`);
  });

  test(`w3-delete-tag (${scheme})`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const component = await mount(<TagsSectionStory routes={{ [list]: 'tags/tags-page.json' }} />);
    await component.getByRole('button', { name: 'Delete Hiring' }).click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await expect(page.getByRole('alertdialog')).toHaveScreenshot(`w3-delete-tag-${scheme}.png`);
  });

  test(`w4-no-tags (${scheme})`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const component = await mount(
      <TagsSectionStory routes={{ [list]: 'tags/tags-page-empty.json' }} />,
    );
    await expect(component.getByText('No tags yet')).toBeVisible();
    await expect(component).toHaveScreenshot(`w4-no-tags-${scheme}.png`);
  });
}
