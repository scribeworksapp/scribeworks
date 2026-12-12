import { render, screen, waitFor } from '@testing-library/react-native';
import { useEffect } from 'react';
import { createFakeRecordingsRepo } from '../../../core/recordings/fakeRecordingsRepo';
import { createFakeSessionStore } from '../../../core/session/fakeSessionStore';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { recordingBase } from '../../../test-support/recordingPage';
import { withSessionAuth } from '../../../testing/withSessionAuth';
import { ToastProvider } from '../../../theme/Toast';
import { RecordingSheets } from '../RecordingSheets';
import { useRecordingPage } from '../recordingPage';

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn() }),
  useLocalSearchParams: () => ({ id: 'rec-1' }),
  useIsFocused: () => true,
  Stack: jest.requireActual('../../../test-support/expoRouterStack').Stack,
}));

// Opens the sheet by name, the way the menu's Transcribe again will.
function Opener() {
  const state = useRecordingPage(() => new Date(2026, 11, 5, 12, 0));
  const page = state.kind === 'ready' ? state.page : null;
  useEffect(() => page?.openSheet('transcribeAgain'), [page?.openSheet]);
  return page ? <RecordingSheets page={page} /> : null;
}

describe('TranscribeAgainSheet', () => {
  it('opening the sheet name transcribeAgain renders without an error', async () => {
    const repo = createFakeRecordingsRepo();
    await repo.add(recordingBase);
    await render(
      <ToastProvider>
        <ServicesProvider overrides={withSessionAuth(createFakeSessionStore(), { repo })}>
          <Opener />
        </ServicesProvider>
      </ToastProvider>,
    );
    // The sheet draws nothing yet, and the other sheets stay closed.
    await waitFor(() => expect(screen.queryByTestId('recording-details')).toBeNull());
    expect(screen.toJSON()).toBeNull();
  });
});
