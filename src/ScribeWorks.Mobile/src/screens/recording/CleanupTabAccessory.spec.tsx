import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { cleanupGolden } from '../../test-support/recordingPage';
import { CleanupTabAccessory } from './CleanupTabAccessory';
import type { RecordingPage } from './recordingPage';
import type { TranscriptVersion } from './cleanup/useCleanup';

// The accessory reads only the page's clean-up state and its openSheet, so the spec gives it just those.
function Harness({ view }: { view: ReturnType<typeof cleanupGolden> }) {
  const [version, setVersion] = useState<TranscriptVersion>('clean');
  const page = {
    cleanup: { version, setVersion, view, startError: null },
    openSheet: jest.fn(),
  } as unknown as RecordingPage;
  return <CleanupTabAccessory page={page} />;
}

describe('CleanupTabAccessory', () => {
  it('CleanupTabAccessory: switches between Clean and Raw', async () => {
    await render(<Harness view={cleanupGolden('cleanup-ready')} />);
    const clean = screen.getByRole('radio', { name: 'Clean' });
    const raw = screen.getByRole('radio', { name: 'Raw' });
    expect(clean.props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(raw);
    expect(screen.getByRole('radio', { name: 'Raw' }).props.accessibilityState).toMatchObject({
      selected: true,
    });
    await fireEvent.press(screen.getByRole('radio', { name: 'Clean' }));
    expect(screen.getByRole('radio', { name: 'Clean' }).props.accessibilityState).toMatchObject({
      selected: true,
    });
  });

  it('CleanupTabAccessory: clean-up not set up is a quiet label with no switch', async () => {
    await render(<Harness view={cleanupGolden('cleanup-not-set-up')} />);
    expect(screen.getByText('Clean-up not set up')).toBeOnTheScreen();
    expect(screen.queryByTestId('cleanup-switch')).toBeNull();
  });
});
