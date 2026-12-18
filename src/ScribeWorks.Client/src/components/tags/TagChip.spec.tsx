import { expect, test } from '@playwright/experimental-ct-react';
import { TagChip } from './TagChip';
import { TagChipStory } from './TagChipStory';

for (const scheme of ['light', 'dark'] as const) {
  test(`chips in ${scheme}: with and without remove, small, small and active`, async ({
    mount,
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const c = await mount(<TagChipStory />);
    await expect(c).toHaveScreenshot(`tag-chips-${scheme}.png`);
  });
}

test('a 40-character name is cut with an ellipsis and keeps its full text in title', async ({
  mount,
  page,
}) => {
  const name = 'Quarterly planning with the whole leader';
  expect(name).toHaveLength(40);
  await mount(<TagChip name={name} colour="#e36209" />);
  const chip = page.locator('.tag-chip');
  await expect(chip).toHaveAttribute('title', name);
  const box = await chip.boundingBox();
  expect(box!.width).toBeLessThanOrEqual(220);
  const inner = page.locator('.tag-chip-name');
  expect(await inner.evaluate((n) => n.scrollWidth > n.clientWidth)).toBe(true);
  expect(await inner.evaluate((n) => getComputedStyle(n).textOverflow)).toBe('ellipsis');
});

test('the small chip is at most 120px wide and low enough for a 31px row', async ({
  mount,
  page,
}) => {
  await mount(
    <TagChip
      name="A very long tag name indeed, cut short"
      colour="#1b86b5"
      size="sm"
      onClick={() => {}}
    />,
  );
  const box = await page.locator('.tag-chip').boundingBox();
  expect(box!.width).toBeLessThanOrEqual(120);
  expect(box!.height).toBeLessThanOrEqual(26);
});

test('remove is a button named Remove <name>, and a clickable chip is a button', async ({
  mount,
}) => {
  let removed = 0;
  let clicked = 0;
  const c = await mount(
    <div>
      <TagChip name="Hiring" colour="#c23a9b" onRemove={() => removed++} />
      <TagChip name="Budget" colour="#7d8a1f" size="sm" onClick={() => clicked++} />
    </div>,
  );
  await c.getByRole('button', { name: 'Remove Hiring' }).click();
  await c.getByRole('button', { name: 'Budget' }).click();
  expect(removed).toBe(1);
  expect(clicked).toBe(1);
});
