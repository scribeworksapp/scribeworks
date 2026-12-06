import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { RecordingPage, SpeakerRow } from '../../../api/recordingsTypes';
import { SpeakerAvatar } from './SpeakerAvatar';

const many = JSON.parse(
  readFileSync(
    new URL('../../../../../contracts/speakers/recording-page-many-speakers.json', import.meta.url),
    'utf8',
  ),
) as RecordingPage;

const rowWithTint = (tint: number): SpeakerRow => {
  const row = many.speakers.rows.find((r) => r.tint === tint);
  if (!row) throw new Error(`no golden speaker with tint ${tint}`);
  return row;
};

for (const tint of [1, 2, 3, 4, 5, 6]) {
  test(`SpeakerAvatar_OnTint${tint}_ShouldShowInitialsWithTheNameAsItsAccessibleName`, async ({
    mount,
  }) => {
    const row = rowWithTint(tint);
    const component = await mount(<SpeakerAvatar row={row} size="md" />);

    await expect(component).toHaveText(row.initials);
    await expect(component).toHaveAttribute('role', 'img');
    await expect(component).toHaveAttribute('aria-label', row.label);
    await expect(component).toHaveClass(new RegExp(`bg-speaker-${tint}\\b`));
  });
}

test('SpeakerAvatar_OnTint0_ShouldShowTheNumberOnGrey', async ({ mount }) => {
  const row = rowWithTint(0);
  const component = await mount(<SpeakerAvatar row={row} size="lg" />);

  await expect(component).toHaveText(String(row.number));
  await expect(component).toHaveAttribute('aria-label', row.label);
  await expect(component).toHaveClass(/bg-speaker-0\b/);
});

test('SpeakerAvatar_ShouldUseTheTintTokens', async ({ mount }) => {
  const component = await mount(<SpeakerAvatar row={rowWithTint(1)} size="sm" />);
  const background = await component.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(background).toBe('rgb(217, 238, 236)');
});
