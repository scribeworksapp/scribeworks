import { expect, test } from '@playwright/experimental-ct-react';
import { dropLive, goLive, pushLive } from '../test-support/live';
import { LiveProbeStory } from './LiveProbeStory';

test('LiveProbe_WhenPushed_ShouldShowTheEventType', async ({ mount, page }) => {
  const component = await mount(<LiveProbeStory />);
  await expect(component.getByTestId('live-state')).toHaveText('live');

  await pushLive(page, {
    type: 'recordingChanged',
    recordingId: '3f2b0000-0000-0000-0000-000000000001',
  });

  await expect(component.getByTestId('last-event')).toHaveText('recordingChanged');
});

test('LiveProbe_WhenDropped_ShouldShowReconnecting', async ({ mount, page }) => {
  const component = await mount(<LiveProbeStory />);

  await dropLive(page);
  await expect(component.getByTestId('live-state')).toHaveText('reconnecting');
  await goLive(page);

  await expect(component.getByTestId('live-state')).toHaveText('live');
});
