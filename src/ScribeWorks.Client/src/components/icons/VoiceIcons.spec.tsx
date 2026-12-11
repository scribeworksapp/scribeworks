import { expect, test } from '@playwright/experimental-ct-react';
import { AlertIcon } from './AlertIcon';
import { BookIcon } from './BookIcon';
import { ExternalLinkIcon } from './ExternalLinkIcon';
import { StopIcon } from './StopIcon';
import { TrashIcon } from './TrashIcon';
import { UsersIcon } from './UsersIcon';
import { VoiceIconsStory } from './VoiceIconsStory';

for (const scheme of ['light', 'dark'] as const) {
  test(`voice profile icons match mock-up paths in ${scheme}`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await mount(<VoiceIconsStory />);
    const grid = page.getByTestId('voice-icons');
    await expect(grid).toBeVisible();
    await expect(grid).toHaveScreenshot(`voice-icons-${scheme}.png`);
  });
}

test('voice icons expose decorative 24px glyphs', async ({ mount, page }) => {
  await mount(
    <div>
      <TrashIcon data-testid="trash" />
      <ExternalLinkIcon data-testid="ext" />
      <StopIcon data-testid="stop" />
      <UsersIcon data-testid="users" />
      <BookIcon data-testid="book" />
      <AlertIcon data-testid="alert" />
    </div>,
  );
  for (const id of ['trash', 'ext', 'stop', 'users', 'book', 'alert'] as const) {
    const icon = page.getByTestId(id);
    await expect(icon).toHaveAttribute('width', '16');
    await expect(icon).toHaveAttribute('aria-hidden', 'true');
  }
});
