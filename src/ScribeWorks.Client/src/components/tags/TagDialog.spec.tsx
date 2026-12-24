import { expect, test } from '@playwright/experimental-ct-react';
import { TagDialogStory } from './TagDialogStory';

test('adds a tag with a typed colour', async ({ mount, page }) => {
  const c = await mount(<TagDialogStory />);
  await c.getByRole('button', { name: 'Open' }).click();
  const d = page.getByRole('dialog', { name: 'Add a tag' });
  await d.getByLabel('Name').fill('Hiring');
  await d.getByLabel('Colour code').fill('C23A9B');
  await expect(d.getByRole('button', { name: 'Pink, #c23a9b' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await d.getByLabel('When does it apply?').fill('Interviews and job ads.');
  await expect(d.getByText('23 of 200')).toBeVisible();
  await d.getByRole('button', { name: 'Add tag' }).click();
  await expect(c.getByTestId('saved')).toHaveText(
    JSON.stringify([{ name: 'Hiring', description: 'Interviews and job ads.', colour: '#c23a9b' }]),
  );
});

test('a taken name shows under Name', async ({ mount, page }) => {
  const c = await mount(
    <TagDialogStory refuse={{ message: 'You already have a tag called Hiring.', field: 'name' }} />,
  );
  await c.getByRole('button', { name: 'Open' }).click();
  const d = page.getByRole('dialog', { name: 'Add a tag' });
  await d.getByLabel('Name').fill('hiring');
  await d.getByRole('button', { name: 'Add tag' }).click();
  const message = d.getByText('You already have a tag called Hiring.');
  await expect(message).toBeVisible();
  await expect(d.getByLabel('Name')).toHaveAttribute('aria-invalid', 'true');
  await expect(d.getByLabel('Name')).toHaveAttribute('aria-describedby', 'tag-name-error');
  await expect(d.getByRole('button', { name: 'Add tag' })).toBeEnabled();
});

test('an error with no field shows above the buttons', async ({ mount, page }) => {
  const c = await mount(
    <TagDialogStory refuse={{ message: 'You have 50 tags, the most you can have.' }} />,
  );
  await c.getByRole('button', { name: 'Open' }).click();
  const d = page.getByRole('dialog', { name: 'Add a tag' });
  await d.getByLabel('Name').fill('Hiring');
  await d.getByRole('button', { name: 'Add tag' }).click();
  await expect(d.getByRole('alert')).toHaveText('You have 50 tags, the most you can have.');
});

test('a bad code keeps the sample and blocks saving', async ({ mount, page }) => {
  const c = await mount(
    <TagDialogStory initial={{ name: 'Hiring', description: '', colour: '#6b6560' }} />,
  );
  await c.getByRole('button', { name: 'Open' }).click();
  const d = page.getByRole('dialog', { name: 'Add a tag' });
  const code = d.getByLabel('Colour code');
  await code.fill('#c23a9');
  await expect(d.getByText('Use # and six characters, such as #1d76db.')).toHaveCount(0);
  await d.getByLabel('When does it apply?').focus();
  await expect(d.getByText('Use # and six characters, such as #1d76db.')).toBeVisible();
  // The sample and the swatch still show the last colour that worked.
  await expect(d.getByRole('button', { name: 'Grey, #6b6560' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(d.getByLabel('Pick any colour')).toHaveValue('#6b6560');
  await d.getByRole('button', { name: 'Add tag' }).click();
  await expect(c.getByTestId('saved')).toHaveText('[]');
  await expect(page.getByRole('dialog', { name: 'Add a tag' })).toBeVisible();
  // Fixing it clears the message and saving works.
  await code.fill('c23a9b');
  await expect(d.getByText('Use # and six characters, such as #1d76db.')).toHaveCount(0);
  await d.getByRole('button', { name: 'Add tag' }).click();
  await expect(c.getByTestId('saved')).toContainText('#c23a9b');
});

test('the arrows pick a new colour and fill in its code', async ({ mount, page }) => {
  const c = await mount(
    <TagDialogStory initial={{ name: 'Hiring', description: '', colour: '#6b6560' }} />,
  );
  await c.getByRole('button', { name: 'Open' }).click();
  const d = page.getByRole('dialog', { name: 'Add a tag' });
  const code = d.getByLabel('Colour code');
  await expect(code).toHaveValue('#6b6560');
  await d.getByRole('button', { name: 'Try another colour' }).click();
  const next = await code.inputValue();
  expect(next).toMatch(/^#[0-9a-f]{6}$/);
  expect(next).not.toBe('#6b6560');
  await expect(d.getByLabel('Pick any colour')).toHaveValue(next);
});

test('works with the keyboard alone and gives focus back', async ({ mount, page }) => {
  const c = await mount(<TagDialogStory />);
  const opener = c.getByRole('button', { name: 'Open' });
  await opener.focus();
  await page.keyboard.press('Enter');
  const d = page.getByRole('dialog', { name: 'Add a tag' });
  await expect(d.getByLabel('Name')).toBeFocused();
  await page.keyboard.type('Hiring');
  // Name -> picker -> code -> arrows -> eight swatches -> description -> Cancel -> Add tag.
  for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');
  await expect(d.getByRole('button', { name: 'Try another colour' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(d.getByRole('button', { name: 'Grey, #6b6560' })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await expect(d.getByRole('button', { name: 'Brown, #a0622d' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  for (let i = 0; i < 7; i++) await page.keyboard.press('Tab');
  await expect(d.getByLabel('When does it apply?')).toBeFocused();
  await page.keyboard.type('Interviews.');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(d.getByRole('button', { name: 'Add tag' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(c.getByTestId('saved')).toHaveText(
    JSON.stringify([{ name: 'Hiring', description: 'Interviews.', colour: '#a0622d' }]),
  );
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('edit keeps the name the tag had in the heading and opens in Name', async ({
  mount,
  page,
}) => {
  const c = await mount(
    <TagDialogStory
      mode="edit"
      initial={{ name: 'Hiring', description: 'Interviews.', colour: '#c23a9b' }}
      note="Changing this doesn't change recordings that already have the tag."
    />,
  );
  await c.getByRole('button', { name: 'Open' }).click();
  const d = page.getByRole('dialog', { name: 'Edit Hiring' });
  await expect(d.getByLabel('Name')).toBeFocused();
  await d.getByLabel('Name').fill('Recruiting');
  await expect(page.getByRole('heading', { name: 'Edit Hiring' })).toBeVisible();
  await expect(d.getByText("Changing this doesn't change recordings")).toBeVisible();
  await expect(d.getByRole('button', { name: 'Save tag' })).toBeVisible();
});

test('a new tag whose name is filled in opens in the description', async ({ mount, page }) => {
  const c = await mount(
    <TagDialogStory initial={{ name: 'Hiring', description: '', colour: '#6b6560' }} />,
  );
  await c.getByRole('button', { name: 'Open' }).click();
  await expect(
    page.getByRole('dialog', { name: 'Add a tag' }).getByLabel('When does it apply?'),
  ).toBeFocused();
});

for (const scheme of ['light', 'dark'] as const) {
  test(`add dialog in ${scheme}`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const c = await mount(
      <TagDialogStory
        initial={{
          name: 'Hiring',
          description: 'Interviews, candidates, job ads and headcount.',
          colour: '#c23a9b',
        }}
      />,
    );
    await c.getByRole('button', { name: 'Open' }).click();
    await expect(page.getByRole('dialog', { name: 'Add a tag' })).toHaveScreenshot(
      `tag-dialog-${scheme}.png`,
    );
  });
}
